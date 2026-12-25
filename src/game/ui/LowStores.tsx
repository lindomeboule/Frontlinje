// A warning in time: a good that the country uses, or the money for the armies, is about to run out. With a way to help at once.
import { TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { NationView } from '../../sim';
import { Sprite } from '../art/sprites';
import { inTime } from '../realTime';
import { runningOut, type RunningOut } from '../goods';
import { STOCK_NAME } from '../words';
import { rescue, type OnMarket } from './Market';

/** at most so many at once: the first to run out */
const SHOWN = 2;
const WHY: Partial<Record<RunningOut['good'], string>> = { food: 'Without it units desert and morale falls.', money: 'Unpaid armies cost morale in the whole country.' };
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
/** put aside until it goes from days to today */
const keyOf = (r: RunningOut): string => `${r.good}${r.days ? '' : '!'}`;

export function lowText(r: RunningOut): string {
  const name = cap(STOCK_NAME[r.good]);
  return r.hours > 0 ? `${name} runs out in ${inTime(r.hours)}` : `${name} has run out`;
}

export function LowStores({ view, onMarket, onStores }: { view: NationView; onMarket: OnMarket; onStores(): void }) {
  const low = runningOut(view), keys = low.map(keyOf).join();
  const [aside, setAside] = useState<readonly string[]>([]);
  // what is well again may be warned of anew
  useEffect(() => setAside((a) => (a.every((k) => keys.split(',').includes(k)) ? a : a.filter((k) => keys.split(',').includes(k)))), [keys]);
  const shown = low.filter((r) => !aside.includes(keyOf(r))).slice(0, SHOWN);
  if (!shown.length) return null;
  return (
    <section aria-label="Running out" className="parchment pointer-events-auto w-full shrink-0 divide-y divide-ink/20 rounded-sm border border-bad/70 font-body text-ink shadow-xl">
      {shown.map((r) => {
        const deal = r.good === 'money' ? null : rescue(r.good, view.stock, view.market, view.marketStep);
        return (
          <div key={r.good} role="status" className="flex items-center gap-2 py-1.5 pl-2.5 pr-0.5">
            <span className="relative shrink-0"><Sprite name={r.good} size={30} /><TriangleAlert className="absolute -bottom-0.5 -right-1 h-3.5 w-3.5 text-bad" aria-hidden /></span>
            <span className="min-w-0 flex-1 leading-tight"><b className="block text-[16px]">{lowText(r)}</b><span className="block text-[13px] text-ink/75">{WHY[r.good] ?? 'Without it morale falls in the whole country.'}</span></span>
            {deal && r.good !== 'money'
              ? <button type="button" onClick={() => onMarket(r.good as Exclude<typeof r.good, 'money'>, deal.amount)} className="seal-green flex min-h-9 shrink-0 flex-col items-center justify-center rounded-sm px-2 text-[13px] font-semibold leading-tight text-amber-50">Buy {deal.amount}<span className="font-normal">−{deal.money} money</span></button>
              : <button type="button" onClick={onStores} className="min-h-9 shrink-0 rounded-sm border border-ink/40 px-2 text-[14px] font-semibold hover:bg-ink/10">See stores</button>}
            <button type="button" aria-label={`Put aside: ${lowText(r)}`} onClick={() => setAside((a) => [...a, keyOf(r)])} className="flex h-10 w-9 shrink-0 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-4 w-4" aria-hidden /></button>
          </div>
        );
      })}
    </section>
  );
}
