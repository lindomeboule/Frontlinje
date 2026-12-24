// A special place in a province's file: its sign, its name and what it gives.
import type { PlaceKind } from '../../sim/types';
import { PLACE_COLOR, PLACE_NAME, PLACE_SIGN, PLACE_TEXT } from '../places';
import { InfoDot } from './InfoDot';

export function PlaceSign({ kind, size }: { kind: PlaceKind; size: number }) {
  return (
    <svg viewBox="-32 -32 64 64" width={size} height={size} className="shrink-0" aria-hidden>
      <circle r="29" fill={PLACE_COLOR[kind]} stroke="#e8c26a" strokeWidth="5" />
      <path d={PLACE_SIGN[kind]} fill="#fff6dc" transform="scale(.86)" />
    </svg>
  );
}

export function PlaceRow({ kind }: { kind: PlaceKind }) {
  return (
    <div className="flex items-center gap-2.5 rounded-sm border border-amber-600 bg-lit px-2.5 py-1.5 font-body">
      <PlaceSign kind={kind} size={36} />
      <div className="min-w-0 leading-tight">
        <div className="text-[16px] font-semibold">{PLACE_NAME[kind]}<InfoDot about="places" /></div>
        <div className="copy text-[14px] text-ink/80">{PLACE_TEXT[kind]}</div>
      </div>
    </div>
  );
}
