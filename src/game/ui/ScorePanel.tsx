import { Trophy, X } from 'lucide-react';
import { ALLIANCE_WIN, SCORE_PART_MAX, SOLO_WIN, type NationView } from '../../sim';
import { PART_NAMES, PARTS, rankGroups, rankNations, toGoal } from '../scoreText';

const pct = (value: number, of: number): string => `${Math.max(0, Math.min(100, (value * 100) / of))}%`;

function Bar({ value, of, tone = 'gold' }: { value: number; of: number; tone?: 'gold' | 'green' }) {
  const fill = tone === 'green' ? 'from-[#55602f] to-[#8c9a52]' : 'from-[#8a6a3a] to-[#c9a35d]';
  return (
    <div className="h-2.5 overflow-hidden rounded-full border border-ink/35 bg-[#cdb98d] shadow-inner">
      <div className={`h-full bg-gradient-to-r ${fill} transition-[width] duration-500`} style={{ width: pct(value, of) }} />
    </div>
  );
}

/** The scoreboard: the player's six parts, then every nation and alliance ranked. Public data only. */
export function ScorePanel({ view, onClose }: { view: NationView; onClose(): void }) {
  const mine = view.scores[view.me];
  const nations = rankNations(view.nations, view.scores);
  const groups = rankGroups(view.nations, view.scores);
  const nameOf = (id: number): string => (id === view.me ? `${view.nations[id]?.name ?? ''} (du)` : (view.nations[id]?.name ?? 'Okänt land'));
  const noScores = view.scores.length === 0;

  return (
    <aside aria-label="Poängtavla" className="absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] flex-col p-2 sm:p-3">
      <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
          <header className="flex items-start gap-3 border-b border-ink/20 px-4 pb-3 pt-4">
            <Trophy className="mt-1 h-7 w-7 shrink-0 text-[#7a5a1d]" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[26px] font-bold leading-[1.05] tracking-wide">Poängtavla</h2>
              <p className="font-body text-[15px] italic text-ink/75">
                Ensam vinner med {SOLO_WIN} poäng, en allians med {ALLIANCE_WIN}.
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Stäng" className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 font-body">
            {noScores && <p className="text-[15px] italic text-ink/75">Poängen räknas första gången när dagen är slut.</p>}

            <section className="space-y-2">
              <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">Ditt rike</h3>
              <div className="flex items-baseline justify-between text-[15px]">
                <span className="font-semibold">Totalt</span>
                <span>{toGoal(mine?.total ?? 0, SOLO_WIN)}</span>
              </div>
              <Bar value={mine?.total ?? 0} of={SOLO_WIN} tone="green" />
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
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">Länder</h3>
              <ol className="space-y-2">
                {nations.map((r, i) => {
                  const n = view.nations[r.nation];
                  return (
                    <li key={r.nation} className={r.nation === view.me ? 'rounded-sm bg-amber-200/40 px-1' : 'px-1'}>
                      <div className="flex items-center gap-2 text-[15px]">
                        <span className="w-6 text-right text-ink/60">{i + 1}.</span>
                        <span className="h-3 w-3 shrink-0 rounded-full border border-ink/50" style={{ background: n?.color }} aria-hidden />
                        <span className={`min-w-0 flex-1 truncate ${r.nation === view.me ? 'font-semibold' : ''}`}>
                          {nameOf(r.nation)}
                          {n?.isHuman && r.nation !== view.me && <span className="text-[13px] italic text-ink/60"> · spelare</span>}
                        </span>
                        <span className="text-[13px] text-ink/75">{toGoal(r.total, SOLO_WIN)}</span>
                      </div>
                      <div className="ml-8 mt-0.5">
                        <Bar value={r.total} of={SOLO_WIN} />
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            <section className="space-y-2">
              <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">Allianser</h3>
              {groups.length === 0 ? (
                <p className="text-[15px] italic text-ink/70">Inga allianser just nu.</p>
              ) : (
                <ol className="space-y-2">
                  {groups.map((g) => (
                    <li key={g.members.join('+')} className="px-1">
                      <div className="text-[15px]">{g.members.map(nameOf).join(' · ')}</div>
                      <div className="flex items-baseline justify-between text-[13px] text-ink/75">
                        <span className="italic">{g.hasPlayer ? '' : 'Kan inte vinna – ingen spelare'}</span>
                        <span>{toGoal(g.total, ALLIANCE_WIN)}</span>
                      </div>
                      <Bar value={g.total} of={ALLIANCE_WIN} />
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      </div>
    </aside>
  );
}
