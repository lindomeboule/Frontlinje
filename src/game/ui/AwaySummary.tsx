import { AlertTriangle, ChevronRight, Hammer, Hourglass, Swords, TrendingDown, TrendingUp, X, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AwaySummary as Away } from '../../match/protocol';
import type { NationView, ProvinceId } from '../../sim';
import { awayFigures, awayReport, type AwayLine, type AwayPart } from '../awayReport';
import { showReport } from './BattleReport';
import { calendarDate } from '../text';

/** the rows of a part shown before the rest is asked for, and the most of the other news */
const ROWS = 5, REST_MOST = 60;
const TITLE = 'While you were away';
const NOTHING = 'Nothing much happened.';
const CONTINUE = 'Continue playing';
const since = (date: string): string => `Since ${date}`;
const PART: Record<AwayPart, { title: string; icon: LucideIcon; tone: string }> = {
  urgent: { title: 'Needs your attention', icon: AlertTriangle, tone: 'text-[#8e2a22]' },
  lost: { title: 'Land lost', icon: TrendingDown, tone: 'text-[#8e2a22]' },
  won: { title: 'Land won', icon: TrendingUp, tone: 'text-[#4b5a22]' },
  battles: { title: 'Your battles', icon: Swords, tone: 'text-[#7a5a1d]' },
  work: { title: 'Finished', icon: Hammer, tone: 'text-[#7a5a1d]' },
};

/** a piece of news was chosen: the map goes to `province`, with its orders in view when `to` is given */
export type GoTo = (province: ProvinceId, to?: 'build' | 'recruit') => void;

function Line({ line, onGo }: { line: AwayLine; onGo: GoTo }) {
  const text = (
    <span className="min-w-0 flex-1 leading-tight">
      <span className="block text-[16px] font-semibold">{line.text}</span>
      {line.note && <span className="block text-[14px] text-ink/70">{line.note}</span>}
    </span>
  );
  return (
    <li>
      {line.province === undefined ? <div className="flex min-h-11 items-center py-1">{text}</div> : (
        <button type="button" onClick={() => (line.report ? showReport(line.report) : onGo(line.province!, line.to))} className="flex min-h-11 w-full items-center gap-2 py-1 text-left hover:bg-ink/5">
          {text}
          <ChevronRight className="h-4 w-4 shrink-0 text-ink/60" aria-hidden />
        </button>
      )}
    </li>
  );
}

function Part({ part, lines, onGo }: { part: AwayPart; lines: AwayLine[]; onGo: GoTo }) {
  const [all, setAll] = useState(false), { title, icon: Icon, tone } = PART[part];
  return (
    <section>
      <h3 className={`flex items-center gap-2 border-b border-ink/25 pb-1 font-display text-[15px] font-semibold ${tone}`}><Icon className="h-4 w-4" aria-hidden /> {title}</h3>
      <ul className="divide-y divide-ink/10">{(all ? lines : lines.slice(0, ROWS)).map((l) => <Line key={l.key} line={l} onGo={onGo} />)}</ul>
      {lines.length > ROWS && <button type="button" onClick={() => setAll((a) => !a)} className="h-11 text-[15px] font-semibold underline underline-offset-2">{all ? 'Show fewer' : `Show all ${lines.length}`}</button>}
    </section>
  );
}

/** The away report's content: figures, then what matters most first. No frame or buttons. */
export function AwaySummaryBody({ view, away, onGo }: { view: NationView; away: Away; onGo: GoTo }) {
  const report = useMemo(() => awayReport(view, away), [view, away]);
  const figures = awayFigures(away.events, report, view.me), shown = report.rest.slice(0, REST_MOST), older = report.rest.length - shown.length;
  return (
    <>
      <h2 className="flex items-center gap-2 font-display text-[22px] font-bold leading-tight">
        <Hourglass className="h-5 w-5 shrink-0 text-[#7a5a1d]" aria-hidden /> {TITLE}
      </h2>
      <p className="font-body text-[15px] italic text-ink/75">{since(calendarDate(away.since, view.map))}</p>
      <div className="mt-2 min-h-0 flex-1 space-y-4 overflow-y-auto font-body">
        {figures.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 rounded-sm border border-ink/20 bg-parchment-light/60 px-3 py-1.5 text-[15px]">
            {figures.map((f) => <li key={f.label}><b className={`text-[19px] ${f.bad ? 'text-[#8e2a22]' : ''}`}>{f.n}</b> {f.label}</li>)}
          </ul>
        )}
        {report.parts.map((p) => <Part key={p.part} {...p} onGo={onGo} />)}
        {report.parts.length === 0 && <p className="text-[16px]">{NOTHING}</p>}
        {shown.length > 0 && (
          <details className="rounded-sm border border-ink/20">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-[15px] font-semibold text-ink/80 hover:bg-ink/5">Other news ({report.rest.length})</summary>
            <ul className="divide-y divide-ink/10 border-t border-ink/15 px-3">
              {shown.map((l) => <Line key={l.key} line={l} onGo={onGo} />)}
              {older > 0 && <li className="py-2 text-[15px] italic text-ink/65">… and {older} older.</li>}
            </ul>
          </details>
        )}
      </div>
    </>
  );
}

/** What happened while the player was away. A place chosen in it puts it aside, and a button brings it back. */
export function AwaySummary({ view, away, onClose, onGo }: { view: NationView; away: Away; onClose(): void; onGo: GoTo }) {
  const [aside, setAside] = useState(false);
  return (
    <>
      {aside && (
        <div className="wood-bar pointer-events-auto absolute left-1/2 top-3 z-[36] flex w-max -translate-x-1/2 items-center rounded-sm border border-amber-500/60 text-amber-50 shadow-lg">
          <button type="button" onClick={() => setAside(false)} className="flex h-11 items-center gap-2 pl-3 pr-1 font-body text-[15px] font-semibold hover:bg-white/10"><Hourglass className="h-4 w-4" aria-hidden /> Back to the report</button>
          <button type="button" onClick={onClose} aria-label="Close the report" className="flex h-11 w-11 items-center justify-center hover:bg-white/10"><X className="h-4 w-4" aria-hidden /></button>
        </div>
      )}
      {/* only hidden, so that it is where the player left it */}
      <div className={`pointer-events-auto absolute inset-0 z-[36] items-center justify-center bg-black/45 p-4 ${aside ? 'hidden' : 'flex'}`}>
        <section role="dialog" aria-label={TITLE} className="wood-frame flex max-h-full w-[min(92vw,480px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
          <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] p-4 text-ink">
            <AwaySummaryBody view={view} away={away} onGo={(province, to) => { setAside(true); onGo(province, to); }} />
            <button type="button" onClick={onClose} className="mt-3 h-11 w-full shrink-0 rounded-sm seal font-display text-[14px] font-semibold text-amber-50">
              {CONTINUE}
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
