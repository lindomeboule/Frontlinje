import { eraOf } from '../world/scenarios';
import { dayEventEffect, dayEventTitle, missionText } from './cards';
import { joinNames, theNation } from '../sim/names';
import { regionName } from '../world/regions';
import { SOLO_WIN, STEPS_PER_DAY } from '../sim/balance';
import { relationOf } from '../sim/relations';
import { candidateGroups, dailyNet, scoreAll } from '../sim/score';
import type { GameEvent, GameState, NationId, ScoreCard } from '../sim/types';

export interface Newspaper {
  day: number;
  headline: string;
  news: string[];
  /** pairs at war, a < b */
  wars: [NationId, NationId][];
  /** top 5 nations by score, share = total * 1000 / SOLO_WIN */
  leaders: { nation: NationId; total: number; share: number }[];
  /** top 3 groups of 2-4 mutually allied nations (players or not) */
  /** a game between teams of so many: then `alliances` are the teams */
  teams?: 2 | 3;
  alliances: { members: NationId[]; total: number; share: number }[];
  /** top 3 by score change since yesterday, change > 0 */
  risers: { nation: NationId; change: number }[];
  /** top 3 by score change since yesterday, change < 0 */
  fallers: { nation: NationId; change: number }[];
  /** top 5 by the sum of all stock - ids only, no numbers */
  richest: NationId[];
  /** top 5 by daily net income - ids only, no numbers */
  topIncome: NationId[];
}

const CALM = 'A quiet day across the world';

const provinces = (n: number): string => `${n} ${n === 1 ? 'province' : 'provinces'}`;

/** highest value first, ties by lowest id */
function top<T extends { nation: NationId }>(rows: T[], value: (row: T) => number, count: number): T[] {
  return [...rows].sort((a, b) => value(b) - value(a) || a.nation - b.nation).slice(0, count);
}

/**
 * The public face of one game day: only events every player may know about,
 * rankings without exact numbers of stock or income.
 */
