// What happened while the player was away, sorted by what matters: first what calls for an answer, then land, battles and
// finished work, and the rest of the news last. No React.
import type { AwaySummary } from '../match/protocol';
import { totalOf, type GameEvent, type NationView, type ProvinceId } from '../sim';
import { joinNames, theNation } from '../sim/names';
import { calendarDate, describeEvent } from './text';
import { buildingName, UNIT_NAME, unitsText } from './words';

export interface AwayLine {
  key: string;
  text: string;
  /** a second line in small */
  note?: string;
  /** where it happened: the map can go there */
  province?: ProvinceId;
  /** and what the player will want to do there */
  to?: 'build' | 'recruit';
  /** a battle that is over: its report opens instead */
  report?: Extract<GameEvent, { type: 'report' }>;
}
export type AwayPart = 'urgent' | 'lost' | 'won' | 'battles' | 'work';
export interface AwayReport {
  parts: { part: AwayPart; lines: AwayLine[] }[];
  /** everything else, the newest first */
  rest: AwayLine[];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const times = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** what the player should know at once */
function isUrgent(view: NationView, e: GameEvent): boolean {
  const me = view.me;
  switch (e.type) {
    case 'warDeclared': case 'pactBroken': case 'treatyBroken': return e.target === me;
    case 'capital': case 'uprising': case 'starving': case 'shortage': case 'unpaid': case 'plot': return e.nation === me;
    case 'hero': return e.nation === me && e.what === 'lost';
    case 'proposed': return e.target === me && view.proposals.some((p) => p.to === me && p.from === e.nation && p.kind === e.kind && !p.rejected);
    case 'victory': return true;
    case 'eliminated': return e.nation === me;
    default: return false;
  }
}

/** the place to show for a piece of news: where it happened, or the capital of the country it is about */
function placeOf(view: NationView, e: GameEvent): ProvinceId | undefined {
  if ('province' in e && e.province !== undefined) return e.province;
  const other = 'target' in e && e.target !== view.me ? e.target : 'nation' in e && e.nation !== view.me ? e.nation : undefined;
  const capital = other === undefined ? undefined : view.nations[other]?.capital;
  return capital !== undefined && view.provinces[capital] && !view.provinces[capital].out ? capital : undefined;
}

export function awayReport(view: NationView, away: AwaySummary): AwayReport {
  const me = view.me, events = away.events, date = (e: GameEvent) => calendarDate(e.tick, view.map);
  const nameOf = (p: ProvinceId) => view.provinces[p]?.name ?? '';
  const used = new Set<GameEvent>();
  const lines: Record<AwayPart, AwayLine[]> = { urgent: [], lost: [], won: [], battles: [], work: [] };

  // the same trouble day after day is told once, as it was last
  const said = new Set<string>();
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (!isUrgent(view, e)) continue;
    used.add(e);
    const same = `${e.type}${'nation' in e ? e.nation : ''}${'province' in e ? e.province : ''}${'kind' in e ? e.kind : ''}`, text = describeEvent(view, e);
    if (!text || said.has(same)) continue;
    said.add(same);
    lines.urgent.push({ key: `u${i}`, text, note: date(e), province: placeOf(view, e) });
  }

  // land that changed hands: what counts is who had it before and who has it now
  const before = new Map<ProvinceId, number>(), last = new Map<ProvinceId, Extract<GameEvent, { type: 'conquered' }>>();
  for (const e of events) {
    if (e.type !== 'conquered') continue;
    if (!before.has(e.province)) before.set(e.province, e.from);
    last.set(e.province, e);
  }
  for (const [province, e] of last) {
    const was = before.get(province) === me, is = view.provinces[province]?.owner === me;
    if (!was && !is && ![...events].some((x) => x.type === 'conquered' && x.province === province && (x.nation === me || x.from === me))) continue; // between others
    for (const x of events) if (x.type === 'conquered' && x.province === province) used.add(x);
    const line = (text: string): AwayLine => ({ key: `l${province}`, text, note: date(e), province });
    if (was && !is) lines.lost.push(line(`${nameOf(province)}, to ${theNation(view.nations[view.provinces[province].owner]?.name ?? '')}`));
    else if (!was && is) lines.won.push(line(`${nameOf(province)}, from ${theNation(view.nations[before.get(province)!]?.name ?? '')}`));
    else if (was) lines.won.push(line(`${nameOf(province)}, lost and taken back`));
    else lines.lost.push(line(`${nameOf(province)}, taken and lost again`));
  }

