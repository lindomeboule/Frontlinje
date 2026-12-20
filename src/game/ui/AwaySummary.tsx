import { Hourglass } from 'lucide-react';
import type { AwaySummary as Away } from '../../match/protocol';
import type { NationView } from '../../sim';
import { calendarDate, describeEvent } from '../text';

const MAX_LINES = 60;
const TITLE = 'While you were away';
const NOTHING = 'Nothing much happened.';
const CONTINUE = 'Continue playing';
const since = (date: string): string => `Since ${date}`;
const olderEvents = (n: number): string => `… and ${n} older ${n === 1 ? 'event' : 'events'}.`;

/** The away report's content: title, date and the chronicle lines, newest first. No frame or buttons. */
export function AwaySummaryBody({ view, away }: { view: NationView; away: Away }) {
  const lines: { key: string; when: string; text: string }[] = [];
  let more = 0;
  for (let i = away.events.length - 1; i >= 0; i--) {
    const e = away.events[i];
    const text = describeEvent(view, e);
    if (!text) continue;
    if (lines.length < MAX_LINES) lines.push({ key: `${i}-${e.tick}`, when: calendarDate(e.tick), text });
    else more++;
  }
  return (
    <>
      <h2 className="flex items-center gap-2 font-display text-[24px] font-bold">
        <Hourglass className="h-6 w-6 text-[#7a5a1d]" aria-hidden /> {TITLE}
      </h2>
      <p className="font-body text-[15px] italic text-ink/75">{since(calendarDate(away.since))}</p>
      {lines.length === 0 ? (
        <p className="mt-3 font-body text-[16px]">{NOTHING}</p>
      ) : (
        <ol className="mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto font-body text-[15px] leading-snug">
          {lines.map((l) => (
            <li key={l.key}>
              <span className="text-[13px] text-ink/60">{l.when} · </span>
              {l.text}
            </li>
          ))}
          {more > 0 && <li className="italic text-ink/65">{olderEvents(more)}</li>}
        </ol>
      )}
    </>
  );
}

/** What happened while the player was away, in the chronicle's words; newest first. */
export function AwaySummary({ view, away, onClose }: { view: NationView; away: Away; onClose(): void }) {
  return (
    <div className="absolute inset-0 z-[36] flex items-center justify-center bg-black/45 p-4">
      <section role="dialog" aria-label={TITLE} className="wood-frame flex max-h-full w-[min(92vw,480px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] p-5 text-ink">
          <AwaySummaryBody view={view} away={away} />
          <button type="button" onClick={onClose} className="mt-4 h-11 w-full shrink-0 rounded-sm bg-[#7a231d] font-display text-[14px] font-semibold text-amber-50 hover:bg-[#8e2a22]">
            {CONTINUE}
          </button>
        </div>
      </section>
    </div>
  );
}
