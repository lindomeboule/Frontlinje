import { Trophy, X } from 'lucide-react';
import { ALLIANCE_WIN, SCORE_PART_MAX, SOLO_WIN, STEPS_PER_DAY, STEPS_PER_HOUR, TEAM_WIN_EACH, type NationView } from '../../sim';
import { leadersOf } from '../../sim/bounty';
import { teamLine } from '../../sim/teams';
import { UNKNOWN_NATION } from '../screenText';
import { inTime } from '../realTime';
import { InfoDot } from './InfoDot';
import { MissionCard } from './MissionCard';
import { PART_NAMES, PARTS, rankGroups, rankNations, rankTeams, toGoal, type ScorePart } from '../scoreText';

const YOU = '(you)';
const YOUR_NATION = 'Your nation';
const MISSION = 'Secret mission';
const BOUNTY = "The leader's land";
const LEADS = 'Leads';
const TEAMS = 'Teams';
const TOTAL = 'Total';
const NATIONS = 'Nations';
const PLAYER = ' · player';
const ALLIANCES = 'Alliances';
const NO_ALLIANCES = 'No alliances just now.';
const CANNOT_WIN = 'Cannot win – no player';
const SCOREBOARD = 'Scoreboard';
const CLOSE = 'Close';
const winLine = (teams?: 2 | 3): string => teams ? `A team wins with ${teamLine(teams)} points together.` : `A nation alone wins with ${SOLO_WIN} points, an alliance with ${ALLIANCE_WIN}.`;

const pct = (value: number, of: number): string => `${Math.max(0, Math.min(100, (value * 100) / of))}%`;

function Bar({ value, of, tone = 'gold' }: { value: number; of: number; tone?: 'gold' | 'green' }) {
  const fill = tone === 'green' ? 'from-[#55602f] to-[#8c9a52]' : 'from-[#8a6a3a] to-[#c9a35d]';
  return (
    <div className="h-2.5 overflow-hidden rounded-full border border-ink/35 bg-ink/15 shadow-inner">
      <div className={`h-full bg-gradient-to-r ${fill} transition-[width] duration-500`} style={{ width: pct(value, of) }} />
    </div>
  );
}

/** what gives points, in the words of what the player can do */
const GIVES: Record<ScorePart, string> = { land: 'provinces you hold', building: 'buildings, and their levels', army: 'units in your armies', morale: 'content provinces', economy: 'money and goods a day' };

/** Before the first points there is nothing to compare: how the game is won, instead of a list of noughts. */
function FirstDay({ view }: { view: NationView }) {
  const left = (STEPS_PER_DAY - (view.tick % STEPS_PER_DAY)) / STEPS_PER_HOUR;
  return (
    <section className="space-y-2 text-[16px] leading-snug">
      <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">How you win</h3>
      <p>{winLine(view.rules.teams)}{view.rules.lastDay ? ` If nobody has done it by day ${view.rules.lastDay}, whoever has come closest wins.` : ''}</p>
      <p>Every day these give points, at most {SCORE_PART_MAX} each:</p>
      <ul className="divide-y divide-ink/15">
        {PARTS.map((p) => <li key={p} className="flex gap-3 py-1"><b className="w-24 shrink-0">{PART_NAMES[p]}</b><span className="text-ink/85">{GIVES[p]}</span></li>)}
      </ul>
      <p className="rounded-sm bg-ink/10 px-3 py-2">The first points are counted in {inTime(left)}. Then you see how you stand against the others.</p>
    </section>
  );
}

