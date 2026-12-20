import type { NationId, NationView, Proposal } from '../sim';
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
  peace: 'Föreslå fred',
  passage: 'Be om genomfart',
  alliance: 'Föreslå allians',
  trade: 'Handla…',
  declareWar: 'Förklara krig',
  cancelTreaty: 'Säg upp avtalet',
};
const HELP: Record<DiplomacyAction, string> = {
  peace: 'Kriget tar slut om de säger ja. Arméer i varandras land går hem.',
  passage: 'Era arméer får gå genom varandras land.',
  alliance: 'Ni ser vad den andra ser, får gå genom varandras land och vinner tillsammans.',
  trade: 'Byt varor eller pengar med dem.',
  declareWar: 'Kriget börjar direkt. Bryter ni ett avtal minns de det länge.',
  cancelTreaty: 'Avtalet upphör direkt och era arméer i varandras land går hem. De minns det.',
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
    const disabled = !mine ? null : mine.rejected ? 'Avböjt nyss. Försök igen om ett par dygn.' : 'Väntar på svar.';
    return { action, label: LABEL[action], help: HELP[action], disabled };
  });
}

export function attitude(opinion: number): string {
  return opinion >= 25 ? 'vänlig' : opinion <= -25 ? 'fientlig' : 'neutral';
}

/** How an army looks on the map: own, enemy (at war), ally, or neutral. */
export function armyStance(view: NationView, owner: NationId): 'mine' | 'enemy' | 'ally' | 'neutral' {
  if (owner === view.me) return 'mine';
  const r = view.nations[owner]?.relation;
  return r === 'war' ? 'enemy' : r === 'alliance' ? 'ally' : 'neutral';
}

/** A proposal to the viewer, in words. */
export function proposalText(view: NationView, p: Proposal): string {
  const from = view.nations[p.from]?.name ?? 'Okänd nation';
  if (p.kind === 'trade' && p.trade)
    return `${from} erbjuder ${p.trade.giveAmount} ${STOCK_NAME[p.trade.give]} för ${p.trade.getAmount} ${STOCK_NAME[p.trade.get]}.`;
  return `${from} föreslår ${TREATY_NAME[p.kind]}.`;
}

/** Changes exactly when the diplomacy panel has to be redrawn. */
export function diplomacyKey(view: NationView): string {
  return JSON.stringify([
    view.nations.map((n) => [n.alive, n.relation, n.provinces, attitude(n.opinionOfMe), n.atWarWith.length]),
    view.proposals.map((p) => [p.id, p.rejected]),
    view.stock,
  ]);
}
