import { Coins, Feather, Menu, Pause, Play, Scale } from 'lucide-react';
import type { ReactNode } from 'react';
import type { GameSpeed } from '../ui/TopBar';

/** Height of the phone top bar in CSS px. */
export const TOP_BAR_H = 48;

export interface MobileTopBarProps {
  date: string;
  /** 0-1: how far the current day has run */
  dayProgress: number;
  gold: number;
  stability: number;
  influence: number;
  /** single player: pause and speed */
  speed?: GameSpeed;
  onSpeed?(s: GameSpeed): void;
  /** a match: the clock, shown instead of pause and speed */
  clock?: ReactNode;
  onMenu(): void;
  /** the 'Mitt land' button: fly home */
  onFocusHome(): void;
}

/** '12 januari 1910' -> '12 jan 1910': the month cut to three letters so the row fits a narrow phone. */
const shortDate = (date: string) => date.replace(/^(\d+) (\p{L}{3})\p{L}* /u, '$1 $2 ');

function Value({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1" aria-label={`${label} ${value}`} title={label}>
      <span className="text-amber-300/90">{icon}</span>
      <span className="font-body text-[15px] font-semibold text-amber-50">{value}</span>
    </span>
  );
}

/** One row of at most 48 px: treasury, stability, influence, date, time controls and the menu. No deltas. */
export function MobileTopBar(p: MobileTopBarProps) {
  const btn = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-sm';
  return (
    <header
      className="wood-bar fixed inset-x-0 top-0 z-40 flex items-center gap-2 border-b border-amber-500/40 pl-2 text-amber-50 shadow-[0_4px_16px_rgba(0,0,0,0.5)]"
      style={{ height: TOP_BAR_H, paddingLeft: 'max(0.5rem, env(safe-area-inset-left))', paddingRight: 'env(safe-area-inset-right)' }}
    >
      <Value icon={<Coins className="h-4 w-4" aria-hidden />} value={p.gold.toLocaleString('sv-SE')} label="Guld" />
      <Value icon={<Scale className="h-4 w-4" aria-hidden />} value={String(p.stability)} label="Stabilitet" />
      <Value icon={<Feather className="h-4 w-4" aria-hidden />} value={String(p.influence)} label="Inflytande" />
      <div className={`${p.clock !== undefined ? 'shrink-0' : 'min-w-0 flex-1'} text-right leading-tight`}>
        <div className="truncate font-body text-[15px] font-semibold text-amber-100" aria-label={p.date}>{shortDate(p.date)}</div>
        <div className="ml-auto mt-0.5 h-0.5 w-16 overflow-hidden rounded bg-amber-100/15">
          <div className="h-full bg-amber-400/80" style={{ width: `${Math.round(p.dayProgress * 100)}%` }} />
        </div>
      </div>
      {p.clock !== undefined ? (
        <div className="min-w-0 flex-1 truncate font-body text-[15px] leading-tight text-amber-100" role="timer" aria-label="Matchens klocka">
          {p.clock}
        </div>
      ) : (
        <div className="flex shrink-0 overflow-hidden rounded-sm border border-amber-500/40" role="group" aria-label="Spelhastighet">
          <button
            type="button"
            onClick={() => p.onSpeed?.(p.speed === 0 ? 1 : 0)}
            className={`${btn} rounded-none ${p.speed === 0 ? 'bg-amber-500 text-wood-dark' : ''}`}
            aria-label={p.speed === 0 ? 'Starta tiden' : 'Pausa'}
          >
            {p.speed === 0 ? <Play className="h-5 w-5" aria-hidden /> : <Pause className="h-5 w-5" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={() => p.onSpeed?.(p.speed === 0 || p.speed === undefined ? 1 : (((p.speed % 3) + 1) as GameSpeed))}
            className={`${btn} rounded-none border-l border-amber-500/30 font-display text-[15px] font-semibold`}
            aria-label={`Hastighet ${p.speed || 1}×, tryck för att byta`}
          >
            {p.speed || 1}×
          </button>
        </div>
      )}
      <button type="button" onClick={p.onMenu} aria-label="Meny" className={`${btn} text-amber-100/90`}>
        <Menu className="h-5 w-5" aria-hidden />
      </button>
    </header>
  );
}
