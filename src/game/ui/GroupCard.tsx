// Several armies chosen at once with a box: sent to one place with one click.
import { Merge, Shield, Square, X } from 'lucide-react';
import type { ArmyView, NationView, Order } from '../../sim';
import { unitsText } from '../words';

export function GroupCard({ view, armies, order, onClose, onPick, touch }: { view: NationView; armies: ArmyView[]; order(o: Order): unknown; onClose(): void; onPick(id: number): void; touch?: boolean }) {
  const btn = 'flex h-11 items-center gap-1.5 rounded-sm border border-amber-500/40 px-3 font-display text-[13px] font-semibold text-amber-50 hover:bg-wood-light disabled:opacity-50';
  const still = armies.filter((a) => !a.path.length && !a.inBattle && !a.dugIn), marching = armies.filter((a) => a.path.length > 1 && !a.inBattle && !a.retreating);
  // those who stand in one place can be made one army: the biggest takes in the others
  const byPlace = new Map<number, ArmyView[]>();
  for (const a of armies) if (!a.path.length && !a.inBattle) byPlace.set(a.at, [...(byPlace.get(a.at) ?? []), a].sort((p, q) => (q.units ?? 0) - (p.units ?? 0) || p.id - q.id));
  const joins = [...byPlace.values()].flatMap(([into, ...rest]) => rest.map((a) => ({ army: a.id, into: into.id })));
  return (
    <section aria-label="Selected armies" className={`wood-frame ${touch ? '' : 'pointer-events-auto min-h-0 overflow-y-auto'} w-full rounded-sm border border-amber-500/50 p-3 font-body text-amber-50 shadow-[0_10px_30px_rgba(0,0,0,0.55)]`}>
      <header className="flex items-start">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[16px] font-semibold text-amber-200">{armies.length} armies · {unitsText(armies.reduce((n, a) => n + (a.units ?? 0), 0))}</h3>
          <p className="text-[14px] text-amber-50/80">{touch ? 'Tap' : 'Right-click'} a province to send them all there.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Let them go" className="-mr-1 -mt-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light"><X className="h-5 w-5" aria-hidden /></button>
      </header>
      <ul className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto" aria-label="The armies">
        {armies.map((a) => (
          <li key={a.id}><button type="button" title="Choose only this one" onClick={() => onPick(a.id)} className="h-11 rounded-sm border border-amber-500/30 bg-black/20 px-2 text-left text-[13px] leading-tight hover:bg-wood-light"><b>{unitsText(a.units ?? 0)}</b><span className="block text-amber-50/75">{a.path.length ? `to ${view.provinces[a.path[a.path.length - 1]].name}` : view.provinces[a.at].name}</span></button></li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        {joins.length > 0 && <button type="button" className={btn} onClick={() => { for (const j of joins) order({ type: 'merge', nation: view.me, ...j }); onClose(); }}><Merge className="h-4 w-4" aria-hidden /> Join {byPlace.size > 1 ? 'those in one place' : 'into one'}</button>}
        <button type="button" className={btn} disabled={!still.length} onClick={() => still.forEach((a) => order({ type: 'entrench', nation: view.me, army: a.id }))}><Shield className="h-4 w-4" aria-hidden /> Dig in</button>
        <button type="button" className={btn} disabled={!marching.length} onClick={() => marching.forEach((a) => order({ type: 'halt', nation: view.me, army: a.id }))}><Square className="h-4 w-4" aria-hidden /> Halt</button>
      </div>
    </section>
  );
}
