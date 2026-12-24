// What a battle cost and why it went as it did. It opens from the chronicle, the away report or the note that comes when a battle is over.
import { inTime } from '../realTime';
import { Flag as Surrender, Swords, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { totalOf, UNIT_TYPES, type BattleCause, type GameEvent, type NationView } from '../../sim';
import { theNation } from '../../sim/names';
import { layoutOf } from '../../world/scenarios';
import { Flag } from '../art/flags';
import { Sprite, unitSprite } from '../art/sprites';
import { calendarDate } from '../text';
import { HERO_BONUS, HERO_NAME, UNIT_NAME, unitsText } from '../words';

export type ReportEvent = Extract<GameEvent, { type: 'report' }>;

let open: ReportEvent | null = null;
const listeners = new Set<() => void>();
export function showReport(e: ReportEvent | null): void {
  open = e;
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** how it ended for the player, in two words, and whether that is good news */
export function outcomeOf(e: ReportEvent, me: number): { text: string; good: boolean | null } {
  const mine = e.sides.find((s) => s.nation === me);
  if (e.won.includes(me)) return { text: 'You won', good: true };
  if (mine?.away) return { text: 'You got away', good: null };
  return e.won.length ? { text: 'You lost', good: false } : { text: 'Nobody won', good: null };
}

/** one thing that counted, in a sentence */
export function causeText(c: BattleCause, me: number, name: (n: number) => string): string {
  const who = c.nation === me ? 'You' : theNation(name(c.nation), true), whom = c.nation === me ? 'you' : theNation(name(c.nation));
  switch (c.what) {
    case 'terrain': return `The land protected ${whom}: ${c.value}% less damage.`;
    case 'fortress': return `The fortress protected ${whom}: ${c.value}% less damage.`;
    case 'stronghold': return `The stronghold protected ${whom}: ${c.value}% less damage.`;
    case 'works': return `Trenches protected ${whom}: ${c.value}% less damage.`;
    case 'dugIn': return `${who} had dug in: ${c.value}% less damage.`;
    case 'river': return `${who} came across a river: ${c.value}% weaker at first.`;
    case 'surprise': return `${who} came as a surprise: ${c.value}% stronger at first.`;
    case 'morale': return `Low morale in the province: ${whom} fought ${c.value}% weaker.`;
    case 'stars': return `${who} had veterans: up to ${c.value}% stronger.`;
    case 'hero': return `${HERO_NAME[c.hero!]} fought for ${whom}: ${HERO_BONUS[c.hero!].charAt(0).toLowerCase()}${HERO_BONUS[c.hero!].slice(1)}.`;
  }
}

const PLACE = { province: 'in', road: 'on the road by', sea: 'at sea off' } as const;

function Report({ view, e, onClose }: { view: NationView; e: ReportEvent; onClose(): void }) {
  const end = outcomeOf(e, view.me), flags = layoutOf(view.map).flags, name = (n: number) => view.nations[n]?.name ?? '';
  const sides = [...e.sides].sort((a, b) => Number(b.nation === view.me) - Number(a.nation === view.me));
  const mine = sides[0], foes = sides.slice(1).reduce((n, s) => n + totalOf(s.brought), 0), own = totalOf(mine.brought);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const key = (k: KeyboardEvent) => {
      if (k.key !== 'Escape') return;
      k.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  return (
    <div className="pointer-events-auto fixed inset-0 z-[55] flex items-center justify-center bg-black/45 p-3" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label="Battle report" onClick={(k) => k.stopPropagation()} className="wood-frame flex max-h-full w-[min(94vw,460px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="parchment min-h-0 flex-1 overflow-y-auto rounded-[2px] p-4 font-body text-ink">
          <div className="flex items-start gap-2">
            <Swords className="mt-1 h-5 w-5 shrink-0 text-brass" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[20px] font-bold leading-tight">Battle {PLACE[e.place]} {view.provinces[e.province]?.name}</h2>
              <p className="text-[15px] italic text-ink/75">{calendarDate(e.tick, view.map)} · it lasted {inTime(e.hours)}</p>
            </div>
            <button ref={close} type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-5 w-5" aria-hidden /></button>
          </div>
          <p className={`mt-2 rounded-sm px-3 py-1.5 text-center font-display text-[18px] font-bold ${end.good === null ? 'bg-ink/10' : end.good ? 'bg-[#4b5a22] text-amber-50' : 'bg-[#7a231d] text-amber-50'}`}>{end.text}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {sides.map((s) => {
              const lost = totalOf(s.lost), brought = totalOf(s.brought);
              return (
                <div key={s.nation} className="rounded-sm border border-ink/20 bg-parchment-light/60 px-2.5 py-2">
                  <div className="flex items-center gap-2 text-[16px] font-bold leading-tight"><Flag nation={flags[s.nation]} own={view.nations[s.nation]?.flag} width={28} /><span className="min-w-0 truncate">{s.nation === view.me ? 'You' : name(s.nation)}</span></div>
                  <p className="mt-0.5 text-[14px] text-ink/75">Lost <b className={lost ? 'text-bad' : ''}>{lost}</b> of {unitsText(brought)}</p>
                  <ul className="mt-1 text-[15px]">
                    {UNIT_TYPES.filter((t) => s.brought[t]).map((t) => (
                      <li key={t} className="flex items-center gap-1.5">
                        <Sprite name={unitSprite(t)} size={24} /><span className="min-w-0 flex-1 truncate">{cap(UNIT_NAME[t])}</span><span className="font-semibold">{s.brought[t]}</span>
                        <span className={`w-9 text-right font-semibold ${s.lost[t] ? 'text-bad' : 'text-ink/50'}`}>{s.lost[t] ? `−${s.lost[t]}` : '0'}</span>
                      </li>
                    ))}
                  </ul>
                  {!!s.away && <p className="mt-1 flex items-center gap-1 text-[14px] text-ink/75"><Surrender className="h-3.5 w-3.5" aria-hidden /> {unitsText(s.away)} retreated</p>}
                </div>
              );
            })}
          </div>
          <h3 className="mt-3 border-b border-ink/25 pb-1 font-display text-[15px] font-semibold">What counted</h3>
          <ul className="copy mt-1 list-disc space-y-0.5 pl-5 text-[15px] leading-snug">
            <li>{own === foes ? 'Both sides were equally many.' : own > foes ? `You were more: ${own} units against ${foes}.` : `They were more: ${foes} units against your ${own}.`}</li>
            {e.causes.map((c, i) => <li key={i}>{causeText(c, view.me, name)}</li>)}
          </ul>
        </div>
      </section>
    </div>
  );
}

const lastReport = (view: NationView): ReportEvent | undefined => {
  for (let i = view.events.length - 1; i >= 0; i--) if (view.events[i].type === 'report') return view.events[i] as ReportEvent;
  return undefined;
};

/** how long the note that a battle is over stays */
const NOTE_MS = 12_000;

/** Holds the open report, and tells for a while when a battle of the player's is over. */
export function BattleReports({ view }: { view: NationView }) {
  const shown = useSyncExternalStore(subscribe, () => open);
  const from = useRef(view.tick), [note, setNote] = useState<ReportEvent | null>(null);
  const last = lastReport(view), key = last && last.tick >= from.current ? `${last.tick}-${last.province}` : '';
  useEffect(() => {
    if (!key || !last) return;
    setNote(last);
    const t = window.setTimeout(() => setNote(null), NOTE_MS);
    return () => window.clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => showReport(null), []);
  return (
    <>
      {note && !shown && (
        <div role="status" className="wood-bar pointer-events-auto absolute left-1/2 top-3 z-[35] flex w-max max-w-[94vw] -translate-x-1/2 items-center rounded-sm border border-amber-500/60 font-body text-[15px] text-amber-50 shadow-lg">
          <button type="button" onClick={() => { showReport(note); setNote(null); }} className="flex min-h-11 min-w-0 items-center gap-2 py-1 pl-3 pr-1 text-left leading-tight hover:bg-white/10">
            <Swords className="h-4 w-4 shrink-0" aria-hidden /><span><b>{outcomeOf(note, view.me).text}</b>: battle of {view.provinces[note.province]?.name}. <span className="underline underline-offset-2">See the report</span></span>
          </button>
          <button type="button" onClick={() => setNote(null)} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center hover:bg-white/10"><X className="h-4 w-4" aria-hidden /></button>
        </div>
      )}
      {shown && <Report view={view} e={shown} onClose={() => showReport(null)} />}
    </>
  );
}
