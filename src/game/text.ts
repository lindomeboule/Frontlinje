// Pure helpers for the game screen: dates, words and where things are drawn. No React, no DOM.
import { dailyYield, STEPS_PER_DAY, STEPS_PER_HOUR, STOCK_KEYS, type ArmyView, type GameEvent, type NationView, type StateContext, type Stock, type Terrain } from '../sim';
import { BUILDING_NAME, STOCK_NAME, TREATY_NAME, UNIT_NAME } from './words';

export const TERRAIN_NAME: Record<Terrain, string> = { plain: 'Slätt', forest: 'Skog', mountain: 'Berg', coast: 'Kust' };

const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const DAYS_IN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const START_YEAR = 1910;

/** The game date for a tick: the game starts on 1 January 1910 (no leap years). */
export function calendarDate(tick: number): string {
  let d = Math.floor(tick / STEPS_PER_DAY), year = START_YEAR;
  while (d >= 365) (d -= 365), year++;
  let m = 0;
  while (d >= DAYS_IN[m]) (d -= DAYS_IN[m]), m++;
  return `${d + 1} ${MONTHS[m]} ${year}`;
}

/** A price in words: "40 virke, 60 pengar". */
export function costText(cost: Partial<Stock>): string {
  return STOCK_KEYS.filter((k) => cost[k]).map((k) => `${cost[k]} ${STOCK_NAME[k]}`).join(', ');
}

/** What the viewer's treasury is fed by today: money from its provinces before tax, and its wars. */
export function stateContext(view: NationView): StateContext {
  let baseMoney = 0;
  for (const p of view.provinces) if (p.owner === view.me && p.morale !== null) baseMoney += dailyYield({ morale: p.morale, buildings: p.buildings })[1];
  const wars = view.nations.filter((n) => n.alive && n.relation === 'war').length;
  return { baseMoney, wars, starving: false };
}

/** Where to draw an army: on its province, or part of the way along the road it is marching. */
export function armyPoint(view: NationView, army: ArmyView): [number, number] {
  const from = view.provinces[army.at].center;
  if (!army.path.length) return [from[0], from[1]];
  const to = view.provinces[army.path[0]].center;
  const road = view.provinces[army.at].neighbors.find((e) => e.to === army.path[0]);
  const t = road ? Math.min(1, army.progressM / (road.km * 1000)) : 0;
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

/** Hours of marching left for an army on its planned route. */
export function hoursLeft(view: NationView, army: ArmyView): number {
  let metres = -army.progressM;
  let from = army.at;
  for (const to of army.path) {
    const road = view.provinces[from].neighbors.find((e) => e.to === to);
    metres += (road ? road.km : 0) * 1000;
    from = to;
  }
  return Math.max(1, Math.ceil(metres / Math.max(1, army.speedM) / STEPS_PER_HOUR));
}

export function describeEvent(view: NationView, e: GameEvent): string | null {
  const nation = (id: number) => (id === view.me ? 'du' : (view.nations[id]?.name ?? 'okänd nation'));
  const province = (id: number) => view.provinces[id]?.name ?? 'okänd provins';
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  switch (e.type) {
    case 'arrived':
      return e.nation === view.me ? `Din armé kom fram till ${province(e.province)}.` : null;
    case 'battle':
      return `Strid i ${province(e.province)} mellan ${e.nations.map(nation).join(' och ')}.`;
    case 'armyDestroyed':
      return e.nation === view.me
        ? `Din armé förintades vid ${province(e.province)}.`
        : `En armé från ${nation(e.nation)} förintades vid ${province(e.province)}.`;
    case 'conquered':
      return `${cap(nation(e.nation))} erövrade ${province(e.province)} från ${e.from === view.me ? 'dig' : nation(e.from)}.`;
    case 'built':
      return `${cap(BUILDING_NAME[e.building])} färdig i ${province(e.province)}.`;
    case 'recruited':
      return `Ny enhet (${UNIT_NAME[e.unit]}) i ${province(e.province)}.`;
    case 'starving':
      return e.nation === view.me
        ? `Maten är slut! ${e.deserted} ${e.deserted === 1 ? 'enhet deserterade' : 'enheter deserterade'}, och moralen sjunker i hela landet.`
        : null;
    case 'uprising':
      return e.nation === view.me
        ? `Uppror i ${province(e.province)}: ingen produktion i dag, och bygge och rekrytering avbröts.`
        : `Uppror i ${province(e.province)}.`;
    case 'eliminated':
      return e.nation === view.me ? 'Du är utslagen.' : `${cap(nation(e.nation))} är utslaget.`;
    case 'victory': {
      const together = e.allies.length ? ` tillsammans med ${e.allies.map(nation).join(' och ')}` : '';
      if (e.nation === view.me) return `Du har vunnit${together}!`;
      if (e.allies.includes(view.me)) return `Du har vunnit tillsammans med ${nation(e.nation)}!`;
      return `${cap(nation(e.nation))} har vunnit${together}.`;
    }
    case 'warDeclared':
      return `${cap(nation(e.nation))} förklarade krig mot ${e.target === view.me ? 'dig' : nation(e.target)}.`;
    case 'treatyBroken':
      return `${cap(nation(e.nation))} sade upp ${TREATY_NAME[e.kind]} med ${e.target === view.me ? 'dig' : nation(e.target)}.`;
    case 'proposed':
      return e.target === view.me ? `${cap(nation(e.nation))} föreslår ${TREATY_NAME[e.kind]}.` : null;
    case 'rejected':
      return e.target === view.me ? `${cap(nation(e.nation))} avböjde ditt förslag om ${TREATY_NAME[e.kind]}.` : null;
    case 'treaty':
      if (e.kind === 'trade') return e.target === view.me ? `${cap(nation(e.nation))} tackade ja till din handel.` : 'Handeln är klar.';
      return `${cap(nation(e.nation))} och ${nation(e.target)} har slutit ${TREATY_NAME[e.kind]}.`;
  }
}

/** Nations whose land borders the player's, by land or by sea. */
export function nearbyNations(view: NationView): Set<number> {
  const near = new Set<number>();
  for (const p of view.provinces)
    if (p.owner === view.me) for (const e of p.neighbors) if (view.provinces[e.to].owner !== view.me) near.add(view.provinces[e.to].owner);
  return near;
}

/** Whether a piece of news belongs in the player's chronicle: it is about the player or a neighbour, or someone has won. */
export function concernsMe(view: NationView, e: GameEvent, near: ReadonlySet<number>): boolean {
  if (e.type === 'victory') return true;
  const who: number[] = [];
  if ('nation' in e) who.push(e.nation);
  if ('target' in e) who.push(e.target);
  if ('from' in e) who.push(e.from);
  if ('nations' in e) who.push(...e.nations);
  return who.some((n) => n === view.me || near.has(n));
}
