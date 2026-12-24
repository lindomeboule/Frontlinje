// Signs that allies put on the map for each other: attack here, defend here, gather here.
import { MapPin, X } from 'lucide-react';
import { useState } from 'react';
import { circleKey, SIGN_KINDS, SIGN_NAME, type SignKind, type TalkLetter } from '../../match/talk';
import type { NationId, NationView, ProvinceId } from '../../sim';
import { joinNames } from '../../sim/names';

export const SIGN_COLOR: Record<SignKind, string> = { attack: '#a63c31', defend: '#2f5f8f', gather: '#8a6414' };

/** what the map shows of a sign */
export interface MapSign { province: ProvinceId; text: string; color: string }
export const mapSigns = (signs: readonly TalkLetter[], view: NationView): MapSign[] =>
  signs.flatMap((l) => (l.sign ? [{ province: l.sign.province, text: `${SIGN_NAME[l.sign.kind]} · ${l.from === view.me ? 'you' : view.nations[l.from]?.name ?? ''}`, color: SIGN_COLOR[l.sign.kind] }] : []));

export interface SignsHereProps {
  view: NationView;
  province: ProvinceId;
  circles: readonly NationId[][];
  signs: readonly TalkLetter[];
  onSet(circle: readonly NationId[], kind: SignKind): void;
  onTakeDown(id: number): void;
}

/** In a province's file: a sign for the allies, and those that stand here. */
export function SignsHere({ view, province, circles, signs, onSet, onTakeDown }: SignsHereProps) {
  const [key, setKey] = useState('');
  if (!circles.length) return null;
  const to = circles.find((c) => circleKey(c) === key) ?? circles[0], here = signs.filter((l) => l.sign?.province === province);
  const names = (c: readonly NationId[]) => joinNames(c.filter((n) => n !== view.me).map((n) => view.nations[n].name));
  return (
    <details className="rounded-sm border border-ink/20 bg-parchment-light/60 font-body" open={here.length > 0 || undefined}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-2.5 text-[15px] font-semibold"><MapPin className="h-4 w-4" aria-hidden /> Mark for your allies</summary>
      <div className="space-y-2 px-2.5 pb-2.5">
        {here.map((l) => (
          <p key={l.id} className="flex min-h-11 items-center gap-2 text-[15px]">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: SIGN_COLOR[l.sign!.kind] }} aria-hidden />
            <span className="flex-1">{SIGN_NAME[l.sign!.kind]} <span className="text-ink/70">· {l.from === view.me ? 'you' : view.nations[l.from]?.name}</span></span>
            {l.from === view.me && <button type="button" onClick={() => onTakeDown(l.id)} aria-label={`Take down: ${SIGN_NAME[l.sign!.kind]}`} title="Take it down" className="flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-4 w-4" aria-hidden /></button>}
          </p>
        ))}
        {circles.length > 1 && (
          <label className="block text-[15px]">Seen by
            <select value={circleKey(to)} onChange={(e) => setKey(e.target.value)} className="h-11 w-full rounded-sm border border-ink/30 bg-parchment-light px-2 text-[16px]">
              {circles.map((c) => <option key={circleKey(c)} value={circleKey(c)}>{names(c)}</option>)}
            </select>
          </label>
        )}
        <div className="grid grid-cols-3 gap-1.5">
          {SIGN_KINDS.map((k) => <button key={k} type="button" onClick={() => onSet(to, k)} className="min-h-11 rounded-sm px-1 text-[14px] font-semibold leading-tight text-amber-50" style={{ background: SIGN_COLOR[k] }}>{SIGN_NAME[k]}</button>)}
        </div>
        <p className="text-[13px] text-ink/70">{circles.length > 1 ? '' : `Seen by ${names(to)}. `}It stands for one game day. A new one of yours here takes its place.</p>
      </div>
    </details>
  );
}
