import { Feather, Menu, Pause, Play, Scale } from 'lucide-react';
import type { ReactNode } from 'react';
import { RESOURCES, type Resource, type Stock } from '../../sim/types';
import { Sprite } from '../art/sprites';
import type { GoodStatus } from '../goods';
import { TONE_BAR } from '../ui/Goods';
import { GEARS } from '../../app/loop';
import type { GameSpeed } from '../ui/TopBar';

const gearOf = (s: GameSpeed | undefined) => GEARS.find((g) => g.gear === s) ?? GEARS[0];
import { shortDate } from '../text';
import { rate, rateUnit, rateWord } from '../realTime';
import { STOCK_NAME } from '../words';
import { shortAmount, shortChange } from './rules';
import { SHEET, speedLabel } from './text';

/** Height of the phone top bar in CSS px when it is one row (from 600 px wide: a phone on its side). */
export const TOP_BAR_H = 48;
/** Under 600 px wide the stores take a row of their own above the controls. */
export const TOP_BAR_H_NARROW = 80;
export const TOP_BAR_WIDE_FROM = 600;
/** px the six stores need in one row (measured: sprites 24 px, amounts up to 4 characters) */
export const STORES_ROW_W = 340;
/**
 * Room the match clock gets in a one-row bar (from 600 px wide): what is left of the viewport after the stores (which keep their
 * own width), the date, the menu button, the gaps and the padding. Stores never shrink, so the clock takes the whole remainder.
 */
export const clockRoom = (viewportW: number): number => viewportW - 16 - STORES_ROW_W - 80 - 44 - 8 * 3;
export const topBarHeight = (viewportW: number): number => (viewportW < TOP_BAR_WIDE_FROM ? TOP_BAR_H_NARROW : TOP_BAR_H);

export interface MobileTopBarProps {
  date: string;
  /** single player: the real time left of the game day */
  countdown?: ReactNode;
  /** 0-1: how far the current day has run */
  dayProgress: number;
  gold: number;
  /** single player: pause and speed */
  speed?: GameSpeed;
  onSpeed?(s: GameSpeed): void;
  /** a match: the clock, shown instead of pause and speed */
  clock?: ReactNode;
  onMenu(): void;
  /** the 'My country' button: fly home */
  onFocusHome(): void;
  /** the stores shown as money and the five goods; the shell fills these in from the view */
  stock?: Stock;
  /** goods shown red: under a day's upkeep */
  low?: ReadonlySet<Resource>;
  /** how the player stands with each good: a line in its colour under the amount */
  goods?: GoodStatus[];
  /** money left of a day's income after the armies are paid */
  goldPerDay?: number;
  /** a tap on the stores opens the economy tab */
  onEconomy?(): void;
}

const ICON_PX = 24;
const changeColour = (n: number): string => (n > 0 ? 'text-[#b9d27a]' : n < 0 ? 'text-[#ff9c8a]' : 'text-amber-50/60');


function Value({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1" aria-label={`${label} ${value}`} title={label}>
      <span className="text-amber-300/90">{icon}</span>
      <span className="font-body text-[15px] font-semibold text-amber-50">{value}</span>
    </span>
  );
}

/** Money and the five goods, each its sprite, a short amount and a day's change under it; the amount red when low. One button: it opens the economy tab. */
function Stores({ stock, perDay, low, goods, onTap }: { stock: Stock; perDay?: number; low?: ReadonlySet<Resource>; goods?: GoodStatus[]; onTap?(): void }) {
  const items: { key: Resource | 'money'; red: boolean }[] = [
    { key: 'money', red: false },
    ...RESOURCES.map((key) => ({ key, red: low?.has(key) ?? false })),
  ];
  const tone = (key: Resource | 'money') => goods?.find((g) => g.good === key)?.tone;
  const change = (key: Resource | 'money') => (key === 'money' ? perDay : goods?.find((g) => g.good === key)?.net);
  const spoken = (key: Resource | 'money') => (change(key) === undefined ? '' : `, ${shortChange(rate(change(key)!))} ${rateWord()}`);
  return (
    <button
      type="button"
      onClick={onTap}
      aria-label={SHEET.economy}
      className="flex h-9 w-full min-w-0 items-center justify-between gap-0.5 rounded-sm min-[600px]:h-full min-[600px]:w-auto min-[600px]:flex-none min-[600px]:self-stretch min-[600px]:gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
    >
      {items.map(({ key, red }) => (
        <span key={key} className="relative flex shrink-0 items-center gap-px pb-1" aria-label={`${key === 'money' ? SHEET.money : STOCK_NAME[key]} ${stock[key]}${spoken(key)}${red ? ', low' : ''}`} title={key === 'money' ? SHEET.money : STOCK_NAME[key]}>
          <Sprite name={key} size={ICON_PX} />
          <span className="text-left font-body font-semibold leading-none">
            <span className={`block text-[13px] leading-none min-[350px]:text-[15px] ${red ? 'text-red-400' : 'text-amber-50'}`}>{shortAmount(stock[key])}</span>
            {change(key) !== undefined && <span className={`mt-px block text-[11px] leading-none min-[350px]:text-[12px] ${changeColour(change(key)!)}`}>{shortChange(rate(change(key)!))}{key === 'money' && <span className="hidden text-[11px] opacity-75 min-[350px]:inline">{rateUnit()}</span>}</span>}
          </span>
          {tone(key) && <span className={`absolute inset-x-0.5 bottom-0 h-[3px] rounded-full ${TONE_BAR[tone(key)!]}`} />}
        </span>
      ))}
    </button>
  );
}

