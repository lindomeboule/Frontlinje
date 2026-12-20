import { Play, RotateCcw, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  COUNTRIES_LABEL, HOW_TO_WIN, NEW_GAME, NO_SUCH_COUNTRY, PLAY_WITH_FRIENDS, playAs, provincesShort, REPLACES_SAVE, SEARCH_COUNTRIES, SEARCH_LABEL, savedGameText, START_LEAD,
} from './screenText';

export interface StartScreenProps {
  /** every country, by id */
  names: string[];
  provinces: number[];
  choice: number;
  onChoose(nation: number): void;
  onStart(): void;
  /** a saved game to continue, if any */
  saved: { nation: string; date: string } | null;
  onContinue(): void;
  /** shown above the choice, e.g. why a save could not be read */
  message?: string | null;
  /** opens the lobby for a match with friends on the server */
  onFriends?(): void;
}

/** Pick a country to lead. The map behind follows the choice, and clicking a country on it picks it too. */
export function StartScreen({ names, provinces, choice, onChoose, onStart, saved, onContinue, message, onFriends }: StartScreenProps) {
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => names.map((name, id) => ({ name, id })).sort((a, b) => a.name.localeCompare(b.name, 'en')), [names]);
  const shown = sorted.filter((n) => n.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center p-3 sm:p-6">
      <section aria-label={NEW_GAME} className="wood-frame pointer-events-auto flex max-h-full w-[min(94vw,420px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="parchment flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-[2px] border border-amber-600/40 p-4 text-ink">
          <header className="shrink-0">
            <h1 className="font-display text-[34px] font-bold leading-none tracking-wide">Frontlinje</h1>
            <p className="mt-1 font-body text-[16px] italic text-ink/75">{START_LEAD}</p>
          </header>
          {message && <p className="shrink-0 rounded-sm bg-[#7a231d]/15 px-3 py-2 font-body text-[14px]">{message}</p>}
          {saved && (
            <button type="button" onClick={onContinue} className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-sm bg-[#55602f] px-3 py-2 font-display text-[14px] font-semibold tracking-wide text-amber-50 hover:bg-[#66733a]">
              <RotateCcw className="h-4 w-4" aria-hidden /> {savedGameText(saved.nation, saved.date)}
            </button>
          )}
          <label className="flex shrink-0 items-center gap-2 rounded-sm border border-ink/30 bg-parchment-light px-2">
            <Search className="h-4 w-4 text-ink/60" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={SEARCH_COUNTRIES}
              aria-label={SEARCH_LABEL}
              className="h-11 min-w-0 flex-1 bg-transparent font-body text-[16px] outline-none"
            />
          </label>
          <ul role="listbox" aria-label={COUNTRIES_LABEL} className="min-h-[132px] flex-1 overflow-y-auto rounded-sm border border-ink/15 bg-parchment-light/50" style={{ maxHeight: '40vh' }}>
            {shown.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={n.id === choice}
                  onClick={() => onChoose(n.id)}
                  className={`flex h-11 w-full shrink-0 items-center justify-between px-3 text-left font-body text-[15px] ${n.id === choice ? 'bg-[#7a231d] text-amber-50' : 'hover:bg-ink/10'}`}
                >
                  <span>{n.name}</span>
                  <span className={`text-[13px] ${n.id === choice ? 'text-amber-50/80' : 'text-ink/55'}`}>{provincesShort(provinces[n.id])}</span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="px-3 py-2 font-body italic text-ink/60">{NO_SUCH_COUNTRY}</li>}
          </ul>
          <button type="button" onClick={onStart} className="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-sm bg-[#7a231d] px-3 py-2 text-center font-display text-[16px] font-semibold tracking-wide text-amber-50 hover:bg-[#8e2a22]">
            <Play className="h-5 w-5" aria-hidden /> {playAs(names[choice])}
          </button>
          {onFriends && (
            <button type="button" onClick={onFriends} className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-sm border border-ink/40 px-3 py-2 font-display text-[14px] font-semibold tracking-wide hover:bg-ink/10">
              <Users className="h-4 w-4" aria-hidden /> {PLAY_WITH_FRIENDS}
            </button>
          )}
          <p className="shrink-0 font-body text-[13px] italic text-ink/65">
            {saved ? REPLACES_SAVE : ''}{HOW_TO_WIN}
          </p>
        </div>
      </section>
    </div>
  );
}
