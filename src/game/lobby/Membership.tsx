// The membership on the account page: what one has, the medals, what each kind gives, and the link to invite friends with.
import { Check, Copy, Medal } from 'lucide-react';
import { useState } from 'react';
import { BEST_SHARE, FRIEND, isEarned, MEDALS, RANKED_PLAYERS, TIER_DAYS, TIER_GIVES, TIER_NAME, TIER_PRICE, TIERS, type EarnedTier, type Standing, type Tier } from '../../match/tiers';
import { buyTier } from '../../net/account';
import { ApiError } from '../../net/api';
import { friendLink } from '../../net/routes';
import { ErrorText, secondaryButton } from './LobbyParts';
import { Sheet } from './SitePage';
import { SENDING_ERROR } from './text';

const date = (ms: number): string => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const count = (n: number | null): string => (n === null ? 'No limit' : String(n));

const ROWS: [string, (t: Tier) => string][] = [
  ['Games at once', (t) => count(TIER_GIVES[t].games)],
  ['Games of your own', (t) => count(TIER_GIVES[t].own)],
  ['Waiting in each queue', (t) => String(TIER_GIVES[t].queue)],
  ['Buildings finished sooner', (t) => (TIER_GIVES[t].faster ? `${TIER_GIVES[t].faster}%` : '–')],
  ['Finished games day by day', (t) => (TIER_GIVES[t].curves ? 'Yes' : '–')],
  ['Old spy reports kept', (t) => (TIER_GIVES[t].reports ? 'Yes' : '–')],
  ['Own colour, flag and army names', (t) => (TIER_GIVES[t].looks ? 'Yes' : '–')],
];

export function TierTable({ mine }: { mine?: Tier }) {
  const cell = (t: Tier) => `px-1.5 py-2 text-center ${t === mine ? 'bg-amber-200/60 font-bold' : ''}`;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse font-body text-[15px]">
        <thead>
          <tr className="border-b border-ink/30 font-display">
            <td />
            {TIERS.map((t) => <th key={t} scope="col" className={cell(t)}>{TIER_NAME[t]}</th>)}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([name, value]) => (
            <tr key={name} className="border-b border-ink/15">
              <th scope="row" className="py-2 pr-1 text-left font-normal leading-tight">{name}</th>
              {TIERS.map((t) => <td key={t} className={cell(t)}>{value(t)}</td>)}
            </tr>
          ))}
          <tr>
            <th scope="row" className="py-2 pr-1 text-left font-normal leading-tight">Medals for {TIER_DAYS} days</th>
            {TIERS.map((t) => <td key={t} className={cell(t)}>{isEarned(t) ? TIER_PRICE[t] : '–'}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function MedalRules() {
  return (
    <ul className="list-disc space-y-1 pl-5 font-body text-[15px]">
      <li><b>{MEDALS.day} medals</b> for every day you give at least one order in a game.</li>
      <li><b>{MEDALS.win} medals</b> for winning, and <b>{MEDALS.top}</b> for ending among the best {100 / BEST_SHARE}%, in open games with at least {RANKED_PLAYERS} active players.</li>
    </ul>
  );
}

export function Membership({ standing }: { standing: Standing }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = friendLink(window.location.origin, standing.invite);
  const buy = async (tier: EarnedTier) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await buyTier(tier);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : SENDING_ERROR);
    }
    setBusy(false);
  };
  return (
    <>
      <Sheet title="Membership">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-sm bg-ink/[0.07] px-3 py-2 font-body text-[17px]">
          <span><b>{TIER_NAME[standing.tier]}</b>{standing.until !== null && <span className="text-[15px] text-ink/75"> until {date(standing.until)}</span>}</span>
          <span className="flex items-center gap-1.5"><Medal className="h-5 w-5 text-[#7a5a1d]" aria-hidden /> <b>{standing.medals}</b> medals</span>
        </div>
        <TierTable mine={standing.tier} />
        <div className="flex gap-2">
          {(['bronze', 'silver'] as const).map((t) => (
            <button key={t} type="button" disabled={busy || standing.medals < TIER_PRICE[t]} onClick={() => void buy(t)} className={`${secondaryButton} flex-1 disabled:opacity-50`}>
              {TIER_NAME[t]} · {TIER_PRICE[t]} medals
            </button>
          ))}
        </div>
        {error && <ErrorText>{error}</ErrorText>}
        <h3 className="font-display text-[16px] font-semibold">How you get medals</h3>
        <MedalRules />
        <p className="font-body text-[14px] text-ink/75">When a membership runs out you are back to Free. Your games go on, and nothing you have built is lost. Gold cannot be earned with medals.</p>
      </Sheet>
      <Sheet title="Invite friends">
        <p className="font-body text-[15px]">You get Bronze for {FRIEND.bronzeDays} days when a friend joins a first game, and Silver for {FRIEND.silverDays} days when the friend has played on {FRIEND.friendPlays} different days. Silver is given for one friend every {FRIEND.silverEveryDays} days.</p>
        <div className="flex gap-1">
          <input readOnly value={link} aria-label="Your invitation link" onFocus={(e) => e.currentTarget.select()} className="h-11 min-w-0 flex-1 rounded-sm border border-ink/30 bg-parchment-light px-2 font-body text-[14px] outline-none" />
          <button
            type="button"
            aria-label="Copy your invitation link"
            className="flex h-11 w-11 items-center justify-center rounded-sm border border-ink/40 hover:bg-ink/10"
            onClick={() =>
              navigator.clipboard?.writeText(link).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              }, () => {})
            }
          >
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          </button>
        </div>
      </Sheet>
    </>
  );
}
