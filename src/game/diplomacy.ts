import type { NationId, NationView, Proposal } from '../sim';
import { MSG } from '../sim/messages';
import { theNation } from '../sim/names';
import { PACT_BROKEN_MORALE, STEPS_PER_DAY } from '../sim/balance';
import { sameTeam, startPeace } from '../sim/relations';
import { UNKNOWN_NATION } from './screenText';
import { STOCK_NAME, TREATY_NAME } from './words';

export type DiplomacyAction = 'peace' | 'passage' | 'alliance' | 'trade' | 'pact' | 'declareWar' | 'cancelTreaty';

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
  pact: 'Promise peace…',
  declareWar: 'Declare war',
  cancelTreaty: 'End treaty',
};
const HELP: Record<DiplomacyAction, string> = {
  peace: "The war ends if they agree. Armies in each other's land go home.",
  passage: "Your armies may cross each other's land.",
  alliance: "You see what they see, may cross each other's land and win together.",
  trade: 'Swap goods or money with them.',
  pact: `Neither goes to war with the other for some days. Whoever breaks it loses ${PACT_BROKEN_MORALE} morale in the whole country.`,
  declareWar: 'The war begins at once. Break a treaty and they will long remember it.',
  cancelTreaty: "The treaty ends at once and your armies in each other's land go home. They will remember it.",
};
const BY_RELATION: Record<string, DiplomacyAction[]> = {
  war: ['peace', 'pact'],
  peace: ['pact', 'passage', 'alliance', 'trade', 'declareWar'],
  passage: ['pact', 'alliance', 'trade', 'cancelTreaty', 'declareWar'],
  alliance: ['pact', 'trade', 'cancelTreaty', 'declareWar'],
};

/** the game day a promise lasts to, as people count */
export const dayOf = (tick: number): number => Math.ceil(tick / STEPS_PER_DAY) + 1;

/** The buttons for another nation: what may be proposed or done given how the viewer stands to it. */
export function actionsFor(view: NationView, other: NationId): ActionChoice[] {
  const n = view.nations[other];
  if (!n || !n.alive || other === view.me || !n.relation || !view.nations[view.me]?.alive) return [];
  // the teams are set from the start: no other alliances, and no way out of one's own
  const mate = sameTeam(view, view.me, other), teams = view.nations[view.me].team || n.team;
  return BY_RELATION[n.relation].filter((a) => (mate ? a === 'trade' : !(teams && a === 'alliance'))).map((action) => {
    const mine = view.proposals.find((p) => p.from === view.me && p.to === other && p.kind === action);
    if (action === 'declareWar' && n.isHuman && startPeace(view)) return { action, label: LABEL[action], help: HELP[action], disabled: MSG.peaceBetweenPlayers(view.rules.peaceDays!) };
    if (action === 'declareWar' && n.pactUntil !== undefined) return { action, label: 'Break the promise: declare war', help: `You have promised peace until day ${dayOf(n.pactUntil)}. Breaking it costs ${PACT_BROKEN_MORALE} morale in your whole country, and everyone will trust you less.`, disabled: null };
    const disabled = !mine ? null : mine.rejected ? 'Turned down just now. Try again in a couple of days.' : 'Waiting for an answer.';
    return { action, label: LABEL[action], help: HELP[action], disabled };
  });
}

export function attitude(opinion: number): string {
  return opinion >= 25 ? 'friendly' : opinion <= -25 ? 'hostile' : 'neutral';
}

/** A proposal to the viewer, in words. */
export function proposalText(view: NationView, p: Proposal): string {
  const from = view.nations[p.from]?.name ?? UNKNOWN_NATION;
  if (p.kind === 'trade' && p.trade)
    return `${theNation(from, true)} offers ${p.trade.giveAmount} ${STOCK_NAME[p.trade.give]} for ${p.trade.getAmount} ${STOCK_NAME[p.trade.get]}.`;
  if (p.kind === 'pact') return `${theNation(from, true)} offers a promise of peace for ${p.days} days.`;
  return `${theNation(from, true)} proposes ${TREATY_NAME[p.kind]}.`;
}

/** Changes exactly when the diplomacy panel has to be redrawn. */
export function diplomacyKey(view: NationView): string {
  return JSON.stringify([
    view.nations.map((n) => [n.alive, n.relation, n.pactUntil, n.provinces, attitude(n.opinionOfMe), n.atWarWith.length]),
    view.proposals.map((p) => [p.id, p.rejected]),
    view.stock,
  ]);
}
