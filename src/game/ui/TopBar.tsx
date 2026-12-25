import { shortDate } from '../text';
import { Crown, Pause, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import { GEARS, type Gear } from '../../app/loop';
import { Sprite } from '../art/sprites';
import type { GoodStatus, Tone } from '../goods';
import { shortAmount, shortChange } from '../mobile/rules';
import { rate, rateUnit, rateWord } from '../realTime';
import { STOCK_NAME } from '../words';
import { TONE_BAR } from './Goods';

const SHOW_HOME = 'Show my nation on the map';
const CLOCK_LABEL = 'Match clock';
const SPEED_LABEL = 'How long a day takes';
const START_TIME = 'Start the clock (space)';
const PAUSE = 'Pause (space)';
const STORES = 'Your stores: open the country file';
const goodHelp = (g: GoodStatus): string => `${STOCK_NAME[g.good][0].toUpperCase()}${STOCK_NAME[g.good].slice(1)}: ${g.stock.toLocaleString('en-GB')}, ${signed(rate(g.net))} ${rateWord()}. ${g.note}.`;
const signed = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n).toLocaleString('en-GB');
const moneyHelp = (perDay: number): string => `Money in the treasury, after the armies are paid. ${signed(rate(perDay))} ${rateWord()}.`;

export type GameSpeed = 0 | Gear;

export interface TopBarProps {
  date: string;
  /** single player: the real time left of the game day */
  countdown?: ReactNode;
  /** 0–1: how far the current day has run, for a thin progress line */
  dayProgress: number;
  nationName: string | null;
  gold: number;
  goldPerDay: number;
  /** the five goods and how the player stands with each */
  goods?: GoodStatus[];
  /** a click on the stores */
  onStores?(): void;
  /** single player: the speed buttons */
  speed?: GameSpeed;
  onSpeed?(s: GameSpeed): void;
  /** a match: the clock, shown instead of pause and speeds */
  clock?: ReactNode;
  onFocusHome(): void;
  right?: ReactNode;
}

/** "88.7k": where the bar has no room for all of it; the title has the whole number */
const thousands = (n: number): string => (n < 100_000 ? `${(Math.floor(n / 100) / 10).toFixed(1)}k` : shortAmount(n));

/** a day's change on the dark bar: small, under the amount */
function Change({ value, unit }: { value: number; unit?: boolean }) {
  return <span className={`block text-[12px] font-semibold leading-none ${value > 0 ? 'text-[#b9d27a]' : value < 0 ? 'text-[#ff9c8a]' : 'text-amber-50/45'}`}>{shortChange(rate(value))}<span className={`opacity-75 ${unit ? '' : 'hidden min-[1800px]:inline'}`}>{rateUnit()}</span></span>;
}

/** One store: its picture, the amount, a day's change under it, and a line in the colour of how it stands. */
function Store(props: { icon: ReactNode; value: number; delta: number; tone?: Tone; title: string }) {
  return (
    <span className="relative flex items-center gap-1 px-1 pb-1 min-[1600px]:px-1.5" title={props.title} aria-label={props.title}>
      {props.icon}
      <span className="min-w-[1.9rem] text-left font-body">
        <span className="block text-[17px] font-bold leading-[1.1] text-amber-50">{props.value < 10_000 ? props.value.toLocaleString('en-GB') : <><span className="min-[1800px]:hidden">{thousands(props.value)}</span><span className="hidden min-[1800px]:inline">{props.value < 1_000_000 ? props.value.toLocaleString('en-GB') : shortAmount(props.value)}</span></>}</span>
        <Change value={props.delta} unit={!props.tone} />
      </span>
      {props.tone && <span className={`absolute inset-x-1 bottom-0 h-[3px] rounded-full ${TONE_BAR[props.tone]}`} />}
    </span>
  );
}

export function TopBar(p: TopBarProps) {
  return (
    <header className="wood-bar relative z-30 flex min-h-[56px] flex-wrap items-center gap-x-2 min-[1460px]:gap-x-3 gap-y-1 border-b border-amber-500/40 px-3 py-1.5 text-amber-50 shadow-[0_4px_16px_rgba(0,0,0,0.5)] sm:px-4">
      <div className="pointer-events-none absolute inset-x-0 bottom-[3px] h-px bg-amber-500/25" />
      <button
        type="button"
        onClick={p.onFocusHome}
        className="flex h-11 items-center gap-2 rounded-sm pr-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
        title={SHOW_HOME}
      >
        <Crown className="h-6 w-6 text-amber-400" aria-hidden />
        <span className="text-left leading-tight">
          <span className={`font-display text-[17px] font-bold tracking-[0.12em] text-amber-100 ${p.nationName ? 'hidden min-[1600px]:block' : 'block'}`}>FRONTLINJE</span>
          {p.nationName && <span className="max-w-[7rem] truncate max-[1299px]:hidden min-[1300px]:block font-body text-[15px] italic text-amber-100/85 min-[1600px]:max-w-[14rem] min-[1600px]:text-[13px] min-[1600px]:text-amber-100/70" title={p.nationName}>{p.nationName}</span>}
        </span>
      </button>

      <button
        type="button"
        onClick={p.onStores ?? p.onFocusHome}
        aria-label={STORES}
        className="flex min-h-11 items-center rounded-sm border border-amber-500/30 bg-black/20 px-1 py-0.5 hover:bg-black/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        <Store icon={<Sprite name="money" size={26} />} value={p.gold} delta={p.goldPerDay} title={moneyHelp(p.goldPerDay)} />
        {p.goods?.map((g) => <Store key={g.good} icon={<Sprite name={g.good} size={26} />} value={g.stock} delta={g.net} tone={g.tone} title={goodHelp(g)} />)}
      </button>

      <div className="ml-auto flex items-center gap-2 min-[1460px]:gap-3">
        <div className="text-right leading-tight">
          <div className="font-display text-[15px] font-semibold tracking-wide text-amber-100" data-date><span className="min-[1460px]:hidden">{shortDate(p.date)}</span><span className="hidden min-[1460px]:inline">{p.date}</span>{p.countdown && <span className="font-body"> · {p.countdown}</span>}</div>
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
              data-guide="play"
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
            {GEARS.map(({ gear: s, label, help }) => (
              <button
                key={s}
                type="button"
                aria-pressed={p.speed === s}
                title={help}
                onClick={(e) => {
                  e.currentTarget.blur();
                  p.onSpeed?.(s);
                }}
                className={`h-11 min-w-11 whitespace-nowrap border-l border-amber-500/30 px-1.5 font-body text-[14px] font-semibold ${p.speed === s ? 'bg-amber-500 font-bold text-wood-dark' : 'text-amber-100 hover:bg-white/10'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {p.right && <div className="named -ml-1 flex items-center max-[1459px]:-ml-2 max-[1459px]:[&>*]:w-10 min-[1600px]:gap-1">{p.right}</div>}
      </div>
    </header>
  );
}
