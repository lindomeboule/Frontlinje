// The world market in the country file: every good with its price today, and a button to buy or sell the amount chosen.
import { useState } from 'react';
import { AUTO_FOOD_BELOW_DAYS, MARKET_LOT, MARKET_NORMAL, quote, type Prices, type Resource, type Stock } from '../../sim';
import { Sprite } from '../art/sprites';
import type { GoodStatus } from '../goods';
import { STOCK_NAME } from '../words';
import { TONE_BAR } from './Goods';

export type OnMarket = (good: Resource, amount: number) => void;

const AMOUNTS = [100, 500, 1000];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const HELP = 'Prices climb when nations buy and fall when they sell, and return to normal with time. Goods and money change hands at once.';

/** "+12%" against the normal price, or "normal" */
export function levelText(level: number): string {
  const off = Math.round(((level - MARKET_NORMAL) * 100) / MARKET_NORMAL);
  return off === 0 ? 'normal price' : `${off > 0 ? '+' : '−'}${Math.abs(off)}% on normal`;
}

/** The price of the last days as a small line, today's last; the dashed line is the normal price. Nothing until there are two days to draw. */
export function PriceLine({ days, now }: { days: number[]; now: number }) {
  const all = [...days, now];
  if (all.length < 3) return null;
  const w = 58, h = 22, low = Math.min(...all, MARKET_NORMAL * 0.9), high = Math.max(...all, MARKET_NORMAL * 1.1);
  const y = (v: number) => Math.round((h - 2 - ((v - low) / (high - low)) * (h - 4)) * 10) / 10;
  const x = (i: number) => Math.round((2 + (i / (all.length - 1)) * (w - 4)) * 10) / 10;
  return (
    <svg width={w} height={h} role="img" aria-label={`Price over ${days.length} days`} className="shrink-0">
      <path d={`M0 ${y(MARKET_NORMAL)}H${w}`} stroke="rgb(var(--ink))" strokeOpacity={0.3} strokeDasharray="2 3" />
      <path d={all.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('')} fill="none" stroke="rgb(var(--ink))" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(all.length - 1)} cy={y(now)} r={2.4} fill={now > MARKET_NORMAL * 1.1 ? 'rgb(var(--bad))' : now < MARKET_NORMAL * 0.9 ? 'rgb(var(--good))' : 'rgb(var(--ink))'} />
    </svg>
  );
}

export function Market({ goods, stock, prices, step, days, autoFood, onMarket, onAutoFood }: {
  goods: GoodStatus[];
  stock: Stock;
  prices: Prices;
  step: number;
  days: Record<Resource, number[]> | null;
  autoFood: boolean;
  onMarket: OnMarket;
  onAutoFood?(on: boolean): void;
}) {
  const [amount, setAmount] = useState(500);
  const button = 'flex min-h-9 w-[86px] shrink-0 flex-col items-center justify-center rounded-sm px-2 text-[13px] font-semibold leading-tight text-amber-50 disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div className="space-y-2 font-body">
      <div className="flex items-center gap-2" role="group" aria-label="Amount">
        <span className="text-[15px] font-semibold">Amount</span>
        <div className="flex overflow-hidden rounded-sm border border-ink/35">
          {AMOUNTS.map((n) => (
            <button key={n} type="button" aria-pressed={amount === n} onClick={() => setAmount(n)} className={`h-9 min-w-12 px-3 text-[15px] font-semibold ${amount === n ? 'chosen' : 'hover:bg-ink/10'}`}>
              {n}
            </button>
          ))}
        </div>
        <span className="ml-auto flex items-center gap-1 text-[17px] font-bold" title="Money in the treasury">
          <Sprite name="money" size={28} /> {stock.money.toLocaleString('en-GB')}
        </span>
      </div>
      <ul className="divide-y divide-ink/10 rounded-sm border border-ink/20 bg-parchment-light/60">
        {goods.map((g) => {
          const buy = quote(g.good, amount, prices[g.good], step).money, sell = quote(g.good, -amount, prices[g.good], step).money;
          const poor = buy > stock.money, few = amount > g.stock;
          return (
            <li key={g.good} className="flex items-center gap-2 px-2 py-1.5">
              <span className="relative pb-1">
                <Sprite name={g.good} size={34} />
                <span className={`absolute inset-x-0.5 bottom-0 h-[3px] rounded-full ${TONE_BAR[g.tone]}`} />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-[15px]">
                  <span className="font-semibold">{cap(STOCK_NAME[g.good])}</span> <span className="font-bold">{g.stock.toLocaleString('en-GB')}</span>
                </div>
                {days && <PriceLine days={days[g.good]} now={prices[g.good]} />}
                <div className={`copy text-[13px] ${prices[g.good] > MARKET_NORMAL * 1.1 ? 'text-bad' : 'text-ink/65'}`}>{levelText(prices[g.good])}</div>
              </div>
              <button type="button" disabled={poor} title={poor ? `You need ${buy - stock.money} more money.` : undefined} onClick={() => onMarket(g.good, amount)} className={`seal-green ${button}`}>
                Buy {amount}
                <span className="font-normal">−{buy.toLocaleString('en-GB')} money</span>
              </button>
              <button type="button" disabled={few} title={few ? `You have only ${g.stock}.` : undefined} onClick={() => onMarket(g.good, -amount)} className={`seal ${button}`}>
                Sell {amount}
                <span className="font-normal">+{sell.toLocaleString('en-GB')} money</span>
              </button>
            </li>
          );
        })}
      </ul>
      {onAutoFood && (
        <label className="flex min-h-9 cursor-pointer items-center gap-3 rounded-sm border border-ink/20 bg-parchment-light/60 px-3 py-2">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-[#55602f]" checked={autoFood} onChange={(e) => onAutoFood(e.target.checked)} />
          <span className="leading-tight">
            <span className="block text-[15px] font-semibold">Buy what runs low</span>
            <span className="copy block text-[13px] text-ink/70">Once a day, any good that lasts less than {AUTO_FOOD_BELOW_DAYS} days. Also while you are away.</span>
          </span>
        </label>
      )}
      <p className="copy text-[13px] italic text-ink/70">{HELP}</p>
    </div>
  );
}

/** How much to buy at one press when a good is lacking: 500, or what the money is enough for. Null when it is not enough for a lot. */
export function rescue(good: Resource, stock: Stock, prices: Prices, step: number): { amount: number; money: number } | null {
  for (let amount = 500; amount >= MARKET_LOT; amount -= MARKET_LOT) {
    const { money } = quote(good, amount, prices[good], step);
    if (money <= stock.money) return { amount, money };
  }
  return null;
}
