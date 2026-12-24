import { InfoDot } from './ui/InfoDot';
import { useState } from 'react';
import { ArrowLeft, Play, RotateCcw } from 'lucide-react';
import { COMPUTER_WINS_FROM_DAY } from '../sim/balance';
import { layoutOf, type MapId } from '../world/scenarios';
import { NationPicker } from './lobby/LobbyParts';
import { MapPicker } from './lobby/MapPicker';
import { useIsPhone } from './mobile/useIsPhone';
import {
  HOW_TO_WIN, NEW_GAME, playAs, savedGameText, START_LEAD, TO_START,
} from './screenText';

const NOBODY: ReadonlySet<number> = new Set();

export interface StartScreenProps {
  map: MapId;
  onMap(map: MapId): void;
  choice: number;
  onChoose(nation: number): void;
  /** the computer is to fight back */
  challenge: boolean;
  onChallenge(on: boolean): void;
  onStart(): void;
  /** a saved game to continue, if any */
  saved: { nation: string; date: string; /** played, so that something would be lost */ begun: boolean } | null;
  onContinue(): void;
  /** shown above the choice, e.g. why a save could not be read */
  message?: string | null;
}

/** Pick a country to lead. The map behind follows the choice, and clicking a country on it picks it too. */
export function StartScreen({ map, onMap, choice, onChoose, challenge, onChallenge, onStart, saved, onContinue, message }: StartScreenProps) {
  const { names } = layoutOf(map), phone = useIsPhone(), [asking, setAsking] = useState(false);
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center p-3 sm:p-6">
      <section aria-label={NEW_GAME} className="wood-frame pointer-events-auto flex max-h-full w-[min(94vw,440px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="paper flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <header className="shrink-0">
            <h1 className="font-display text-[34px] font-bold leading-none tracking-wide">Frontlinje</h1>
            <p className="mt-1 font-body text-[16px] italic text-ink/75">{START_LEAD}</p>
          </header>
          {message && <p className="shrink-0 rounded-sm bg-bad/15 px-3 py-2 font-body text-[14px]">{message}</p>}
          {saved && (
            <button type="button" onClick={onContinue} className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-sm seal-green px-3 py-2 font-display text-[14px] font-semibold tracking-wide text-amber-50">
              <RotateCcw className="h-4 w-4" aria-hidden /> {savedGameText(saved.nation, saved.date)}
            </button>
          )}
          <MapPicker solo strip={phone} small={!phone} value={map} onChange={onMap} />
          <fieldset className="shrink-0">
            <legend className="mb-1 font-display text-[13px] font-semibold tracking-wide text-ink/80">The computer<InfoDot about="computer" /></legend>
            <div className="grid grid-cols-2 gap-2">
              {([[false, 'Calm', 'Never attacks you, and cannot win'], [true, 'Challenge', `Arms itself, may attack you, and can win from day ${COMPUTER_WINS_FROM_DAY}`]] as const).map(([on, name, note]) => (
                <button key={name} type="button" aria-pressed={challenge === on} onClick={() => onChallenge(on)} className={`min-h-12 rounded-sm border-2 px-2.5 py-1.5 text-left font-body leading-tight ${challenge === on ? 'border-[#c98f2b] bg-wood text-amber-50' : 'border-ink/25 bg-parchment-light/60 hover:border-ink/50'}`}>
                  <span className="block text-[15px] font-semibold">{name}</span><span className="block text-[13px] opacity-85">{note}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <NationPicker folded map={map} choice={choice} onChoose={onChoose} taken={NOBODY} />
          <p className="shrink-0 font-body text-[13px] italic text-ink/65">
            {HOW_TO_WIN}
          </p>
          </div>
          {/* always in sight, however long the list above is */}
          {asking && saved ? (
            <footer role="alertdialog" aria-label="Replace the saved game?" className="shrink-0 border-t border-ink/20 p-3 font-body">
              <p className="text-[16px] leading-snug">Your game as <b>{saved.nation}</b> ({saved.date}) will be lost if you start a new one.</p>
              <div className="mt-2 flex gap-2">
                <button type="button" autoFocus onClick={() => setAsking(false)} className="min-h-11 flex-1 rounded-sm border border-ink/40 font-display text-[15px] font-semibold hover:bg-ink/10">Keep it</button>
                <button type="button" onClick={onStart} className="seal min-h-11 flex-1 rounded-sm font-display text-[15px] font-semibold text-amber-50">Start a new one</button>
              </div>
            </footer>
          ) : (
          <footer className="flex shrink-0 gap-2 border-t border-ink/20 p-3">
          <button type="button" onClick={() => (saved?.begun ? setAsking(true) : onStart())} className="order-2 flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-sm seal px-3 py-2 text-center font-display text-[16px] font-semibold tracking-wide text-amber-50">
            <Play className="h-5 w-5" aria-hidden /> {playAs(names[choice])}
          </button>
          <a href="/" aria-label={TO_START} title={TO_START} className="flex min-h-12 w-12 shrink-0 items-center justify-center rounded-sm border border-ink/40 hover:bg-ink/10">
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </a>
          </footer>
          )}
        </div>
      </section>
    </div>
  );
}
