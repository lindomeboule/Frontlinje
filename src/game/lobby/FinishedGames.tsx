// The games an account has finished, on its page: how each ended, and for members its curves.
import { Medal, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Curve, FinishedGame } from '../../match/history';
import { TIER_GIVES, type Tier } from '../../match/tiers';
import { finishedGames, gameCurves } from '../../net/account';
import { ApiError } from '../../net/api';
import { layoutOf } from '../../world/scenarios';
import { Flag } from '../art/flags';
import { Curves } from './Curves';
import { ErrorText, nationName, secondaryButton } from './LobbyParts';
import { Sheet } from './SitePage';
import { LOAD_ERROR, mapTitle } from './text';

const ordinal = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
/** "Won", "3rd of 12 players", "Eliminated · 9th of 12 players" */
export const resultText = (g: Pick<FinishedGame, 'won' | 'alive' | 'place' | 'players'>): string =>
  g.won ? `Won, among ${g.players} ${g.players === 1 ? 'player' : 'players'}` : `${g.alive ? '' : 'Eliminated · '}${ordinal(g.place)} of ${g.players} ${g.players === 1 ? 'player' : 'players'}`;

export function GameRow({ game: g, tier }: { game: FinishedGame; tier: Tier }) {
  const [curves, setCurves] = useState<Curve[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const show = () => {
    setOpen(!open);
    if (open || curves) return;
    setError(null);
    gameCurves(g.code).then(setCurves, (e) => setError(e instanceof ApiError ? e.message : LOAD_ERROR));
  };
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Flag nation={layoutOf(g.map).flags[g.nation]} width={36} />
        <div className="min-w-0 flex-1 font-body leading-snug">
          <div className="flex items-center gap-1.5 text-[16px] font-bold">{g.won && <Trophy className="h-4 w-4 shrink-0 text-[#7a5a1d]" aria-hidden />}<span className="truncate">{g.name}</span></div>
          <div className="text-[14px] text-ink/75">{nationName(g.nation, g.map)} · {mapTitle(g.map)} · {new Date(g.ended).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
          <div className="text-[15px]">{resultText(g)} · {g.points} points · {g.days} days{g.medals > 0 && <span className="whitespace-nowrap"> · <Medal className="inline h-4 w-4 text-[#7a5a1d]" aria-hidden /> {g.medals}</span>}</div>
        </div>
        {TIER_GIVES[tier].curves && <button type="button" aria-expanded={open} onClick={show} className="min-h-11 rounded-sm border border-ink/40 px-3 font-display text-[14px] font-semibold hover:bg-ink/10">{open ? 'Hide' : 'Day by day'}</button>}
      </div>
      {open && error && <ErrorText>{error}</ErrorText>}
      {open && curves && <Curves curves={curves} names={curves.map((c) => nationName(c.nation, g.map))} />}
    </li>
  );
}

const FIRST = 10;
export function FinishedGames({ tier }: { tier: Tier }) {
  const [games, setGames] = useState<FinishedGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    finishedGames().then((g) => live && setGames(g), (e) => live && setError(e instanceof ApiError ? e.message : LOAD_ERROR));
    return () => {
      live = false;
    };
  }, []);
  const won = games?.filter((g) => g.won).length ?? 0;
  return (
    <Sheet title="Finished games">
      {error && <ErrorText>{error}</ErrorText>}
      {games && (games.length === 0 ? (
        <p className="font-body text-[16px] italic text-ink/75">None yet. When a game you play in ends, the result is kept here.</p>
      ) : (
        <>
          <p className="font-body text-[16px]"><b>{games.length}</b> finished, <b>{won}</b> won.{!TIER_GIVES[tier].curves && ' With Bronze or better you also see each game day by day.'}</p>
          <ul className="divide-y divide-ink/15 border-t border-ink/15">{(all ? games : games.slice(0, FIRST)).map((g) => <GameRow key={g.code} game={g} tier={tier} />)}</ul>
          {!all && games.length > FIRST && <button type="button" onClick={() => setAll(true)} className={secondaryButton}>Show all {games.length}</button>}
        </>
      ))}
    </Sheet>
  );
}
