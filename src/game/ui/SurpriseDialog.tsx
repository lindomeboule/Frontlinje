// Before an army marches into a country at peace: what it means, and a yes.
import { inTime } from '../realTime';
import { Swords } from 'lucide-react';
import type { NationView, Order } from '../../sim';
import { PACT_BROKEN_MORALE } from '../../sim/balance';
import { joinNames, theNation } from '../../sim/names';
import { marchOdds } from '../map/odds';

export type SurpriseOrder = Extract<Order, { type: 'move' | 'sail' }>;

export function SurpriseDialog({ view, order, onYes, onNo }: { view: NationView; order: SurpriseOrder; onYes(): void; onNo(): void }) {
  const foes = order.surprise ?? [], names = joinNames(foes.map((n) => theNation(view.nations[n].name)));
  const promised = foes.filter((n) => view.nations[n].pactUntil !== undefined);
  const army = view.armies.find((a) => a.id === order.army);
  const odds = army && order.type === 'move' ? marchOdds(view, army, order.to, order.tracks === true) : null;
  const button = 'flex h-12 flex-1 items-center justify-center gap-2 rounded-sm font-display text-[15px] font-semibold';
  return (
    <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/45 p-4" onClick={onNo}>
      <section role="alertdialog" aria-label="Attack without warning?" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onNo())} className="wood-frame w-[min(92vw,420px)] rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="parchment space-y-3 rounded-[2px] p-5 font-body text-[16px] leading-snug text-ink">
          <h2 className="flex items-center gap-2 font-display text-[23px] font-bold leading-tight"><Swords className="h-6 w-6 shrink-0 text-[#7a231d]" aria-hidden /> Attack without warning?</h2>
          <p>You are at peace with {names}. The war begins when your army crosses into {foes.length > 1 ? 'their land' : 'the country'}, and your troops hit harder in the first {inTime(1)} of the fight.</p>
          {promised.length > 0 ? <p className="font-semibold text-[#7a231d]">You have promised {joinNames(promised.map((n) => theNation(view.nations[n].name)))} peace. Breaking it costs {PACT_BROKEN_MORALE} morale in your whole country, and all others will trust you much less.</p> : <p>Every other country will trust you less.</p>}
          {odds && <p className="font-semibold">{view.provinces[order.to].name}: {odds.text}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" autoFocus onClick={onNo} className={`${button} border border-ink/40 hover:bg-ink/10`}>Cancel</button>
            <button type="button" onClick={onYes} className={`${button} seal text-amber-50`}>Attack</button>
          </div>
        </div>
      </section>
    </div>
  );
}