/** The scoreboard content: the player's six parts, then every nation and alliance ranked. No frame. */
export function ScoreBody({ view }: { view: NationView }) {
  const mine = view.myScore;
  const nations = rankNations(view.nations, view.scores);
  const groups = rankGroups(view.nations, view.scores);
  const nameOf = (id: number): string => (id === view.me ? `${view.nations[id]?.name ?? ''} ${YOU}` : (view.nations[id]?.name ?? UNKNOWN_NATION));
  const leaders = leadersOf(view), size = view.rules.teams;
  // in a team nobody wins alone: a player's own bar is its part of what the team needs
  const line = size ? TEAM_WIN_EACH : SOLO_WIN;
  const points = (total: number) => (size ? `${total} points` : toGoal(total, SOLO_WIN));
  const noScores = view.scores.length === 0;

  return (
    <>
      {noScores && <FirstDay view={view} />}

      {size && (
        <section className="space-y-2">
          <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">{TEAMS}<InfoDot about="teams" /></h3>
          {rankTeams(view.nations, view.scores).map((t) => (
            <div key={t.team} className={view.nations[view.me]?.team === t.team ? 'rounded-sm bg-lit px-1' : 'px-1'}>
              <div className="flex items-baseline justify-between gap-2 text-[15px]"><b>Team {t.team}</b><span className="text-[13px] text-ink/75">{toGoal(t.total, teamLine(size))}</span></div>
              <div className="break-words text-[14px]">{t.members.map(nameOf).join(' · ')}</div>
              <Bar value={t.total} of={teamLine(size)} tone={view.nations[view.me]?.team === t.team ? 'green' : 'gold'} />
            </div>
          ))}
        </section>
      )}

      {!noScores && <><section className="space-y-2">
        <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">{YOUR_NATION}<InfoDot about="points" /></h3>
        <div className="flex items-baseline justify-between text-[15px]">
          <span className="font-semibold">{TOTAL}<InfoDot about="scoreParts" /></span>
          <span>{points(mine?.total ?? 0)}</span>
        </div>
        <Bar value={mine?.total ?? 0} of={line} tone="green" />
        <ul className="space-y-1.5 pt-1">
          {PARTS.map((part) => (
            <li key={part}>
              <div className="flex items-baseline justify-between text-[14px]">
                <span>{PART_NAMES[part]}</span>
                <span className="text-ink/75">
                  {mine?.[part] ?? 0} / {SCORE_PART_MAX}
                </span>
              </div>
              <Bar value={mine?.[part] ?? 0} of={SCORE_PART_MAX} />
            </li>
          ))}
          {mine?.mission !== undefined && (
            <li className="flex items-baseline justify-between text-[14px]"><span>{MISSION}</span><span className="text-ink/75">+{mine.mission}</span></li>
          )}
          {mine?.seats !== undefined && (
            <li className="flex items-baseline justify-between text-[14px]"><span>Seats of power</span><span className="text-ink/75">+{mine.seats}</span></li>
          )}
          {mine?.bounty !== undefined && (
            <li className="flex items-baseline justify-between text-[14px]"><span>{BOUNTY}</span><span className="text-ink/75">+{mine.bounty}</span></li>
          )}
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">{NATIONS}{leaders.length > 0 && <InfoDot about="leader" />}</h3>
        <ol className="space-y-2">
          {nations.map((r, i) => {
            const n = view.nations[r.nation];
            return (
              <li key={r.nation} className={r.nation === view.me ? 'rounded-sm bg-lit px-1' : 'px-1'}>
                <div className="flex items-center gap-2 text-[15px]">
                  <span className="w-6 text-right text-ink/60">{i + 1}.</span>
                  <span className="h-3 w-3 shrink-0 rounded-full border border-ink/50" style={{ background: n?.color }} aria-hidden />
                  <span className={`min-w-0 flex-1 truncate ${r.nation === view.me ? 'font-semibold' : ''}`}>
                    {nameOf(r.nation)}
                    {n?.isHuman && r.nation !== view.me && <span className="text-[13px] italic text-ink/60">{PLAYER}{n.team ? ` · team ${n.team}` : ''}</span>}
                    {leaders.includes(r.nation) && <span className="ml-1.5 rounded-sm bg-[#7a5a1d] px-1.5 py-px text-[13px] font-semibold text-amber-50">{LEADS}</span>}
                  </span>
                  <span className="text-[13px] text-ink/75">{points(r.total)}</span>
                </div>
                <div className="ml-8 mt-0.5">
                  <Bar value={r.total} of={line} />
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {!size && <section className="space-y-2">
        <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">{ALLIANCES}<InfoDot about="alliances" /></h3>
        {groups.length === 0 ? (
          <p className="text-[15px] italic text-ink/70">{NO_ALLIANCES}</p>
        ) : (
          <ol className="space-y-2">
            {groups.map((g) => (
              <li key={g.members.join('+')} className="px-1">
                <div className="break-words text-[15px]">{g.members.map(nameOf).join(' · ')}</div>
                <div className="flex items-baseline justify-between text-[13px] text-ink/75">
                  <span className="italic">{g.hasPlayer ? '' : CANNOT_WIN}</span>
                  <span>{toGoal(g.total, ALLIANCE_WIN)}</span>
                </div>
                <Bar value={g.total} of={ALLIANCE_WIN} />
              </li>
            ))}
          </ol>
        )}
      </section>}</>}
    </>
  );
}

/** The scoreboard in its desktop frame. Public data only. */
export function ScorePanel({ view, onClose }: { view: NationView; onClose(): void }) {
  return (
    <aside aria-label={SCOREBOARD} className="sized absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] flex-col p-2 sm:p-3">
      <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
          <header className="flex items-start gap-3 border-b border-ink/20 px-4 pb-3 pt-4">
            <Trophy className="mt-1 h-7 w-7 shrink-0 text-brass" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[26px] font-bold leading-[1.05] tracking-wide">{SCOREBOARD}</h2>
              <p className="font-body text-[15px] italic text-ink/75">
                {winLine(view.rules.teams)}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label={CLOSE} className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3 font-body">
            <MissionCard view={view} />
            <ScoreBody view={view} />
          </div>
        </div>
      </div>
    </aside>
  );
}
