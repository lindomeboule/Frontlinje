import {
  DAYS_PROPOSAL_LASTS, OPINION_COMMON_ENEMY_PER_DAY, OPINION_REJECTED, OPINION_TRADE, OPINION_TREATY_BROKEN,
  CAPITAL_MORALE_FLOOR, OPINION_PACT_BROKEN, OPINION_SURPRISE, OPINION_WAR_DECLARED, PACT_BROKEN_MORALE, PACT_DAYS, STEPS_PER_DAY, TRADE_MAX,
} from './balance';
import { MSG } from './messages';
import { pushEvent } from './movement';
import { alliesOf, pactUntil, setPact, pairIndex, relationOf, remember, sameTeam, sendHome, setRelation, startPeace } from './relations';
import { PROPOSAL_KINDS, STOCK_KEYS, type GameState, type Nation, type Order, type OrderResult, type ProposalKind, type Relation, type Trade } from './types';

const OK: OrderResult = { ok: true };
const no = (reason: string): OrderResult => ({ ok: false, reason });
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isAmount = (v: unknown): v is number => isId(v) && v >= 1 && v <= TRADE_MAX;

type DiplomacyOrder = Extract<Order, { type: 'declareWar' | 'propose' | 'respond' | 'cancelTreaty' }>;

/** Which relations a proposal of each kind can be made from, and what it turns them into. */
const ALLOWED_FROM: Record<ProposalKind, Relation[]> = {
  peace: ['war'],
  passage: ['peace'],
  alliance: ['peace', 'passage'],
  trade: ['peace', 'passage', 'alliance'],
  pact: ['war', 'peace', 'passage', 'alliance'],
};
const NOT_NOW: Record<ProposalKind, string> = {
  peace: MSG.notAtWar,
  passage: MSG.passageOnlyInPeace,
  alliance: MSG.noAllianceNow,
  trade: MSG.noTradeWithEnemy,
  pact: MSG.invalidOrder,
};

function validTrade(t: unknown): t is Trade {
  if (t === null || typeof t !== 'object') return false;
  const x = t as Record<string, unknown>;
  return (
    STOCK_KEYS.includes(x.give as Trade['give']) && STOCK_KEYS.includes(x.get as Trade['get']) &&
    x.give !== x.get && isAmount(x.giveAmount) && isAmount(x.getAmount)
  );
}

/** The other nation of an order, checked. */
function other(state: GameState, nation: Nation, target: unknown): Nation | string {
  if (!isId(target)) return MSG.invalidOrder;
  const t = state.nations[target];
  if (!t) return MSG.unknownNation;
  if (t.id === nation.id) return MSG.ownNation;
  if (!t.alive) return MSG.theirNationFallen;
  return t;
}

/** Declaring war, proposing, answering and ending treaties. Called by applyOrder for a living nation. */
export function applyDiplomacy(state: GameState, nation: Nation, order: DiplomacyOrder): OrderResult {
  if (order.type === 'respond') return respond(state, nation, order);
  const target = other(state, nation, order.target);
  if (typeof target === 'string') return no(target);
  const relation = relationOf(state, nation.id, target.id)!;

  if (order.type !== 'propose' && sameTeam(state, nation.id, target.id)) return no(MSG.teammate);
  if (order.type === 'declareWar') {
    if (relation === 'war') return no(MSG.alreadyAtWar);
    if (target.isHuman && startPeace(state)) return no(MSG.peaceBetweenPlayers(state.rules.peaceDays!));
    beginWar(state, nation.id, target.id);
    return OK;
  }

  if (order.type === 'cancelTreaty') {
    if (relation !== 'passage' && relation !== 'alliance') return no(MSG.noTreatyToEnd);
    setRelation(state, nation.id, target.id, 'peace');
    dropTreatyProposals(state, nation.id, target.id);
    sendHome(state, nation.id, target.id);
    remember(state, target.id, nation.id, OPINION_TREATY_BROKEN);
    pushEvent(state, { tick: state.tick, type: 'treatyBroken', nation: nation.id, target: target.id, kind: relation });
    return OK;
  }

  // propose
  const kind = order.kind;
  if (!PROPOSAL_KINDS.includes(kind)) return no(MSG.unknownProposal);
  if (!ALLOWED_FROM[kind].includes(relation)) return no(NOT_NOW[kind]);
  if (kind === 'alliance' && (nation.team || target.team)) return no(MSG.teamsAreSet);
  if (kind === 'alliance' && isFull(state, nation.id))
    return no(MSG.allyCap(state.rules.maxAllies!));
  if (kind === 'pact' && !(PACT_DAYS as readonly unknown[]).includes(order.days)) return no(MSG.invalidOrder);
  let trade: Trade | null = null;
  if (kind === 'trade') {
    if (!validTrade(order.trade)) return no(MSG.badTradeTerms);
    const t = order.trade;
    trade = { give: t.give, giveAmount: t.giveAmount, get: t.get, getAmount: t.getAmount };
    if (nation.stock[trade.give] < trade.giveAmount) return no(MSG.cantGiveThatMuch);
  }
  if (state.proposals.some((p) => p.from === nation.id && p.to === target.id && p.kind === kind))
    return no(MSG.alreadyProposed);
  state.proposals.push({
    id: state.nextProposalId++,
    from: nation.id,
    to: target.id,
    kind,
    trade,
    ...(kind === 'pact' ? { days: order.days } : {}),
    expires: state.tick + DAYS_PROPOSAL_LASTS * STEPS_PER_DAY,
    rejected: false,
  });
  pushEvent(state, { tick: state.tick, type: 'proposed', nation: nation.id, target: target.id, kind, ...(kind === 'pact' ? { days: order.days } : {}) });
  return OK;
}

