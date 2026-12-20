import type { NationView } from '../../sim';

/** Proposals made to the player that still wait for an answer; the Inbox lists exactly these. */
export const waitingProposals = (view: NationView) => view.proposals.filter((p) => p.to === view.me && !p.rejected);

/** The number the Post badge shows. */
export const inboxCount = (view: NationView): number => waitingProposals(view).length;

/** The Post badge in a match: waiting proposals, plus one while an away summary is waiting to be read. */
export const postBadgeCount = (view: NationView, awayPending: boolean): number => inboxCount(view) + (awayPending ? 1 : 0);
