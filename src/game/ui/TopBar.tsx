import { Coins, Crown, Feather, Pause, Play, Scale } from 'lucide-react';
import type { ReactNode } from 'react';
import { Delta } from './parts';

const SHOW_HOME = 'Show my nation on the map';
const MONEY = 'Money';
const STABILITY = 'Stability';
const INFLUENCE = 'Influence';
const PER_DAY = '/day';
const STABILITY_HELP = 'Stability 0–100: how firmly the state stands.';
const INFLUENCE_HELP = 'Influence is spent on diplomacy and reforms.';
const CLOCK_LABEL = 'Match clock';
const SPEED_LABEL = 'Game speed';
const START_TIME = 'Start the clock (space)';
const PAUSE = 'Pause (space)';
const moneyHelp = (perDay: number): string => `Money in the treasury. ${perDay >= 0 ? '+' : ''}${perDay} per day.`;

export type GameSpeed = 0 | 1 | 2 | 3;

export interface TopBarProps {
  date: string;
  /** 0–1: how far the current day has run, for a thin progress line */
  dayProgress: number;
  nationName: string | null;
  gold: number;
  goldPerDay: number;
  stability: number;
  stabilityTrend: number;
  influence: number;
  influencePerDay: number;
  /** single player: the speed buttons */
  speed?: GameSpeed;
  onSpeed?(s: GameSpeed): void;
  /** a match: the clock, shown instead of pause and speeds */
  clock?: ReactNode;
  onFocusHome(): void;
  right?: ReactNode;
}

function Resource(props: { icon: ReactNode; label: string; value: string; delta: ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 px-2 sm:px-3" title={props.title}>
      <span className="text-amber-300/90">{props.icon}</span>
      <span className="hidden text-[13px] uppercase tracking-wider text-amber-100/60 lg:inline">{props.label}</span>
      <span className="font-body text-lg font-semibold text-amber-50">{props.value}</span>
      <span className="hidden text-[13px] sm:inline">{props.delta}</span>
    </div>
  );
}

export function TopBar(p: TopBarProps) {
  const speeds: { s: GameSpeed; label: string }[] = [
    { s: 1, label: '1×' },
    { s: 2, label: '2×' },
    { s: 3, label: '3×' },
  ];
  return (
    <header className="wood-bar relative z-30 flex min-h-[56px] flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-500/40 px-3 py-1.5 text-amber-50 shadow-[0_4px_16px_rgba(0,0,0,0.5)] sm:px-4">
      <div className="pointer-events-none absolute inset-x-0 bottom-[3px] h-px bg-amber-500/25" />
      <button
        type="button"
        onClick={p.onFocusHome}
        className="flex h-11 items-center gap-2 rounded-sm pr-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
        title={SHOW_HOME}
      >
        <Crown className="h-6 w-6 text-amber-400" aria-hidden />
        <span className="text-left leading-tight">
          <span className="block font-display text-[17px] font-bold tracking-[0.12em] text-amber-100">FRONTLINJE</span>
          {p.nationName && <span className="block max-w-[14rem] truncate font-body text-[13px] italic text-amber-100/70" title={p.nationName}>{p.nationName}</span>}
        </span>
      </button>

      <div className="flex items-center rounded-sm border border-amber-500/30 bg-black/20">
        <Resource icon={<Coins className="h-5 w-5" aria-hidden />} label={MONEY} value={p.gold.toLocaleString('en-GB')} delta={<Delta value={p.goldPerDay} suffix={PER_DAY} />} title={moneyHelp(p.goldPerDay)} />
        <span className="h-6 w-px bg-amber-500/25" />
        <Resource icon={<Scale className="h-5 w-5" aria-hidden />} label={STABILITY} value={String(p.stability)} delta={<Delta value={p.stabilityTrend} />} title={STABILITY_HELP} />
        <span className="h-6 w-px bg-amber-500/25" />
        <Resource icon={<Feather className="h-5 w-5" aria-hidden />} label={INFLUENCE} value={String(p.influence)} delta={<Delta value={p.influencePerDay} suffix={PER_DAY} />} title={INFLUENCE_HELP} />
      </div>

      <div className="ml-auto flex items-center gap-3">
        <div className="text-right leading-tight">
          <div className="font-display text-[15px] font-semibold tracking-wide text-amber-100">{p.date}</div>
          <div className="mt-1 h-0.5 w-28 overflow-hidden rounded bg-amber-100/15">
            <div className="h-full bg-amber-400/80" style={{ width: `${Math.round(p.dayProgress * 100)}%` }} />
          </div>
        </div>
        {p.clock !== undefined ? (
          <div className="max-w-[46ch] rounded-sm border border-amber-500/30 bg-black/20 px-3 py-1.5 font-body text-[14px] leading-tight text-amber-100" role="timer" aria-label={CLOCK_LABEL}>
            {p.clock}
          </div>
        ) : (
          <div className="flex overflow-hidden rounded-sm border border-amber-500/40" role="group" aria-label={SPEED_LABEL}>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                p.onSpeed?.(p.speed === 0 ? 1 : 0);
              }}
              className={`flex h-11 w-11 items-center justify-center ${p.speed === 0 ? 'bg-amber-500 text-wood-dark' : 'hover:bg-white/10'}`}
              aria-label={p.speed === 0 ? START_TIME : PAUSE}
              title={p.speed === 0 ? START_TIME : PAUSE}
            >
              {p.speed === 0 ? <Play className="h-5 w-5" aria-hidden /> : <Pause className="h-5 w-5" aria-hidden />}
            </button>
            {speeds.map(({ s, label }) => (
              <button
                key={s}
                type="button"
                aria-pressed={p.speed === s}
                onClick={(e) => {
                  e.currentTarget.blur();
                  p.onSpeed?.(s);
                }}
                className={`h-11 w-11 border-l border-amber-500/30 font-display text-[15px] ${p.speed === s ? 'bg-amber-500 font-bold text-wood-dark' : 'text-amber-100 hover:bg-white/10'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {p.right}
      </div>
    </header>
  );
}
