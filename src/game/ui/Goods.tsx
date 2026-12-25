// The goods of a nation as pictures: what its land makes, and for the player's own how the stores stand.
import type { ReactNode } from 'react';
import { Sprite } from '../art/sprites';
import type { GoodMade, GoodStatus, Tone } from '../goods';
import { USED_BY } from '../../sim';
import { rate, rateUnit, rateWord } from '../realTime';
import { STOCK_NAME } from '../words';
import { Delta } from './parts';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const provinces = (n: number): string => (n === 1 ? '1 province' : `${n} provinces`);
const NOTHING = 'Not made here';

/** green, amber, red: the same three on paper and on the dark bar */
export const TONE_BAR: Record<Tone, string> = { good: 'bg-[#8fa84e]', tight: 'bg-amber-500', short: 'bg-[#d2503f]' };
const TONE_CHIP: Record<Tone, string> = { good: 'bg-[#55602f] text-amber-50', tight: 'bg-amber-500 text-wood-dark', short: 'bg-[#a63c31] text-amber-50' };
const TONE_WORD: Record<Tone, string> = { good: 'Enough', tight: 'Tight', short: 'Short' };

/** What a country's land makes: the goods it has first and large, the others pale. */
export function GoodsMade({ goods }: { goods: GoodMade[] }) {
  const sorted = [...goods].sort((a, b) => b.provinces - a.provinces);
  return (
    <ul className="grid grid-cols-5 gap-1.5 font-body">
      {sorted.map((g) => (
        <li
          key={g.good}
          title={g.provinces ? `${cap(STOCK_NAME[g.good])}: ${provinces(g.provinces)}, about ${rate(g.perDay)} ${rateWord()}` : `${cap(STOCK_NAME[g.good])}: ${NOTHING.toLowerCase()}`}
          className={`flex flex-col items-center rounded-sm border px-1 pb-1.5 pt-1 text-center ${g.provinces ? 'border-ink/25 bg-parchment-light/70' : 'border-transparent opacity-40 grayscale'}`}
        >
          <Sprite name={g.good} size={40} />
          <span className="text-[14px] font-semibold leading-tight">{cap(STOCK_NAME[g.good])}</span>
          <span className="text-[13px] leading-tight text-ink/70">{g.provinces ? `~${rate(g.perDay)}${rateUnit()}` : 'none'}</span>
        </li>
      ))}
    </ul>
  );
}

/** The player's stores, one line a good: how much, what a day brings, and whether it is enough. `extra` puts something at the end of a line. */
export function StoresTable({ goods, extra }: { goods: GoodStatus[]; extra?(g: GoodStatus): ReactNode }) {
  return (
    <ul className="divide-y divide-ink/10 rounded-sm border border-ink/20 bg-parchment-light/60 font-body">
      {goods.map((g) => (
        <li key={g.good} title={`${cap(STOCK_NAME[g.good])}: ${USED_BY[g.good]}`} className="flex items-center gap-2 px-2 py-1">
          <Sprite name={g.good} size={28} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2 text-[16px] leading-tight">
              <span className="font-semibold">{cap(STOCK_NAME[g.good])}</span>
              <span className="text-[16px] font-bold">{g.stock.toLocaleString('en-GB')}</span>
              <span className="text-[14px]"><Delta value={rate(g.net)} suffix={rateUnit()} /></span>
            </div>
            <div className="copy text-[13px] leading-snug text-ink/75">
              {g.note}
              {g.used > 0 && <span className="text-ink/55"> · uses {rate(g.used)}{rateUnit()}</span>}
            </div>
          </div>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[13px] font-semibold ${TONE_CHIP[g.tone]}`}>{TONE_WORD[g.tone]}</span>
          {extra?.(g)}
        </li>
      ))}
    </ul>
  );
}
