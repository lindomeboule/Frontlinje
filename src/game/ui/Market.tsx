// The world market in the country file: every good with its price today, and a button to buy or sell the amount chosen.
import { useState } from 'react';
import { MARKET_LOT, MARKET_NORMAL, quote, type Prices, type Resource, type Stock } from '../../sim';
import { Sprite } from '../art/sprites';
import type { GoodStatus } from '../goods';
import { STOCK_NAME } from '../words';
import { TONE_BAR } from './Goods';

export type OnMarket = (good: Resource, amount: number) => void;

const AMOUNTS = [10, 50, 100];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const HELP = 'Prices climb when nations buy and fall when they sell, and return to normal with time. Goods and money change hands at once.';

/** "+12%" against the normal price, or "normal" */
export function levelText(level: number): string {
  const off = Math.round(((level - MARKET_NORMAL) * 100) / MARKET_NORMAL);
  return off === 0 ? 'normal price' : `${off > 0 ? '+' : '−'}${Math.abs(off)}% on normal`;
}

export function Market({ goods, stock, prices, step, onMarket }: { goods: GoodStatus[]; stock: Stock; prices: Prices; step: number; onMarket: OnMarket }) {
  const [amount, setAmount] = useState(50);
  const button = 'flex min-h-11 w-[86px] shrink-0 flex-col items-center justify-center rounded-sm px-2 text-[13px] font-semibold leading-tight text-amber-50 disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div className="space-y-2 font-body">
      <div className="flex items-center gap-2" role="group" aria-label="Amount">
        <span className="text-[15px] font-semibold">Amount</span>
        <div className="flex overflow-hidden rounded-sm border border-ink/35">
          {AMOUNTS.map((n) => (
            <button key={n} type="button" aria-pressed={amount === n} onClick={() => setAmount(n)} className={`h-11 min-w-12 px-3 text-[15px] font-semibold ${amount === n ? 'bg-wood text-amber-50' : 'hover:bg-ink/10'}`}>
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
                <div className={`copy text-[13px] ${prices[g.good] > MARKET_NORMAL * 1.1 ? 'text-[#8e2a22]' : 'text-ink/65'}`}>{levelText(prices[g.good])}</div>
              </div>
              <button type="button" disabled={poor} title={poor ? `You need ${buy - stock.money} more money.` : undefined} onClick={() => onMarket(g.good, amount)} className={`seal-green ${button}`}>
                Buy {amount}
                <span className="font-normal">−{buy} money</span>
              </button>
              <button type="button" disabled={few} title={few ? `You have only ${g.stock}.` : undefined} onClick={() => onMarket(g.good, -amount)} className={`seal ${button}`}>
                Sell {amount}
                <span className="font-normal">+{sell} money</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="copy text-[13px] italic text-ink/70">{HELP}</p>
    </div>
  );
}

/** How much to buy at one press when a good is lacking: 50, or what the money is enough for. Null when it is not enough for a lot. */
export function rescue(good: Resource, stock: Stock, prices: Prices, step: number): { amount: number; money: number } | null {
  for (let amount = 50; amount >= MARKET_LOT; amount -= MARKET_LOT) {
    const { money } = quote(good, amount, prices[good], step);
    if (money <= stock.money) return { amount, money };
  }
  return null;
}
