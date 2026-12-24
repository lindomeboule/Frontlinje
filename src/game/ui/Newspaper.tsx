import { eraNow } from '../era';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { Newspaper as Paper } from '../../match/newspaper';
import { ALLIANCE_WIN, SOLO_WIN, type NationId } from '../../sim';
import { teamLine } from '../../sim/teams';
import { joinNames, theNation } from '../../sim/names';
import { paperDayText } from '../paperDay';
import { toGoal } from '../scoreText';

/** a world war is a long list: the nearest ones, and the rest on request */
const WARS_SHOWN = 6;
export const masthead = (): string => (eraNow() === 'viking' ? 'The Frontlinje Saga' : 'The Frontlinje Gazette');
const SECTION_LINE = 'World News';
const PREVIOUS = 'Previous';
const NEXT = 'Next';
const PREVIOUS_DAY = 'Previous day';
const NEXT_DAY = 'Next day';
const CLOSE_PAPER = 'Close the paper';
const WARS = 'War';
const NO_WARS = 'Peace reigns across the world.';
const LEADERS = 'Leaders';
const NO_SCORES = 'No scores yet.';
const ALLIANCES = 'Alliances';
const NO_ALLIANCES = 'No alliances.';
const RESOURCES = 'Best off';
const RICHEST = 'Richest: ';
const TOP_INCOME = 'Highest income: ';
const MOVERS = 'Risers and fallers';
const NO_CHANGE = 'No change since yesterday.';
/** "The Kingdom of X against the Empire of Y" */
export const against = (a: string, b: string): string => `${theNation(a, true)} against ${theNation(b)}`;
/** "A", "A and B", "A, B and C", titled names with "the" */
export const nationList = (ids: NationId[], nameOf: (id: NationId) => string): string => joinNames(ids.map((id) => theNation(nameOf(id))));
const points = (n: number): string => `${n} ${Math.abs(n) === 1 ? 'point' : 'points'}`;

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid pb-4">
      <h3 className="mb-1.5 border-b-2 border-double border-ink/50 font-display text-[14px] font-bold uppercase tracking-[0.14em]">{title}</h3>
      <div className="space-y-1 break-words text-[15px] leading-snug">{children}</div>
    </section>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="italic text-ink/65">{children}</p>;

function Progress({ share }: { share: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full border border-ink/30 bg-ink/15">
      <div className="h-full bg-ink/70" style={{ width: `${Math.max(0, Math.min(100, share / 10))}%` }} />
    </div>
  );
}

export interface NewspaperBodyProps {
  paper: Paper;
  nameOf(id: NationId): string;
  /** the newest day there is a paper for */
  latestDay: number;
  loading: boolean;
  /** how close a country is to the reader: itself 0, its neighbours 1, the rest 2; the wars are told in that order */
  distance?(id: NationId): number;
  onDay(day: number): void;
  /** Shown at the end of the day-navigation row; the desktop frame puts its close button here. */
  trailing?: ReactNode;
}

/**
 * The paper's content without a frame: day navigation, then the front page. Only what the paper
 * carries is shown: public news, scores and rankings - never anyone's stock or income numbers.
 */
