import type { NationId, NationView, Proposal } from '../sim';
import { theNation } from '../sim/names';
import { UNKNOWN_NATION } from './screenText';
import { STOCK_NAME, TREATY_NAME } from './words';

export type DiplomacyAction = 'peace' | 'passage' | 'alliance' | 'trade' | 'declareWar' | 'cancelTreaty';

export interface ActionChoice {
  action: DiplomacyAction;
  label: string;
  help: string;
  /** why it cannot be done now, or null */
  disabled: string | null;
}

const LABEL: Record<DiplomacyAction, string> = {
  peace: 'Propose peace',
  passage: 'Ask for passage',
  alliance: 'Propose alliance',
  trade: 'Trade…',
  declareWar: 'Declare war',
  cancelTreaty: 'End treaty',
};
const HELP: Record<DiplomacyAction, string> = {
  peace: "The war ends if they agree. Armies in each other's land go home.",
  passage: "Your armies may cross each other's land.",
  alliance: "You see what they see, may cross each other's land and win together.",
  trade: 'Swap goods or money with them.',
  declareWar: 'The war begins at once. Break a treaty and they will long remember it.',
  cancelTreaty: "The treaty ends at once and your armies in each other's land go home. They will remember it.",
};
const BY_RELATION: Record<string, DiplomacyAction[]> = {
  war: ['peace'],
  peace: ['passage', 'alliance', 'trade', 'declareWar'],
  passage: ['alliance', 'trade', 'cancelTreaty', 'declareWar'],
  alliance: ['trade', 'cancelTreaty', 'declareWar'],
};

/** The buttons for another nation: what may be proposed or done given how the viewer stands to it. */
export function actionsFor(view: NationView, other: NationId): ActionChoice[] {
  const n = view.nations[other];
  if (!n || !n.alive || other === view.me || !n.relation || !view.nations[view.me]?.alive) return [];
  return BY_RELATION[n.relation].map((action) => {
    const mine = view.proposals.find((p) => p.from === view.me && p.to === other && p.kind === action);
    const disabled = !mine ? null : mine.rejected ? 'Turned down just now. Try again in a couple of days.' : 'Waiting for an answer.';
    return { action, label: LABEL[action], help: HELP[action], disabled };
  });
}

export function attitude(opinion: number): string {
  return opinion >= 25 ? 'friendly' : opinion <= -25 ? 'hostile' : 'neutral';
}

/** How an army looks on the map: own, enemy (at war), ally, or neutral. */
export function armyStance(view: NationView, owner: NationId): 'mine' | 'enemy' | 'ally' | 'neutral' {
  if (owner === view.me) return 'mine';
  const r = view.nations[owner]?.relation;
  return r === 'war' ? 'enemy' : r === 'alliance' ? 'ally' : 'neutral';
}

/** A proposal to the viewer, in words. */
export function proposalText(view: NationView, p: Proposal): string {
  const from = view.nations[p.from]?.name ?? UNKNOWN_NATION;
  if (p.kind === 'trade' && p.trade)
    return `${theNation(from, true)} offers ${p.trade.giveAmount} ${STOCK_NAME[p.trade.give]} for ${p.trade.getAmount} ${STOCK_NAME[p.trade.get]}.`;
  return `${theNation(from, true)} proposes ${TREATY_NAME[p.kind]}.`;
}

/** Changes exactly when the diplomacy panel has to be redrawn. */
export function diplomacyKey(view: NationView): string {
  return JSON.stringify([
    view.nations.map((n) => [n.alive, n.relation, n.provinces, attitude(n.opinionOfMe), n.atWarWith.length]),
    view.proposals.map((p) => [p.id, p.rejected]),
    view.stock,
  ]);
}