/** Stores, date, time controls and the menu: one row of 48 px on a wide phone, two rows (36 + 44 px) on a narrow one. */
export function MobileTopBar(p: MobileTopBarProps & { height: number }) {
  const btn = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-sm';
  return (
    <header
      className="wood-bar fixed inset-x-0 top-0 z-40 flex flex-col border-b border-amber-500/40 text-amber-50 shadow-[0_4px_16px_rgba(0,0,0,0.5)] min-[600px]:flex-row min-[600px]:items-center min-[600px]:gap-2"
      style={{ height: p.height, paddingLeft: 'max(0.5rem, env(safe-area-inset-left))', paddingRight: 'max(0.5rem, env(safe-area-inset-right))' }}
    >
      {p.stock ? (
        <Stores stock={p.stock} perDay={p.goldPerDay} low={p.low} goods={p.goods} onTap={p.onEconomy} />
      ) : (
        <Value icon={<Sprite name="money" size={ICON_PX} />} value={p.gold.toLocaleString('en-GB')} label={SHEET.money} />
      )}
      <div className="flex h-11 min-w-0 shrink-0 items-center gap-2 min-[600px]:contents">
        <div className="shrink-0 text-left leading-tight min-[600px]:text-right">
          <div className="truncate font-body text-[15px] font-semibold text-amber-100" data-date aria-label={p.date}>{shortDate(p.date)}{p.countdown && <> · {p.countdown}</>}</div>
          <div className="mt-0.5 h-0.5 w-16 overflow-hidden rounded bg-amber-100/15 min-[600px]:ml-auto">
            <div className="h-full bg-amber-400/80" style={{ width: `${Math.round(p.dayProgress * 100)}%` }} />
          </div>
        </div>
        {p.clock !== undefined ? (
          <div className="line-clamp-2 min-w-0 flex-1 font-body text-[15px] leading-[1.1] text-amber-100" role="timer" aria-label={SHEET.matchClock}>
            {p.clock}
          </div>
        ) : (
          <>
            <span className="flex-1 min-[600px]:hidden" />
            <div className="flex shrink-0 overflow-hidden rounded-sm border border-amber-500/40" role="group" aria-label={SHEET.gameSpeed}>
              <button
                type="button"
                data-guide="play"
                onClick={() => p.onSpeed?.(p.speed === 0 ? 1 : 0)}
                className={`${btn} rounded-none ${p.speed === 0 ? 'bg-amber-500 text-wood-dark' : ''}`}
                aria-label={p.speed === 0 ? SHEET.startTime : SHEET.pause}
              >
                {p.speed === 0 ? <Play className="h-5 w-5" aria-hidden /> : <Pause className="h-5 w-5" aria-hidden />}
              </button>
              <button
                type="button"
                onClick={() => p.onSpeed?.(p.speed === 0 || p.speed === undefined ? 1 : (((p.speed % GEARS.length) + 1) as GameSpeed))}
                className="flex h-11 w-[58px] shrink-0 items-center justify-center whitespace-nowrap border-l border-amber-500/30 font-body text-[15px] font-semibold"
                aria-label={speedLabel(gearOf(p.speed).label)}
                title={gearOf(p.speed).help}
              >
                {gearOf(p.speed).label}
              </button>
            </div>
          </>
        )}
        <button type="button" onClick={p.onMenu} aria-label={SHEET.menu} className={`${btn} text-amber-100/90`}>
          <Menu className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </header>
  );
}
