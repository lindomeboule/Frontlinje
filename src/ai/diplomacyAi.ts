import { STEPS_PER_DAY, type NationSummary, type NationView, type Order, type Proposal, type Stock, type Trade } from '../sim';
import { UNIT_EATS } from '../sim/upkeep';
import { startPeace } from '../sim/relations';
import { layoutOf } from '../world/scenarios';

/** No computer nation starts a war during the first days of a game. */
export const AI_PEACEFUL_DAYS = 3;
/** Days of food a computer nation keeps for its units before it trades food away. */
export const AI_TRADE_FOOD_DAYS = 3;
/** Money a computer nation always keeps. */
export const AI_TRADE_MONEY_FLOOR = 400;
/** What the computer thinks each good is worth, in money. */
export const AI_VALUE: Record<keyof Stock, number> = { food: 2, wood: 2, iron: 3, coal: 3, oil: 4, money: 1 };
/** A trade must give the computer this many percent of what it gives away. */
export const AI_TRADE_GAIN_PERCENT = 110;
/** Food a hungry computer nation asks for in one trade. */
export const AI_FOOD_ORDER = 200;
/** No war on a nation it made peace with during this many days. */
export const AI_PEACE_KEPT_DAYS = 10;
/** A nation holding more than this percent of all provinces is a threat others ally against. */
export const AI_THREAT_PERCENT = 30;

/** a computer nation with this many provinces starts no more wars */
export const AI_ENOUGH_LAND = 16;
/** the same in a challenge, where it is to be a match for the player and not run away from everyone */
export const AI_CHALLENGE_LAND = 20;
/** in a challenge the player is left alone by the computer for so many days, and then has to face one new enemy at a time */
export const AI_CHALLENGE_PEACE_DAYS = 10;
/** and gets peace for the asking once it is down to this percent of the land it began with */
export const AI_MERCY_PERCENT = 75;

/** and at this percent of it the computer only defends itself against the player: a country is never wiped out by it */
export const AI_SPARE_PERCENT = 50;

/** The computer's own countries only fill the map, unless the player has asked for a challenge. One that looks after an absent player's country does its best. */
export const isFiller = (view: NationView): boolean => !view.nations[view.me].isHuman && !view.rules.challenge;

/** a player in a challenge who has lost a good part of its country */
export function beaten(view: NationView, n: NationSummary, percent = AI_MERCY_PERCENT): boolean {
  const { owners } = layoutOf(view.map);
  return n.isHuman && !!view.rules.challenge && owners.length === view.provinces.length && n.provinces * 100 <= owners.reduce((sum, o) => sum + (o === n.id ? 1 : 0), 0) * percent;
}

const tradeValue = (good: keyof Stock, amount: number) => AI_VALUE[good] * amount;

/** Goods the nation must keep. */
function reserve(view: NationView, good: keyof Stock): number {
  if (good === 'food') return (view.upkeep + UNIT_EATS) * AI_TRADE_FOOD_DAYS;
  if (good === 'money') return AI_TRADE_MONEY_FLOOR;
  return 0;
}

/**
 * Declaring war, answering proposals, seeking allies and food. Pure: the same view gives the same
 * orders. Every order fits the relations in the view, so the game accepts them. `budget` is the
 * stock left for building and recruiting; what accepted trades and open trade offers give away is
 * taken from it, and what accepted trades bring in is not added until it has arrived.
 */
