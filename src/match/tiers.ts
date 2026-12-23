// The kinds of membership, what each gives, and the medals earned by playing. Shared by the server and the pages.
// Nothing here is money, goods or troops: a member may play more games and plan further ahead, not buy a victory.

import type { Look } from '../sim/looks';

export type Tier = 'free' | 'bronze' | 'silver' | 'gold';
export const TIERS: readonly Tier[] = ['free', 'bronze', 'silver', 'gold'];
export const TIER_NAME: Record<Tier, string> = { free: 'Free', bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };
export const isTier = (v: unknown): v is Tier => typeof v === 'string' && (TIERS as readonly string[]).includes(v);

export interface TierGives {
  /** games one is in at once, and games of one's own among them; null: no limit */
  games: number | null;
  own: number | null;
  /** buildings, and units, that can wait in a province */
  queue: number;
  /** percent less time for buildings */
  faster: number;
  /** finished games day by day, and the reports of one's spies kept from day to day */
  curves: boolean;
  reports: boolean;
  /** a colour and a flag of one's own, and names for armies */
  looks: boolean;
}
export const TIER_GIVES: Record<Tier, TierGives> = {
  free: { games: 2, own: 1, queue: 2, faster: 0, curves: false, reports: false, looks: false },
  bronze: { games: 4, own: 4, queue: 4, faster: 5, curves: true, reports: false, looks: false },
  silver: { games: 8, own: 8, queue: 6, faster: 10, curves: true, reports: true, looks: true },
  gold: { games: null, own: null, queue: 10, faster: 15, curves: true, reports: true, looks: true },
};

/** medals for a day with at least one order given, for a place among the best, and for winning */
export const MEDALS = { day: 3, top: 60, win: 150 } as const;
/** what a membership earned with medals costs, and how long it lasts; gold cannot be earned */
export const TIER_PRICE = { bronze: 90, silver: 300 } as const;
export type EarnedTier = keyof typeof TIER_PRICE;
export const isEarned = (v: unknown): v is EarnedTier => v === 'bronze' || v === 'silver';
export const TIER_DAYS = 30;

/** winning and the best places count in open games with at least this many real players: ones who gave orders on so many days */
export const RANKED_PLAYERS = 10;
export const RANKED_DAYS = 2;
/** one in so many of the real players is among the best */
export const BEST_SHARE = 10;

/** a friend one has invited: bronze when the friend joins a first game, silver when the friend has played on so many days */
export const FRIEND = { bronzeDays: 7, silverDays: 14, friendPlays: 5, silverEveryDays: 30 } as const;

/** how a membership and the medals stand, for the one who has them */
export interface Standing {
  tier: Tier;
  /** epoch ms; null for the free one */
  until: number | null;
  medals: number;
  /** the code in the link to invite friends with */
  invite: string;
  /** the colour and flag chosen; they are carried while the membership gives them */
  look: Look;
}
