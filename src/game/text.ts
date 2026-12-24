// Pure helpers for the game screen: dates, words and where things are drawn. No React, no DOM.
import { eraOf } from '../world/scenarios';
import { dayEventEffect, dayEventTitle, missionText } from '../match/cards';
import { DAYS_HERO_AWAY, MISSION_POINTS } from '../sim/balance';
import { HERO_NAME, MISSION_NAME } from './words';
import { mapInfo, type MapId } from '../world/scenarios';
import { regionName } from '../world/regions';
import { dailyYield, regionBonuses, STEPS_PER_DAY, STOCK_KEYS, type ArmyView, type GameEvent, type NationView, type StateContext, type Stock, type Terrain } from '../sim';
import { legPoint } from './map/roads';
import { joinNames, theNation } from '../sim/names';
import { buildingName, STOCK_NAME, TREATY_NAME, UNIT_NAME, unitsText } from './words';

export const TERRAIN_NAME: Record<Terrain, string> = { plain: 'Plain', forest: 'Forest', mountain: 'Mountain', coast: 'Coast' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS_IN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** The game date for a tick; every map has its own first day (no leap years). */
export function calendarDate(tick: number, map?: MapId): string {
  const [first, month, day] = mapInfo(map).start;
  let d = Math.floor(tick / STEPS_PER_DAY) + day - 1 + DAYS_IN.slice(0, month - 1).reduce((a, b) => a + b, 0), year = first;
  while (d >= 365) (d -= 365), year++;
  let m = 0;
  while (d >= DAYS_IN[m]) (d -= DAYS_IN[m]), m++;
  return `${d + 1} ${MONTHS[m]} ${year}`;
}

/** '12 September 1910' -> '12 Sep 1910': the month cut to three letters so the phone top bar fits. */
export const shortDate = (date: string): string => date.replace(/^(\d+) (\p{L}{3})\p{L}* /u, '$1 $2 ');

/** A price in words: "40 timber, 60 money". */
export function costText(cost: Partial<Stock>): string {
  return STOCK_KEYS.filter((k) => cost[k]).map((k) => `${cost[k]} ${STOCK_NAME[k]}`).join(', ');
}

/** What the viewer's treasury is fed by today: money from its provinces before tax, and its wars. */
export function stateContext(view: NationView): StateContext {
  let baseMoney = 0;
  const regions = regionBonuses(view.provinces);
  for (const p of view.provinces) if (p.owner === view.me && p.morale !== null) baseMoney += dailyYield({ morale: p.morale, buildings: p.buildings, levels: p.levels, rich: p.rich, place: p.place, hero: p.hero }, regions[p.id])[1];
  const wars = view.nations.filter((n) => n.alive && n.relation === 'war').length;
  return { baseMoney, wars };
}

/** The viewer's provinces' morale taken together, 0–100. */
export function averageMorale(view: NationView): number {
  const own = view.provinces.filter((p) => p.owner === view.me && p.morale !== null);
  return own.length ? Math.round(own.reduce((s, p) => s + p.morale!, 0) / own.length) : 0;
}

/** Where to draw an army: on its province, or part of the way along the road it is marching. */
export function armyPoint(view: NationView, army: ArmyView): [number, number] {
  const from = view.provinces[army.at].center;
  if (!army.path.length) return [from[0], from[1]];
  const to = view.provinces[army.path[0]].center;
  const road = view.provinces[army.at].neighbors.find((e) => e.to === army.path[0]);
  // the step's own length counts a river; without it (an old view) the road's
  const length = army.stepM > 0 ? army.stepM : road ? road.km * 1000 : 0;
  const t = length > 0 ? Math.min(1, army.progressM / length) : 0;
  // along the drawn line, so an army stands on its road
  return legPoint(from, to, t, army.onTrack ? 'track' : 'road');
}

const planesText = (n: number): string => `${n} ${n === 1 ? 'plane' : 'planes'}`;

export function describeEvent(view: NationView, e: GameEvent): string | null {
  // a nation inside a sentence; "you" for the viewer, "the Kingdom of ..." for titled names
  const nation = (id: number, capital = false) =>
    id === view.me ? (capital ? 'You' : 'you') : theNation(view.nations[id]?.name ?? 'unknown country', capital);
  const province = (id: number) => view.provinces[id]?.name ?? 'unknown province';
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const list = (ids: number[]) => joinNames(ids.map((id) => nation(id)));
  switch (e.type) {
    case 'arrived':
      return e.nation === view.me ? `Your army reached ${province(e.province)}.` : null;
    case 'battle':
      return `Battle in ${province(e.province)} between ${list(e.nations)}.`;
    case 'report': {
      const mine = e.sides.find((s) => s.nation === view.me), foes = list(e.sides.filter((s) => s !== mine).map((s) => s.nation));
      if (!mine) return null;
      const end = e.won.includes(view.me) ? 'You won' : e.won.length ? (mine.away ? 'You got away from' : 'You lost') : 'It is over:';
      return `${end} the battle in ${province(e.province)} against ${foes}.`;
    }
    case 'armyDestroyed':
      return e.nation === view.me
        ? `Your army was wiped out at ${province(e.province)}.`
        : `An army of ${nation(e.nation)} was wiped out at ${province(e.province)}.`;
    case 'conquered':
      return `${nation(e.nation, true)} conquered ${province(e.province)} from ${nation(e.from)}.${e.bounty ? ` The leader's land: +${e.bounty} points.` : ''}`;
    case 'built':
      return `${cap(buildingName(e.building, view.provinces[e.province].resource))} ${e.level ? `raised to level ${e.level}` : 'finished'} in ${province(e.province)}.`;
    case 'recruited':
      return `New unit (${UNIT_NAME[e.unit]}) in ${province(e.province)}.`;
    case 'starving':
      return e.nation === view.me ? `Food has run out! ${unitsText(e.deserted)} deserted, and morale is falling across the country.` : null;
    case 'shortage':
      return e.nation === view.me ? `Out of ${joinNames(e.goods.map((g) => STOCK_NAME[g]))}: morale is falling across the country.` : null;
    case 'unpaid':
      return e.nation === view.me ? 'The treasury is empty and the armies are unpaid: morale is falling across the country.' : null;
    case 'drone': {
      const at = province(e.province), what = e.building ? buildingName(e.building, view.provinces[e.province].resource) : '';
      if (e.nation === view.me) return e.result === 'shot' ? `Your drone was shot down over ${at}.` : what ? `Your drone damaged the ${what} in ${at}.` : `Your drone hit ${at}. Morale fell.`;
      return e.result === 'shot' ? `You shot down a drone from ${nation(e.nation)} over ${at}.` : what ? `A drone from ${nation(e.nation)} damaged the ${what} in ${at}.` : `A drone from ${nation(e.nation)} hit ${at}. Morale fell.`;
    }
    case 'air': {
      const at = province(e.province), mine = e.nation === view.me, land = view.provinces[e.province].resource;
      const done = [
        e.scouted && mine && 'scouted the land',
        e.killed > 0 && `destroyed ${unitsText(e.killed)}`,
        e.wrecked.length > 0 && `damaged the ${joinNames(e.wrecked.map((b) => buildingName(b, land)))}`,
        e.downed > 0 && `shot down ${planesText(e.downed)}`,
      ].filter((x): x is string => !!x);
      const who = mine ? 'Your planes' : `Planes from ${nation(e.nation)}`;
      const lost = e.lost === 0 ? '' : mine ? ` You lost ${planesText(e.lost)}.` : ` ${e.lost === e.planes ? 'All' : e.lost} of them ${e.lost === 1 && e.planes > 1 ? 'was' : 'were'} shot down.`;
      return `${who} ${done.length ? `${joinNames(done)} at ${at}` : `flew over ${at} and did no harm`}.${lost}`;
    }
    case 'hero':
      if (e.nation !== view.me) return null;
      if (e.what === 'slot' || !e.hero) return 'You hold a whole region, and may send out one more hero.';
      return e.what === 'arrived' ? `${HERO_NAME[e.hero]} has arrived.` : `${HERO_NAME[e.hero]} was defeated, and is away for ${DAYS_HERO_AWAY} days.`;
    case 'spy': {
      if (e.what === 'caught') {
        if (e.nation === view.me) return `Your spy in ${nation(e.target)} was caught. They know who sent it.`;
        return e.target === view.me ? `You have caught a spy from ${nation(e.nation)}! The mission: ${MISSION_NAME[e.mission].toLowerCase()}.` : null;
      }
      if (e.nation !== view.me || e.province === undefined) return null;
      return e.building ? `Your spy damaged the ${buildingName(e.building, view.provinces[e.province].resource)} in ${province(e.province)}.` : `Your spy stirred up unrest in ${province(e.province)}. Morale fell.`;
    }
    case 'plot':
      if (e.nation !== view.me) return null;
      return e.building ? `Sabotage! Someone damaged the ${buildingName(e.building, view.provinces[e.province].resource)} in ${province(e.province)}.` : `Someone is stirring up unrest in ${province(e.province)}. Morale fell.`;
    case 'uprising':
      return e.nation === view.me
        ? `Uprising in ${province(e.province)}: no output today, and building and recruiting were stopped.`
        : `Uprising in ${province(e.province)}.`;
    case 'eliminated':
      return e.nation === view.me ? 'You have been eliminated.' : `${nation(e.nation, true)} has been eliminated.`;
    case 'region': {
      const name = regionName(e.region), place = name.replace(/^The /, 'the ');
      if (e.held) return e.nation === view.me ? `You hold all of ${place}! Every province there yields more.` : `${nation(e.nation, true)} now holds all of ${place}.`;
      return e.nation === view.me ? `You no longer hold all of ${place}. The extra yield is gone until you do.` : `${nation(e.nation, true)} no longer holds all of ${place}.`;
    }
    case 'today':
      return `${dayEventTitle(e, eraOf(view.map))}. ${dayEventEffect(e.kind, eraOf(view.map))}.`;
    case 'mission': {
      const what = missionText(e.mission, province, eraOf(view.map));
      return e.nation === view.me ? `Your secret mission is done: ${what.charAt(0).toLowerCase()}${what.slice(1)}. ${MISSION_POINTS} points!` : `${nation(e.nation, true)} has done a secret mission: ${what.charAt(0).toLowerCase()}${what.slice(1)}.`;
    }
    case 'victory': {
      const together = e.allies.length ? ` together with ${list(e.allies)}` : '';
      if (e.nation === view.me) return `You have won${together}!`;
      if (e.allies.includes(view.me)) return `You have won together with ${nation(e.nation)}!`;
      return `${nation(e.nation, true)} has won${together}.`;
    }
    case 'warDeclared':
      return e.surprise ? `${nation(e.nation, true)} attacked ${nation(e.target)} without warning!` : `${nation(e.nation, true)} declared war on ${nation(e.target)}.`;
    case 'capital': {
      const whose = e.nation === view.me ? 'your' : 'its';
      if (e.what === 'back') return `${nation(e.nation, true)} ${e.nation === view.me ? 'have' : 'has'} taken back ${whose} capital, ${province(e.province)}. Morale rises.`;
      return `${nation(e.nation, true)} ${e.nation === view.me ? 'have' : 'has'} lost ${whose} capital, ${province(e.province)}, to ${nation(e.by)}. Morale falls in the whole country.`;
    }
    case 'pactBroken':
      return e.nation === view.me ? `You broke your promise of peace to ${nation(e.target)}. Morale falls in the whole country.` : `${nation(e.nation, true)} broke its promise of peace to ${nation(e.target)}!`;
    case 'treatyBroken':
      return `${nation(e.nation, true)} broke off ${TREATY_NAME[e.kind]} with ${nation(e.target)}.`;
    case 'proposed':
      return e.target === view.me ? `${nation(e.nation, true)} proposes ${TREATY_NAME[e.kind]}.` : null;
    case 'rejected':
      return e.target === view.me ? `${nation(e.nation, true)} turned down your proposal of ${TREATY_NAME[e.kind]}.` : null;
    case 'treaty':
      if (e.kind === 'trade') return e.target === view.me ? `${nation(e.nation, true)} accepted your trade.` : 'The trade is done.';
      if (e.kind === 'pact') return `${nation(e.nation, true)} and ${nation(e.target)} have promised each other peace for ${e.days} days.`;
      return `${nation(e.nation, true)} and ${nation(e.target)} have agreed on ${TREATY_NAME[e.kind]}.`;
  }
}

/** Nations whose land borders the player's, by land or by sea. */
export function nearbyNations(view: NationView): Set<number> {
  const near = new Set<number>();
  for (const p of view.provinces)
    if (p.owner === view.me) for (const e of p.neighbors) if (view.provinces[e.to].owner !== view.me) near.add(view.provinces[e.to].owner);
  return near;
}

/** how close a country is to the player: itself 0, a neighbour 1, the rest 2 */
export function distanceFrom(view: NationView): (nation: number) => number {
  const near = nearbyNations(view);
  return (n) => (n === view.me ? 0 : near.has(n) ? 1 : 2);
}

/** Whether a piece of news belongs in the player's chronicle: it is about the player or a neighbour, or someone has won. */
export function concernsMe(view: NationView, e: GameEvent, near: ReadonlySet<number>): boolean {
  if (e.type === 'victory' || e.type === 'mission' || e.type === 'report') return true; // only those who fought it get a report
  if (e.type === 'today') return view.provinces.some((p) => p.region === e.region && (p.owner === view.me || near.has(p.owner)));
  const who: number[] = [];
  if ('nation' in e) who.push(e.nation);
  if ('target' in e) who.push(e.target);
  if ('from' in e) who.push(e.from);
  if ('nations' in e) who.push(...e.nations);
  return who.some((n) => n === view.me || near.has(n));
}
