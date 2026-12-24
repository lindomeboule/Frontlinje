import { Check, ScrollText, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { NationView } from '../../sim';
import { proposalText } from '../diplomacy';
import { calendarDate, concernsMe, describeEvent, nearbyNations } from '../text';
import { showReport, type ReportEvent } from './BattleReport';
import { waitingProposals } from './inboxCount';

export { inboxCount } from './inboxCount';

const LOG_LINES = 8;
const YES = 'Yes';
const NO = 'No';
const CHRONICLE = 'Chronicle';

export interface NewsLine { key: string; when: string; text: string; report?: ReportEvent }

/** the latest that has happened to the player and the neighbours, the newest first */
export function newsLines(view: NationView): NewsLine[] {
  const lines: NewsLine[] = [], near = nearbyNations(view);
  for (let i = view.events.length - 1; i >= 0 && lines.length < LOG_LINES; i--) {
    const e = view.events[i];
    if (!concernsMe(view, e, near)) continue;
    const text = describeEvent(view, e);
    if (text) lines.push({ key: `${i}-${e.tick}`, when: calendarDate(e.tick, view.map), text, ...(e.type === 'report' ? { report: e as ReportEvent } : {}) });
  }
  return lines;
}

/** a line of news; a battle opens its report */
export function NewsText({ line: l, dated }: { line: NewsLine; dated?: boolean }) {
  return (
    <>
      {dated && <span className="text-[12px] text-amber-50/55">{l.when} · </span>}
      {l.report ? <button type="button" onClick={() => showReport(l.report!)} className="py-1 text-left font-semibold underline underline-offset-2">{l.text}</button> : l.text}
    </>
  );
}

/** The inbox content: proposals waiting for an answer, and a short chronicle. No frame or positioning. */
export function InboxList({ view, onRespond, part }: { view: NationView; onRespond(proposal: number, accept: boolean): void; /** only the one of them */ part?: 'waiting' | 'chronicle' }) {
  const [chronicle, setChronicle] = useState(true);
  const waiting = waitingProposals(view);
  const lines = newsLines(view);
  return (
    <>
      {part !== 'chronicle' && waiting.map((p) => (
        <section key={p.id} role="alert" className="parchment pointer-events-auto rounded-sm border border-amber-600/60 px-3 py-2 font-body text-ink shadow-xl">
          <p className="text-[15px]">{proposalText(view, p)}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => onRespond(p.id, true)} className="flex h-9 flex-1 items-center justify-center gap-1 rounded-sm seal-green font-display text-[14px] font-semibold text-amber-50">
              <Check className="h-4 w-4" aria-hidden /> {YES}
            </button>
            <button type="button" onClick={() => onRespond(p.id, false)} className="flex h-9 flex-1 items-center justify-center gap-1 rounded-sm border border-ink/40 font-display text-[14px] font-semibold hover:bg-ink/10">
              <X className="h-4 w-4" aria-hidden /> {NO}
            </button>
          </div>
        </section>
      ))}
      {part !== 'waiting' && lines.length > 0 && (
        <section className="pointer-events-auto rounded-sm border border-amber-500/40 bg-wood-dark/85 font-body text-amber-50 shadow-lg">
          <button type="button" onClick={() => setChronicle((c) => !c)} aria-expanded={chronicle} className="flex h-10 w-full items-center gap-2 px-3 font-display text-[13px] font-semibold tracking-wider text-amber-200">
            <ScrollText className="h-4 w-4" aria-hidden /> {CHRONICLE}
            <span className="ml-auto text-amber-50/60">{chronicle ? '−' : '+'}</span>
          </button>
          {chronicle && (
            <ol className="copy max-h-52 space-y-1 overflow-y-auto px-3 pb-2 text-[14px] leading-snug" aria-live="polite">
              {lines.map((l) => (
                <li key={l.key}>
                  <NewsText line={l} dated />
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </>
  );
}

/** The top of the left column: the first steps, and proposals waiting for the player's answer. */
export function Inbox({ view, onRespond, top }: { view: NationView; onRespond(proposal: number, accept: boolean): void; /** stands above it all */ top?: ReactNode }) {
  return (
    <div className="flex max-h-[60%] shrink-0 flex-col gap-2 overflow-y-auto empty:hidden">
      {top}
      <InboxList part="waiting" view={view} onRespond={onRespond} />
    </div>
  );
}
