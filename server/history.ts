// Keeps what is worth remembering of games: the players' countries day by day, how each game ended for whoever played it, and the
// reports of spies. The days and reports go with the game; the results stay with the account, with countries but no other names.
import type { DatabaseSync } from 'node:sqlite';
import type { Curve, FinishedGame, SavedReport } from '../src/match/history';
import { planesIn } from '../src/sim/planes';
import { noUnits, unitCount, UNIT_TYPES, type GameState, type NationId } from '../src/sim/types';
import { viewFor } from '../src/sim/view';
import type { MapId } from '../src/world/scenarios';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS country_days (
  code TEXT NOT NULL,
  day INTEGER NOT NULL,
  nation INTEGER NOT NULL,
  points INTEGER NOT NULL,
  provinces INTEGER NOT NULL,
  units INTEGER NOT NULL,
  PRIMARY KEY (code, day, nation)
);
CREATE TABLE IF NOT EXISTS results (
  account INTEGER NOT NULL,
  code TEXT NOT NULL,
  json TEXT NOT NULL,
  ended INTEGER NOT NULL,
  PRIMARY KEY (account, code)
);
CREATE TABLE IF NOT EXISTS result_curves (
  code TEXT PRIMARY KEY,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS spy_reports (
  player INTEGER NOT NULL,
  code TEXT NOT NULL,
  day INTEGER NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (player, day)
);
`;
/** other countries drawn beside one's own: the best of the players' */
const OTHERS_SHOWN = 3;
/** most finished games sent */
const LISTED_MAX = 100;

/** a player as the game ended */
export interface Ending {
  account: number | null;
  nation: NationId;
  points: number;
  alive: boolean;
  won: boolean;
}
type StoredResult = Omit<FinishedGame, 'medals' | 'ended' | 'code'>;

/** a report from when amounts were counted in tenths of what they are now */
function asNow(r: SavedReport): SavedReport {
  if (r.tens) return r;
  const all = <T extends SavedReport['stock']>(s: T): T => (s && (Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v * 10])) as unknown as T));
  return { ...r, ...(r.stock ? { stock: all(r.stock) } : {}), ...(r.income ? { income: all(r.income) } : {}), tens: true };
}

export class History {
  constructor(private readonly raw: DatabaseSync, private readonly medals: (account: number, code: string) => number) {
    raw.exec(SCHEMA);
  }

  /** A game day is over: how the players' countries stand. */
  recordDay(code: string, day: number, state: GameState, nations: readonly NationId[]): void {
    const provinces = new Map<NationId, number>(), units = new Map<NationId, number>();
    const add = (m: Map<NationId, number>, n: NationId, by: number) => m.set(n, (m.get(n) ?? 0) + by);
    for (const p of state.provinces) add(provinces, p.owner, 1), add(units, p.owner, planesIn(p.planes));
    for (const a of state.armies) add(units, a.owner, unitCount(a));
    for (const f of state.flights ?? []) add(units, f.owner, planesIn(f.planes));
    const put = this.raw.prepare('INSERT OR REPLACE INTO country_days (code, day, nation, points, provinces, units) VALUES (?, ?, ?, ?, ?, ?)');
    for (const n of nations) put.run(code, day, n, state.scores[n]?.total ?? 0, provinces.get(n) ?? 0, units.get(n) ?? 0);
  }

  /** A game has ended: its result for every account that played, written once. */
  finish(game: { code: string; name: string; map: MapId; days: number; ended: number }, endings: readonly Ending[]): void {
    const order = [...endings].sort((a, b) => Number(b.won) - Number(a.won) || Number(b.alive) - Number(a.alive) || b.points - a.points || a.nation - b.nation);
    const put = this.raw.prepare('INSERT OR IGNORE INTO results (account, code, json, ended) VALUES (?, ?, ?, ?)');
    order.forEach((e, i) => {
      if (e.account === null) return;
      const r: StoredResult = { name: game.name, map: game.map, nation: e.nation, days: game.days, place: i + 1, players: order.length, points: e.points, won: e.won, alive: e.alive };
      put.run(e.account, game.code, JSON.stringify(r), game.ended);
    });
    const curves: Curve[] = [];
    const rows = this.raw.prepare('SELECT day, points, provinces, units FROM country_days WHERE code = ? AND nation = ? ORDER BY day');
    for (const { nation } of order) {
      const days = rows.all(game.code, nation) as unknown as { day: number; points: number; provinces: number; units: number }[];
      if (days.length) curves.push({ nation, from: days[0].day, points: days.map((d) => d.points), provinces: days.map((d) => d.provinces), units: days.map((d) => d.units) });
    }
    if (curves.length) this.raw.prepare('INSERT OR IGNORE INTO result_curves (code, json) VALUES (?, ?)').run(game.code, JSON.stringify(curves));
  }

  /** the finished games of an account, the latest first */
  games(account: number): FinishedGame[] {
    const rows = this.raw.prepare('SELECT code, json, ended FROM results WHERE account = ? ORDER BY ended DESC, code LIMIT ?').all(account, LISTED_MAX) as unknown as { code: string; json: string; ended: number }[];
    return rows.map((r) => ({ code: r.code, ended: r.ended, ...(JSON.parse(r.json) as StoredResult), medals: this.medals(account, r.code) }));
  }

  /** the days of the account's own country in a finished game first, then those of the best others; null when it was not in it */
  curves(account: number, code: string): Curve[] | null {
    const r = this.raw.prepare('SELECT json FROM results WHERE account = ? AND code = ?').get(account, code) as unknown as { json: string } | undefined;
    if (!r) return null;
    const own = (JSON.parse(r.json) as StoredResult).nation;
    const c = this.raw.prepare('SELECT json FROM result_curves WHERE code = ?').get(code) as unknown as { json: string } | undefined;
    const all = c ? (JSON.parse(c.json) as Curve[]) : [], mine = all.filter((x) => x.nation === own);
    return mine.length ? [...mine, ...all.filter((x) => x.nation !== own).slice(0, OTHERS_SHOWN)] : [];
  }

  // ---- reports of spies ----

  /** What the player's spies see at the end of a day; nothing is written when none is at work. */
  saveReports(code: string, player: number, day: number, state: GameState, nation: NationId): void {
    const spies = (state.nations[nation]?.spies ?? []).filter((s) => s.at !== nation && s.ready <= state.tick);
    if (!spies.length) return;
    const view = viewFor(state, nation), reports = new Map<NationId, SavedReport>();
    const of = (n: NationId): SavedReport => {
      let r = reports.get(n);
      if (!r) reports.set(n, (r = { day, nation: n }));
      return r;
    };
    for (const b of view.books) Object.assign(of(b.nation), { stock: b.stock, income: b.income, tens: true });
    for (const s of spies) {
      if (s.mission !== 'watch' || of(s.at).units) continue;
      const units = noUnits();
      for (const a of view.armies) if (a.owner === s.at && a.composition) for (const t of UNIT_TYPES) units[t] += a.composition[t];
      of(s.at).units = Object.fromEntries(UNIT_TYPES.filter((t) => units[t] > 0).map((t) => [t, units[t]]));
    }
    const list = [...reports.values()].filter((r) => r.stock || r.units);
    if (list.length) this.raw.prepare('INSERT OR REPLACE INTO spy_reports (player, code, day, json) VALUES (?, ?, ?, ?)').run(player, code, day, JSON.stringify(list));
  }

  /** the latest first */
  reports(player: number): SavedReport[] {
    return (this.raw.prepare('SELECT json FROM spy_reports WHERE player = ? ORDER BY day DESC').all(player) as unknown as { json: string }[]).flatMap((r) => (JSON.parse(r.json) as SavedReport[]).map(asNow));
  }

  // ---- letting go ----

  /** the game itself is deleted: its days and reports go, the results stay */
  dropGame(code: string): void {
    this.raw.prepare('DELETE FROM country_days WHERE code = ?').run(code);
    this.raw.prepare('DELETE FROM spy_reports WHERE code = ?').run(code);
  }

  /** an account is removed: its results go, and curves nobody can ask for any more */
  forget(account: number): void {
    this.raw.prepare('DELETE FROM results WHERE account = ?').run(account);
    this.raw.exec('DELETE FROM result_curves WHERE code NOT IN (SELECT code FROM results)');
  }
}
