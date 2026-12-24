// How far a nation has come with a region: a bar, and what it gives when it is whole.
import { eraNow } from '../era';
import { dayEventEffect, dayEventTitle } from '../../match/cards';
import type { DayEventKind } from '../../sim';
import { InfoDot } from './InfoDot';
import { regionName } from '../../world/regions';

export interface RegionProgress {
  region: number;
  size: number;
  owned: number;
  /** percent more from every province of it once it is whole */
  percent: number;
  /** the name of the nation that holds all of it now, if any */
  holder: string | null;
  /** what has happened there today */
  today?: DayEventKind;
}

export function RegionRow({ r, mine, info = false }: { r: RegionProgress; mine: boolean; info?: boolean }) {
  const whole = r.owned === r.size;
  return (
    <div className={`rounded-sm border px-2.5 py-1.5 font-body ${whole ? 'border-amber-600 bg-lit' : 'border-ink/20 bg-parchment-light/60'}`}>
      <div className="flex items-baseline justify-between gap-2 leading-tight">
        <span className="min-w-0 truncate text-[15px] font-semibold">{regionName(r.region)}{info && <InfoDot about="regions" />}</span>
        <span className="shrink-0 text-[15px] font-bold">{r.owned} of {r.size}</span>
      </div>
      <div className="my-1 h-1.5 overflow-hidden rounded-full bg-ink/15" aria-hidden>
        <div className={`h-full rounded-full ${whole ? 'bg-amber-500' : 'bg-[#8fa84e]'}`} style={{ width: `${(r.owned / r.size) * 100}%` }} />
      </div>
      <div className="copy text-[13px] leading-snug text-ink/75">
        {whole ? `+${r.percent}% from every province here` : r.holder ? `${r.holder} holds all of it (+${r.percent}%)` : `${mine ? 'Own' : 'Whoever owns'} them all ${mine ? 'for' : 'gets'} +${r.percent}% here`}
      </div>
      {r.today && <p className="copy mt-1 border-t border-ink/15 pt-1 text-[13px] leading-snug"><b>{dayEventTitle({ kind: r.today, region: r.region }, eraNow())}.</b> {dayEventEffect(r.today, eraNow())}.</p>}
    </div>
  );
}
