// The first things to do in one's first game, ticked off as they are done. Gone for good when all are, or when it is closed.
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { NationView } from '../../sim';

export type Step = 'build' | 'recruit' | 'march' | 'time' | 'mission';
const STEPS: { key: Step; text: string; how: string; /** said instead where there is a mouse */ mouse?: string }[] = [
  { key: 'build', text: 'Build something', how: 'Your capital opens. Choose a building under Build.' },
  { key: 'recruit', text: 'Recruit a unit', how: 'In your capital, under Recruit.' },
  { key: 'march', text: 'Move your army', how: 'Choose it, and then the place it should go to.', mouse: 'Click it, then right-click the place it should go to.' },
  { key: 'time', text: 'Start the time', how: 'With the play button at the top. You can pause whenever you like.' },
  { key: 'mission', text: 'Look at your secret mission', how: 'It is worth points, and only you know it.' },
];
const KEY = 'frontlinje.firstSteps';

const read = (): Step[] | 'closed' => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return v === 'closed' ? 'closed' : Array.isArray(v) ? STEPS.map((s) => s.key).filter((k) => v.includes(k)) : [];
  } catch {
    return 'closed'; // where nothing can be kept it would come back for ever
  }
};
const write = (v: Step[] | 'closed') => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // it shows once more next time
  }
};

/** what the player can be seen to have done */
export function stepsDone(view: NationView): Step[] {
  const mine = view.provinces.filter((p) => p.owner === view.me);
  const built = mine.some((p) => p.construction || p.buildQueue?.length) || view.events.some((e) => e.type === 'built' && e.nation === view.me);
  const recruited = mine.some((p) => p.recruiting) || view.events.some((e) => e.type === 'recruited' && e.nation === view.me);
  const marched = view.armies.some((a) => a.owner === view.me && a.path.length > 0) || view.events.some((e) => e.type === 'arrived' && e.nation === view.me);
  return [...(built ? ['build' as const] : []), ...(recruited ? ['recruit' as const] : []), ...(marched ? ['march' as const] : [])];
}

/** `onStep`: shows where it is done. `looked`: the mission has been on the screen. */
export function FirstSteps({ view, looked, onStep, onNext, started, compact = false }: { view: NationView; looked: boolean; /** a game where the player starts the time: whether it runs */ started?: boolean; /** the step to be shown the way to; null when there is none */ onNext(s: Step | null): void; /** the phone: one line with the next step until it is opened */ compact?: boolean; onStep(s: Step): void }) {
  const [kept, setKept] = useState(read), [open, setOpen] = useState(!compact), [hint, setHint] = useState<Step | null>(null);
  const steps = STEPS.filter((s) => (s.key !== 'mission' || view.mission) && (s.key !== 'time' || started !== undefined));
  const done = kept === 'closed' ? [] : steps.map((s) => s.key).filter((k) => kept.includes(k) || (k === 'mission' ? looked : k === 'time' ? started === true || view.tick > 0 : stepsDone(view).includes(k)));
  const key = done.join();
  useEffect(() => {
    if (kept === 'closed' || !key || key === kept.join()) return;
    const all = done.length === steps.length;
    write(all ? 'closed' : done);
    if (!all) return void setKept(done);
    // the last tick is seen before the list goes
    const t = window.setTimeout(() => setKept('closed'), 2500);
    return () => window.clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = kept === 'closed' ? undefined : steps.find((s) => !done.includes(s.key)), nextKey = next?.key ?? null;
  useEffect(() => {
    onNext(nextKey);
    return () => onNext(null);
  }, [nextKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (kept === 'closed') return null;
  const take = (s: Step) => (setHint(s), onStep(s));
  const close = () => (write('closed'), setKept('closed'));
  return (
    <section aria-label="First steps" className="parchment pointer-events-auto w-full rounded-sm border border-amber-600/60 font-body text-ink shadow-xl">
      <div className="flex items-center">
        {compact && !open && (
          <button type="button" data-guide={next?.key} disabled={!next} onClick={() => next && take(next.key)} className="flex min-h-9 min-w-0 flex-1 items-center gap-2 py-1 pl-3 text-left text-[16px] leading-tight">
            <span className="shrink-0 text-[14px] text-ink/70">{done.length} of {steps.length}</span>
            <span className="min-w-0 font-semibold">{next ? next.text : 'All done'}{next && hint === next.key && <span className="block text-[13px] font-normal italic text-ink/75">{next.how}</span>}</span>
          </button>
        )}
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={compact && !open ? 'Show all the first steps' : undefined} className={`flex h-9 items-center gap-2 px-3 text-left font-display text-[15px] font-semibold ${compact && !open ? 'shrink-0' : 'min-w-0 flex-1'}`}>
          {!(compact && !open) && <>First steps <span className="font-body text-[14px] font-normal text-ink/70">{done.length} of {steps.length}</span></>}
          {open ? <ChevronUp className="ml-auto h-4 w-4" aria-hidden /> : <ChevronDown className="ml-auto h-4 w-4" aria-hidden />}
        </button>
        <button type="button" onClick={close} aria-label="Close the first steps" className="flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-4 w-4" aria-hidden /></button>
      </div>
      {open && (
        <ol className="px-1.5 pb-1.5">
          {steps.map((s) => (
            <li key={s.key}>
              <button type="button" data-guide={s.key} disabled={done.includes(s.key)} onClick={() => { take(s.key); if (compact) setOpen(false); }} className="flex min-h-10 w-full items-center gap-2.5 rounded-sm px-1.5 py-1 text-left text-[15px] leading-tight enabled:hover:bg-ink/10">
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${done.includes(s.key) ? 'border-good bg-[#4b5a22] text-amber-50' : 'border-ink/50'}`}>{done.includes(s.key) && <Check className="h-3.5 w-3.5" aria-hidden />}</span>
                <span className={done.includes(s.key) ? 'text-ink/60 line-through' : ''}>{s.text}{hint === s.key && !done.includes(s.key) && <span className="block text-[13px] italic text-ink/75">{(!compact && s.mouse) || s.how}</span>}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