export function NewspaperBody({ paper, nameOf, latestDay, loading, onDay, trailing, distance = () => 2 }: NewspaperBodyProps) {
  const [allWars, setAllWars] = useState(false);
  const wars = [...paper.wars].sort((x, y) => Math.min(distance(x[0]), distance(x[1])) - Math.min(distance(y[0]), distance(y[1])));
  const near = wars.filter((w) => Math.min(distance(w[0]), distance(w[1])) < 2).length;
  const shown = allWars ? wars.length : Math.min(wars.length, Math.max(WARS_SHOWN, Math.min(near, 2 * WARS_SHOWN)));
  const names = (ids: NationId[]): string => nationList(ids, nameOf);
  const navButton = 'flex h-11 items-center gap-1 rounded-sm px-3 font-display text-[13px] font-semibold hover:bg-ink/10 disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent';

  return (
    <>
      <div className="flex items-center justify-between border-b border-ink/25 px-2 py-1">
        <button type="button" className={navButton} disabled={loading || paper.day <= 0} onClick={() => onDay(paper.day - 1)} aria-label={PREVIOUS_DAY}>
          <ChevronLeft className="h-4 w-4" aria-hidden /> {PREVIOUS}
        </button>
        <button type="button" className={navButton} disabled={loading || paper.day >= latestDay} onClick={() => onDay(paper.day + 1)} aria-label={NEXT_DAY}>
          {NEXT} <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
        {trailing}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3 font-body sm:px-7">
        <header className="border-b-4 border-double border-ink/70 pb-2 text-center">
          <h2 className="font-display text-[30px] font-bold tracking-[0.08em] sm:text-[40px]">{masthead()}</h2>
          <p className="flex items-center justify-center gap-3 border-t border-ink/40 pt-1 text-[14px] uppercase tracking-[0.2em] text-ink/75">
            <span>{paperDayText(paper.day)}</span>
            <span aria-hidden>✦</span>
            <span>{SECTION_LINE}</span>
          </p>
        </header>

        <h1 className="mt-4 text-center font-display text-[26px] font-bold leading-tight sm:text-[34px]">{paper.headline}</h1>
        {paper.news.length > 0 && (
          <ul className="mx-auto mt-3 max-w-[60ch] list-none space-y-1 border-b border-ink/30 pb-3 text-center text-[16px] italic">
            {paper.news.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}

        <div className="mt-4 gap-6 sm:columns-2">
          <Column title={WARS}>
            {paper.wars.length === 0 ? <Quiet>{NO_WARS}</Quiet> : wars.slice(0, shown).map(([a, b]) => <p key={`${a}-${b}`} className={Math.min(distance(a), distance(b)) === 0 ? 'font-semibold' : ''}>{against(nameOf(a), nameOf(b))}</p>)}
            {shown < wars.length && <button type="button" onClick={() => setAllWars(true)} className="min-h-10 text-left text-[14px] italic underline">and {wars.length - shown} other {wars.length - shown === 1 ? 'war' : 'wars'}</button>}
          </Column>

          <Column title={LEADERS}>
            {paper.leaders.length === 0 ? (
              <Quiet>{NO_SCORES}</Quiet>
            ) : (
              paper.leaders.map((l) => (
                <div key={l.nation}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{nameOf(l.nation)}</span>
                    <span className="text-[13px] text-ink/75">{paper.teams ? `${l.total} points` : toGoal(l.total, SOLO_WIN)}</span>
                  </div>
                  <Progress share={l.share} />
                </div>
              ))
            )}
          </Column>

          <Column title={paper.teams ? 'Teams' : ALLIANCES}>
            {paper.alliances.length === 0 ? (
              <Quiet>{NO_ALLIANCES}</Quiet>
            ) : (
              paper.alliances.map((a) => (
                <div key={a.members.join('+')}>
                  <p>{names(a.members)}</p>
                  <p className="text-right text-[13px] text-ink/75">{toGoal(a.total, paper.teams ? teamLine(paper.teams) : ALLIANCE_WIN)}</p>
                  <Progress share={a.share} />
                </div>
              ))
            )}
          </Column>

          <Column title={RESOURCES}>
            <p>
              <span className="font-semibold">{RICHEST}</span>
              {paper.richest.length ? names(paper.richest) : '–'}
            </p>
            <p>
              <span className="font-semibold">{TOP_INCOME}</span>
              {paper.topIncome.length ? names(paper.topIncome) : '–'}
            </p>
          </Column>

          <Column title={MOVERS}>
            {paper.risers.length === 0 && paper.fallers.length === 0 && <Quiet>{NO_CHANGE}</Quiet>}
            {paper.risers.map((r) => (
              <p key={`r${r.nation}`}>
                <span className="text-good">▲</span> {nameOf(r.nation)} <span className="text-ink/70">+{points(r.change)}</span>
              </p>
            ))}
            {paper.fallers.map((f) => (
              <p key={`f${f.nation}`}>
                <span className="text-bad">▼</span> {nameOf(f.nation)} <span className="text-ink/70">{points(f.change)}</span>
              </p>
            ))}
          </Column>
        </div>
      </div>
    </>
  );
}

/** The daily paper as a paper front page in its desktop frame. */
export function Newspaper({ onClose, ...body }: NewspaperBodyProps & { onClose(): void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-[35] flex items-center justify-center bg-black/50 p-2 sm:p-4" onClick={onClose}>
      <article
        role="dialog"
        aria-label={`${masthead()}, ${paperDayText(body.paper.day)}`}
        onClick={(e) => e.stopPropagation()}
        className="wood-frame flex max-h-full w-[min(96vw,760px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-2xl"
      >
        <div className="paper flex min-h-0 flex-1 flex-col rounded-[2px] text-ink">
          <NewspaperBody
            {...body}
            trailing={
              <button type="button" onClick={onClose} aria-label={CLOSE_PAPER} className="flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10">
                <X className="h-5 w-5" aria-hidden />
              </button>
            }
          />
        </div>
      </article>
    </div>
  );
}