export function diplomacyOrders(view: NationView, budget: Stock): Order[] {
  const me = view.me;
  const self = view.nations[me];
  const orders: Order[] = [];
  const total = view.provinces.reduce((n, p) => n + (p.out ? 0 : 1), 0);
  const others = view.nations.filter((n) => n.alive && n.id !== me);
  const enemies = others.filter((n) => n.relation === 'war');
  const friendly = new Set<number>();
  const sharesEnemy = (n: NationSummary) => n.atWarWith.some((e) => self.atWarWith.includes(e));
  const biggest = others.reduce<NationSummary | null>((b, n) => (!b || n.provinces > b.provinces ? n : b), null);
  const threat = biggest && biggest.provinces > self.provinces && biggest.provinces * 100 > total * AI_THREAT_PERCENT ? biggest : null;

  // goods promised in my own open trade offers stay in store
  for (const p of view.proposals)
    if (p.from === me && p.kind === 'trade' && !p.rejected && p.trade) budget[p.trade.give] -= p.trade.giveAmount;

  // 1. answer what others proposed; once one treaty with a nation is accepted, the game drops its
  // other treaty proposals to us, so they are left unanswered
  const treatyWith = new Set<number>();
  for (const p of view.proposals) {
    if (p.to !== me || p.rejected || p.expires <= view.tick) continue;
    if (p.kind !== 'trade' && treatyWith.has(p.from)) continue;
    const from = view.nations[p.from];
    const accept = from.alive && wants(view, p, from, budget, threat, sharesEnemy(from));
    orders.push({ type: 'respond', nation: me, proposal: p.id, accept });
    if (accept) {
      friendly.add(p.from);
      if (p.kind !== 'trade') treatyWith.add(p.from);
      // what we give leaves the store now; what we get is not counted until it has arrived
      else budget[p.trade!.get] -= p.trade!.getAmount;
    }
  }

  const proposed = (target: number, kind: Proposal['kind']) =>
    view.proposals.some((p) => p.from === me && p.to === target && p.kind === kind);

  // 2. war on a neighbour that is no stronger, when at war with nobody
  const borders = new Set<number>();
  for (const p of view.provinces)
    if (p.owner === me) for (const e of p.neighbors) if (view.provinces[e.to].owner !== me) borders.add(view.provinces[e.to].owner);
  const keptPeace = (n: NationSummary) =>
    n.peaceMade >= 0 && view.tick - n.peaceMade < AI_PEACE_KEPT_DAYS * STEPS_PER_DAY;
  // the weakest; among equals the one with fewest wars already, then the one it likes least, then
  // the next number after its own (so equal neighbours are not all picked in the same order)
  const count = view.nations.length;
  const rank = (n: NationSummary) => [n.provinces, n.atWarWith.length, n.myOpinion, (n.id - me + count) % count];
  const before = (a: NationSummary, b: NationSummary) => {
    const x = rank(a), y = rank(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i];
    return false;
  };
  let target: NationSummary | null = null;
  // the computer never goes for a player, does not grow without end, and begins no wars for a player who is away
  const filler = isFiller(view), mayAttack = !self.isHuman && self.provinces < (filler ? AI_ENOUGH_LAND : AI_CHALLENGE_LAND);
  if (mayAttack && enemies.length === 0 && view.tick >= AI_PEACEFUL_DAYS * STEPS_PER_DAY)
    for (const n of others) {
      if (!borders.has(n.id) || n.relation !== 'peace' || friendly.has(n.id) || n.provinces > self.provinces) continue;
      if (proposed(n.id, 'alliance') || proposed(n.id, 'passage') || proposed(n.id, 'trade') || keptPeace(n)) continue;
      if (n.isHuman && (filler || startPeace(view) || view.tick < AI_CHALLENGE_PEACE_DAYS * STEPS_PER_DAY || n.atWarWith.length > 0)) continue;
      if (n.pactUntil !== undefined) continue; // it keeps its word
      if (!target || before(n, target)) target = n;
    }
  if (target) orders.push({ type: 'declareWar', nation: me, target: target.id });

  // 3. ask for peace from an enemy that is clearly stronger
  for (const e of enemies)
    if ((e.provinces * 5 > self.provinces * 6 || (e.isHuman && filler)) && !friendly.has(e.id) && !proposed(e.id, 'peace'))
      orders.push({ type: 'propose', nation: me, target: e.id, kind: 'peace' });

  // 4. seek allies: against a nation grown too big, or against a shared enemy (one offer at a time)
  const partner = others.find(
    (n) =>
      !(view.rules.teams && (n.team || self.team)) && n !== target && n !== threat && !friendly.has(n.id) && (n.relation === 'peace' || n.relation === 'passage') && n.myOpinion >= 0 &&
      ((threat && (n.atWarWith.includes(threat.id) || self.atWarWith.includes(threat.id))) || sharesEnemy(n)) &&
      !proposed(n.id, 'alliance'),
  );
  if (partner) orders.push({ type: 'propose', nation: me, target: partner.id, kind: 'alliance' });

  // 5. short of food: offer money for it
  const hungry = view.income.food < view.upkeep && view.stock.food < reserve(view, 'food') * 2;
  if (hungry) {
    const pay = Math.ceil((tradeValue('food', AI_FOOD_ORDER) * (AI_TRADE_GAIN_PERCENT + 10)) / 100 / AI_VALUE.money);
    const seller = others.find((n) => n !== target && n.relation !== 'war' && n.myOpinion >= 0 && !proposed(n.id, 'trade'));
    if (seller && budget.money >= pay + reserve(view, 'money')) {
      const trade: Trade = { give: 'money', giveAmount: pay, get: 'food', getAmount: AI_FOOD_ORDER };
      orders.push({ type: 'propose', nation: me, target: seller.id, kind: 'trade', trade });
      budget.money -= pay;
    }
  }
  return orders;
}

/** Whether to accept a proposal; only what still fits the relation is accepted. */
function wants(
  view: NationView, p: Proposal, from: NationSummary, budget: Stock, threat: NationSummary | null, sharesEnemy: boolean,
): boolean {
  const self = view.nations[view.me];
  const like = from.myOpinion;
  switch (p.kind) {
    case 'peace':
      // a player who wants peace gets it from the computer
      if (from.relation === 'war' && ((from.isHuman && isFiller(view)) || beaten(view, from))) return true;
      return from.relation === 'war' && like > -50 && (self.provinces * 5 <= from.provinces * 6 || self.atWarWith.length >= 2);
    case 'pact':
      if (from.relation === 'war') return (from.isHuman && isFiller(view)) || beaten(view, from) || (like > -50 && (self.provinces * 5 <= from.provinces * 6 || self.atWarWith.length >= 2));
      return like > -25 || (from.isHuman && isFiller(view));
    case 'passage':
      return from.relation === 'peace' && like >= 10;
    case 'alliance':
      return (
        (from.relation === 'peace' || from.relation === 'passage') &&
        (like >= 25 || (like > -20 && (sharesEnemy || (threat !== null && threat.id !== from.id))))
      );
    case 'trade': {
      const t = p.trade;
      if (!t || from.relation === 'war' || like <= -20) return false;
      // the proposer gives t.give and gets t.get from me
      if (budget[t.get] - t.getAmount < reserve(view, t.get)) return false;
      return tradeValue(t.give, t.giveAmount) * 100 >= tradeValue(t.get, t.getAmount) * AI_TRADE_GAIN_PERCENT;
    }
  }
}