/** War between two living nations that are not at war; `surprise`: nobody declared it, and every country thinks less of whoever began. */
export function beginWar(state: GameState, nation: number, target: number, surprise = false): void {
  const relation = relationOf(state, nation, target);
  if (relation === 'passage' || relation === 'alliance') remember(state, target, nation, OPINION_TREATY_BROKEN);
  remember(state, target, nation, OPINION_WAR_DECLARED);
  if (surprise) for (const n of state.nations) if (n.alive && n.id !== nation) remember(state, n.id, nation, OPINION_SURPRISE);
  if (pactUntil(state, nation, target) >= 0) {
    // a broken word: one's own people are ashamed of it, and nobody else forgets it soon
    setPact(state, nation, target, null);
    for (const p of state.provinces) if (p.owner === nation && p.morale > CAPITAL_MORALE_FLOOR) p.morale = Math.max(CAPITAL_MORALE_FLOOR, p.morale - PACT_BROKEN_MORALE);
    for (const n of state.nations) if (n.alive && n.id !== nation) remember(state, n.id, nation, OPINION_PACT_BROKEN);
    pushEvent(state, { tick: state.tick, type: 'pactBroken', nation, target });
  }
  setRelation(state, nation, target, 'war');
  state.proposals = state.proposals.filter((p) => !between(p, nation, target));
  pushEvent(state, { tick: state.tick, type: 'warDeclared', nation, target, ...(surprise ? { surprise: true as const } : {}) });
}

/** True when the match caps allies and this nation has reached the cap. */
const isFull = (state: GameState, id: number): boolean =>
  state.rules.maxAllies !== null && alliesOf(state, id).length >= state.rules.maxAllies;

const between = (p: { from: number; to: number }, a: number, b: number) =>
  (p.from === a && p.to === b) || (p.from === b && p.to === a);

