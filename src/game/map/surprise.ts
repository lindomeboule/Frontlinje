// A march into a country at peace: it starts a war, so the player is asked first. Which countries it would be, as far as the view shows.
import { newSteps, startPeace, type ArmyView, type NationId, type NationView, type Order, type ProvinceId } from '../../sim';
import { isFleet } from './routeOrders';
import { marchWorld } from './marchWorld';

/** a country at peace that could be attacked without a declaration: not a player's during the peace at the start */
export function attackable(view: NationView, nation: NationId): boolean {
  const n = view.nations[nation];
  return !!n && n.alive && n.relation === 'peace' && !(n.isHuman && startPeace(view));
}

/** The countries at peace an army would have to attack on its way to `to`: none when the way is open, null when there is no way at all. */
export function foesOnWay(view: NationView, army: ArmyView, to: ProvinceId): NationId[] | null {
  if (newSteps(marchWorld(view, army), army, to)) return [];
  if ((army.composition?.train ?? 0) > 0) return null;
  // only the country it is aimed at, if that is enough
  const owner = view.provinces[to].owner;
  if (attackable(view, owner) && newSteps(marchWorld(view, army, [owner]), army, to)) return [owner];
  const all = view.nations.filter((n) => attackable(view, n.id)).map((n) => n.id);
  const way = newSteps(marchWorld(view, army, all), army, to);
  return way && [...new Set(way.map((p) => view.provinces[p].owner))].filter((n) => all.includes(n));
}

/** the order as it must be given: with the countries it attacks, when there are any. Every other order as it is. */
export function withSurprise(view: NationView, o: Order): Order {
  if ((o.type !== 'move' && o.type !== 'sail') || o.surprise || (o.type === 'move' && o.stop)) return o;
  const army = view.armies.find((a) => a.id === o.army), owner = view.provinces[o.to]?.owner;
  if (!army || owner === undefined) return o;
  const foes = o.type === 'sail' ? (!isFleet(army) && attackable(view, owner) ? [owner] : []) : foesOnWay(view, army, o.to);
  return foes?.length ? { ...o, surprise: foes } : o;
}
