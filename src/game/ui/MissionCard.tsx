// The player's secret mission: what it is, how far it has come and what it gives.
import { eraNow } from '../era';
import { Lock, Trophy } from 'lucide-react';
import { useRef } from 'react';
import { missionText } from '../../match/cards';
import { MISSION_POINTS, type NationView } from '../../sim';
import { useJump } from './jump';
import { Section } from './parts';

export function MissionCard({ view }: { view: NationView }) {
  const top = useRef<HTMLDivElement>(null);
  useJump(top, (to) => to === 'mission');
  if (!view.mission) return null;
  const { mission, has, needs, done } = view.mission, Icon = done ? Trophy : Lock;
  return (
    <div ref={top}><Section title="Secret mission" info="mission">
      <div className={`rounded-sm border px-3 py-2 font-body ${done ? 'border-amber-600 bg-lit' : 'border-ink/20 bg-parchment-light/60'}`}>
        <div className="flex items-center gap-2 text-[16px] font-semibold leading-tight">
          <Icon className="h-4 w-4 shrink-0 text-brass" aria-hidden />
          <span className="min-w-0 flex-1">{missionText(mission, (id) => view.provinces[id]?.name ?? '', eraNow())}</span>
          {!done && needs > 1 && <span className="shrink-0">{Math.min(has, needs)} of {needs}</span>}
        </div>
        {!done && needs > 1 && (
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/15" aria-hidden>
            <div className="h-full rounded-full bg-[#8fa84e]" style={{ width: `${Math.min(100, (has / needs) * 100)}%` }} />
          </div>
        )}
        <p className="copy mt-1 text-[13px] leading-snug text-ink/75">{done ? `Done: +${MISSION_POINTS} points` : has >= needs ? `Done when the day ends: +${MISSION_POINTS} points` : `Gives ${MISSION_POINTS} points. Nobody else knows.`}</p>
      </div>
    </Section></div>
  );
}
