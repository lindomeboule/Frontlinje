// Several armies chosen at once with a box: sent to one place with one click.
import { Shield, Square, X } from 'lucide-react';
import type { ArmyView, NationView, Order } from '../../sim';
import { unitsText } from '../words';

export function GroupCard({ view, armies, order, onClose, touch }: { view: NationView; armies: ArmyView[]; order(o: Order): unknown; onClose(): void; touch?: boolean }) {
  const btn = 'flex h-11 items-center gap-1.5 rounded-sm border border-amber-500/40 px-3 font-display text-[13px] font-semibold text-amber-50 hover:bg-wood-light disabled:opacity-50';
  const still = armies.filter((a) => !a.path.length && !a.inBattle && !a.dugIn), marching = armies.filter((a) => a.path.length > 1 && !a.inBattle && !a.retreating);
  return (
    <section aria-label="Selected armies" className={`wood-frame ${touch ? 'w-full' : 'w-[340px]'} rounded-sm border border-amber-500/50 p-3 font-body text-amber-50 shadow-[0_10px_30px_rgba(0,0,0,0.55)]`}>
      <header className="flex items-start">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[16px] font-semibold text-amber-200">{armies.length} armies · {unitsText(armies.reduce((n, a) => n + (a.units ?? 0), 0))}</h3>
          <p className="text-[14px] text-amber-50/80">{touch ? 'Tap' : 'Click'} a province to send them all there.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Let them go" className="-mr-1 -mt-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light"><X className="h-5 w-5" aria-hidden /></button>
      </header>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={!still.length} onClick={() => still.forEach((a) => order({ type: 'entrench', nation: view.me, army: a.id }))}><Shield className="h-4 w-4" aria-hidden /> Dig in</button>
        <button type="button" className={btn} disabled={!marching.length} onClick={() => marching.forEach((a) => order({ type: 'halt', nation: view.me, army: a.id }))}><Square className="h-4 w-4" aria-hidden /> Halt</button>
      </div>
    </section>
  );
}