export function makeNewspaper(state: GameState, dayEvents: GameEvent[], yesterday: ScoreCard[]): Newspaper {
  const raw = (id: NationId): string => state.nations[id]?.name ?? `Nation ${id}`;
  /** inside a sentence: "the Kingdom of X" */
  const name = (id: NationId): string => theNation(raw(id));
  /** opening a sentence: "The Kingdom of X" */
  const Name = (id: NationId): string => theNation(raw(id), true);
  const scores = state.scores.length ? state.scores : scoreAll(state);
  const alive = state.nations.filter((n) => n.alive);

  // events -> lines, remembering the best headline by priority (lower = more important)
  const lines: string[] = [];
  let headline = CALM;
  let rank = Infinity;
  const offer = (priority: number, text: string): void => {
    if (priority < rank) {
      rank = priority;
      headline = text;
    }
  };
  const conquests = new Map<string, { winner: NationId; loser: NationId; count: number; bounty: number }>();
  const uprisings = new Map<NationId, number>();
  for (const e of dayEvents) {
    switch (e.type) {
      case 'victory': {
        const who = [e.nation, ...e.allies];
        const text = `Victory! ${joinNames(who.map((id, i) => (i === 0 ? Name(id) : name(id))))} ${who.length > 1 ? 'win' : 'wins'} the match`;
        lines.push(text);
        offer(0, text);
        break;
      }
      case 'eliminated': {
        const text = `${Name(e.nation)} has been eliminated`;
        lines.push(text);
        offer(1, text);
        break;
      }
      case 'region': {
        if (!e.held) break;
        const text = `${Name(e.nation)} holds all of ${regionName(e.region).replace(/^The /, 'the ')}`;
        lines.push(text);
        offer(3.5, text);
        break;
      }
      case 'today': {
        const text = dayEventTitle(e, eraOf(state.map));
        lines.push(`${text}. ${dayEventEffect(e.kind, eraOf(state.map))}`);
        offer(5, text);
        break;
      }
      case 'mission': {
        const what = missionText(e.mission, (id) => state.provinces[id]?.name ?? '', eraOf(state.map));
        const text = `${Name(e.nation)} has done a secret mission`;
        lines.push(`${text}: ${what.charAt(0).toLowerCase()}${what.slice(1)}`);
        offer(2.5, text);
        break;
      }
      case 'treaty': {
        if (e.kind === 'trade') break;
        const a = Name(e.nation);
        const b = name(e.target);
        if (e.kind === 'peace') lines.push(`${a} and ${b} make peace`);
        else if (e.kind === 'pact') lines.push(`${a} and ${b} promise each other peace for ${e.days} days`);
        else if (e.kind === 'passage') lines.push(`${a} and ${b} sign a free-passage treaty`);
        else {
          const text = `${a} and ${b} form an alliance`;
          lines.push(text);
          offer(2, text);
        }
        break;
      }
      case 'warDeclared': {
        const text = e.surprise ? `${Name(e.nation)} attacks ${name(e.target)} without warning!` : `War! ${Name(e.nation)} declares war on ${name(e.target)}`;
        lines.push(text);
        offer(3, text);
        break;
      }
      case 'capital': {
        const town = state.provinces[e.province]?.name ?? '';
        const text = e.what === 'back' ? `${Name(e.nation)} takes back its capital, ${town}` : `${town} has fallen! ${Name(e.nation)} loses its capital to ${name(e.by)}`;
        lines.push(text);
        offer(1.5, text);
        break;
      }
      case 'pactBroken': {
        const text = `${Name(e.nation)} breaks its promise of peace to ${name(e.target)}!`;
        lines.push(text);
        offer(2.8, text);
        break;
      }
      case 'treatyBroken':
        lines.push(`${Name(e.nation)} breaks its treaty with ${name(e.target)}`);
        break;
      case 'conquered': {
        const key = `${e.nation}>${e.from}`;
        const row = conquests.get(key) ?? { winner: e.nation, loser: e.from, count: 0, bounty: 0 };
        row.count++;
        row.bounty += e.bounty ?? 0;
        conquests.set(key, row);
        break;
      }
      case 'spy':
        if (e.what === 'caught') lines.push(`A foreign spy has been caught in ${name(e.target)}`);
        break;
      case 'uprising':
        uprisings.set(e.nation, (uprisings.get(e.nation) ?? 0) + 1);
        break;
      default:
        break; // proposals, battles, building, recruiting ... are not public
    }
  }
  // the crossing into a day on which better buildings open
  const opened = state.rules.levelDays?.indexOf(Math.floor(state.tick / STEPS_PER_DAY) + 1) ?? -1;
  if (opened >= 0 && state.tick % STEPS_PER_DAY === 0) {
    const text = `Buildings can now be raised to level ${opened + 2}`;
    lines.push(text);
    offer(4.5, text);
  }
  let biggest = 0;
  for (const c of conquests.values()) {
    const text = `${Name(c.winner)} conquers ${provinces(c.count)} from ${name(c.loser)}${c.bounty ? `, the leader: +${c.bounty} points` : ''}`;
    lines.push(text);
    if (c.count > biggest && rank >= 4) {
      biggest = c.count;
      headline = text;
      rank = 4;
    }
  }
  for (const [nation, count] of uprisings) lines.push(`Uprising in ${name(nation)} (${provinces(count)})`);

  const wars: [NationId, NationId][] = [];
  for (const a of alive) for (const b of alive) if (a.id < b.id && relationOf(state, a.id, b.id) === 'war') wars.push([a.id, b.id]);

  const leaders = top(
    alive.map((n) => ({ nation: n.id, total: scores[n.id]?.total ?? 0 })),
    (r) => r.total,
    5,
  ).map((r) => ({ ...r, share: Math.floor((r.total * 1000) / SOLO_WIN) }));

  const groups = candidateGroups(state, scores, { requirePlayer: false }).filter((g) => state.rules.teams || g.members.length > 1);
  // list each alliance once: drop groups that are part of a larger one
  const alliances = groups
    .filter((g) => !groups.some((o) => o.members.length > g.members.length && g.members.every((m) => o.members.includes(m))))
    .sort((a, b) => b.share - a.share || a.members[0] - b.members[0] || a.members.length - b.members.length)
    .slice(0, 3)
    .map((g) => ({ members: g.members, total: g.total, share: g.share }));

  const changes = yesterday.length
    ? alive.map((n) => ({ nation: n.id, change: (scores[n.id]?.total ?? 0) - (yesterday[n.id]?.total ?? 0) }))
    : [];
  const risers = top(changes.filter((c) => c.change > 0), (c) => c.change, 3);
  const fallers = top(changes.filter((c) => c.change < 0), (c) => -c.change, 3);

  const stockSum = (id: NationId): number => {
    const s = state.nations[id].stock;
    return s.food + s.wood + s.iron + s.coal + s.oil + s.money;
  };
  const richest = top(alive.map((n) => ({ nation: n.id, v: stockSum(n.id) })), (r) => r.v, 5).map((r) => r.nation);
  const topIncome = top(alive.map((n) => ({ nation: n.id, v: dailyNet(state, n.id) })), (r) => r.v, 5).map((r) => r.nation);

  return {
    day: Math.floor(state.tick / STEPS_PER_DAY),
    headline,
    news: lines,
    wars,
    leaders,
    alliances,
    ...(state.rules.teams ? { teams: state.rules.teams } : {}),
    risers,
    fallers,
    richest,
    topIncome,
  };
}