function respond(state: GameState, nation: Nation, order: Extract<Order, { type: 'respond' }>): OrderResult {
  if (!isId(order.proposal) || typeof order.accept !== 'boolean') return no(MSG.invalidOrder);
  const p = state.proposals.find((x) => x.id === order.proposal);
  if (!p || p.to !== nation.id) return no(MSG.proposalMissing);
  if (p.rejected) return no(MSG.proposalDeclined);
  if (p.expires <= state.tick) return no(MSG.proposalExpired);
  const from = state.nations[p.from];
  if (!from.alive) return no(MSG.theirNationFallen);

  if (!order.accept) {
    p.rejected = true;
    remember(state, p.from, p.to, OPINION_REJECTED);
    pushEvent(state, { tick: state.tick, type: 'rejected', nation: nation.id, target: p.from, kind: p.kind });
    return OK;
  }
  const relation = relationOf(state, p.from, p.to)!;
  if (!ALLOWED_FROM[p.kind].includes(relation)) return no(MSG.proposalNoLongerFits);
  if (p.kind === 'alliance' && (isFull(state, p.from) || isFull(state, p.to)))
    return no(MSG.allyCapOther(state.rules.maxAllies!));
  if (p.kind === 'trade') {
    const t = p.trade!;
    if (from.stock[t.give] < t.giveAmount || nation.stock[t.get] < t.getAmount) return no(MSG.tradeUnaffordable);
    from.stock[t.give] -= t.giveAmount;
    nation.stock[t.give] += t.giveAmount;
    nation.stock[t.get] -= t.getAmount;
    from.stock[t.get] += t.getAmount;
    remember(state, p.from, p.to, OPINION_TRADE);
    remember(state, p.to, p.from, OPINION_TRADE);
  } else if (p.kind === 'pact') {
    // it ends when a day does, so that the day told is the day it is; whoever is at war makes peace by it; a longer promise is never made shorter
    if (relation === 'war') {
      setRelation(state, p.from, p.to, 'peace');
      dropTreatyProposals(state, p.from, p.to);
      endWar(state, p.from, p.to);
    }
    setPact(state, p.from, p.to, Math.max(pactUntil(state, p.from, p.to), (Math.ceil(state.tick / STEPS_PER_DAY) + p.days!) * STEPS_PER_DAY));
  } else {
    setRelation(state, p.from, p.to, p.kind);
    dropTreatyProposals(state, p.from, p.to);
    if (p.kind === 'peace') endWar(state, p.from, p.to);
  }
  state.proposals = state.proposals.filter((q) => q !== p);
  pushEvent(state, { tick: state.tick, type: 'treaty', nation: nation.id, target: p.from, kind: p.kind, ...(p.days ? { days: p.days } : {}) });
  return OK;
}

/** the armies in each other's land go home, and the day is remembered */
export function endWar(state: GameState, a: number, b: number): void {
  sendHome(state, a, b);
  state.peaceMade[pairIndex(state.nations.length, a, b)] = state.tick;
}

/** A player takes over a country during the peace at the start: its wars with other players' countries end. */
export function peaceForPlayer(state: GameState, nation: number): void {
  if (!startPeace(state)) return;
  for (const n of state.nations) {
    if (n.id === nation || !n.alive || !n.isHuman || relationOf(state, n.id, nation) !== 'war') continue;
    setRelation(state, n.id, nation, 'peace');
    dropTreatyProposals(state, n.id, nation);
    endWar(state, n.id, nation);
    pushEvent(state, { tick: state.tick, type: 'treaty', nation, target: n.id, kind: 'peace' });
  }
}

/** Once the relation between a and b changes, their other open peace, passage and alliance proposals no longer fit. */
export function dropTreatyProposals(state: GameState, a: number, b: number): void {
  state.proposals = state.proposals.filter((p) => p.kind === 'trade' || !between(p, a, b));
}

/** Every step: proposals that ran out or whose nations are out disappear. */
export function cleanProposals(state: GameState): void {
  if (state.proposals.length === 0) return;
  state.proposals = state.proposals.filter(
    (p) => p.expires > state.tick && state.nations[p.from].alive && state.nations[p.to].alive,
  );
}

/** Once per game day: a shared enemy brings nations closer, then every opinion drifts one step towards zero. */
export function dailyDiplomacy(state: GameState): void {
  const count = state.nations.length;
  const enemies: number[][] = state.nations.map(() => []);
  for (let a = 0; a < count; a++)
    for (let b = a + 1; b < count; b++)
      if (state.nations[a].alive && state.nations[b].alive && relationOf(state, a, b) === 'war') {
        enemies[a].push(b);
        enemies[b].push(a);
      }
  const mark = new Array<number>(count).fill(-1);
  for (let a = 0; a < count; a++) {
    if (enemies[a].length === 0) continue;
    for (const e of enemies[a]) mark[e] = a;
    for (let b = 0; b < count; b++)
      if (b !== a && relationOf(state, a, b) !== 'war' && enemies[b].some((e) => mark[e] === a))
        remember(state, a, b, OPINION_COMMON_ENEMY_PER_DAY);
  }
  for (const row of state.opinion)
    for (let b = 0; b < row.length; b++) row[b] += row[b] > 0 ? -1 : row[b] < 0 ? 1 : 0;
}