  // the player's battles that are over, each with its report
  const told = new Set<ProvinceId>();
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type !== 'report') continue;
    used.add(e);
    told.add(e.province);
    const mine = e.sides.find((s) => s.nation === me), foes = e.sides.filter((s) => s !== mine);
    if (!mine) continue;
    const lost = foes.reduce((n, s) => n + totalOf(s.lost), 0), end = e.won.includes(me) ? 'won' : mine.away ? 'you got away' : e.won.length ? 'lost' : 'nobody won';
    lines.battles.push({ key: `t${i}`, text: `${nameOf(e.province)}, against ${joinNames(foes.map((s) => theNation(view.nations[s.nation]?.name ?? '')))}: ${end}`, note: `You lost ${unitsText(totalOf(mine.lost))}, they lost ${unitsText(lost)}`, province: e.province, report: e });
  }

  // and those still going on, or from before there were reports, one line a province
  const fights = new Map<ProvinceId, { foes: Set<number>; mine: number; theirs: number; tick: number }>();
  for (const e of events) {
    if (e.type === 'battle' && e.nations.includes(me)) {
      const f = fights.get(e.province) ?? { foes: new Set<number>(), mine: 0, theirs: 0, tick: e.tick };
      for (const n of e.nations) if (n !== me && view.nations[n]?.relation !== 'alliance') f.foes.add(n);
      fights.set(e.province, { ...f, tick: e.tick });
      used.add(e);
    }
  }
  for (const e of events) {
    if (e.type !== 'armyDestroyed') continue;
    const f = fights.get(e.province) ?? (e.nation === me ? { foes: new Set<number>(), mine: 0, theirs: 0, tick: e.tick } : null);
    if (!f || (e.nation !== me && !f.foes.has(e.nation))) continue;
    if (e.nation === me) f.mine++;
    else f.theirs++;
    fights.set(e.province, f);
    used.add(e);
  }
  for (const [province, f] of [...fights].sort((a, b) => b[1].tick - a[1].tick)) {
    if (told.has(province)) continue;
    const foes = joinNames([...f.foes].map((n) => theNation(view.nations[n]?.name ?? '')));
    const outcome = [f.mine && `You lost ${times(f.mine, 'army', 'armies')}`, f.theirs && `${f.mine ? 'they' : 'They'} lost ${times(f.theirs, 'army', 'armies')}`].filter(Boolean).join(', ');
    lines.battles.push({ key: `b${province}`, text: `${nameOf(province)}${foes ? `, against ${foes}` : ''}`, note: outcome || 'No army was wiped out', province });
  }

  // what is ready, one line a province: the next thing can be ordered there
  const done = new Map<ProvinceId, { built: string[]; units: Map<string, number> }>();
  for (const e of events) {
    if ((e.type !== 'built' && e.type !== 'recruited') || e.nation !== me) continue;
    used.add(e);
    if (view.provinces[e.province]?.owner !== me) continue;
    const d = done.get(e.province) ?? { built: [], units: new Map<string, number>() };
    if (e.type === 'built') d.built.push(`${buildingName(e.building, view.provinces[e.province].resource)}${e.level && e.level > 1 ? `, level ${e.level}` : ''}`);
    else d.units.set(UNIT_NAME[e.unit], (d.units.get(UNIT_NAME[e.unit]) ?? 0) + 1);
    done.set(e.province, d);
  }
  for (const [province, d] of done) {
    const units = [...d.units].map(([u, n]) => (n > 1 ? `${u} ×${n}` : u));
    lines.work.push({ key: `w${province}`, text: cap([...d.built, ...units].join(' · ')), note: nameOf(province), province, to: d.built.length ? 'build' : 'recruit' });
  }

  const rest: AwayLine[] = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i], text = used.has(e) ? null : describeEvent(view, e);
    if (text) rest.push({ key: `r${i}`, text, note: date(e), province: placeOf(view, e) });
  }
  return { parts: (['urgent', 'lost', 'won', 'battles', 'work'] as const).map((part) => ({ part, lines: lines[part] })).filter((p) => p.lines.length > 0), rest };
}

/** the report in one line of figures: "2 provinces won", "1 lost" … */
export function awayFigures(events: readonly GameEvent[], r: AwayReport, me: number): { n: string; label: string; bad?: true }[] {
  const of = (part: AwayPart) => r.parts.find((p) => p.part === part)?.lines.length ?? 0;
  const count = (type: 'built' | 'recruited') => events.filter((e) => e.type === type && e.nation === me).length;
  return [
    { n: of('lost'), label: 'lost', bad: true as const }, { n: of('won'), label: 'won' }, { n: of('battles'), label: of('battles') === 1 ? 'battle' : 'battles' },
    { n: count('built'), label: 'built' }, { n: count('recruited'), label: count('recruited') === 1 ? 'new unit' : 'new units' },
  ].filter((f) => f.n > 0).map((f) => ({ ...f, n: String(f.n) }));
}
