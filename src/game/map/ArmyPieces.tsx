import { memo } from 'react';
import { UNIT_TYPES } from '../../sim/types';
import { spriteUrl, unitSprite } from '../art/sprites';
import { INK, PAPER } from '../art/palette';
import type { ArmyMarker } from '../mapModel';
import { pillLabel } from '../screenText';
import { legPath } from './roads';
import { badgeWidth, BADGE_H, BADGE_TOP_GAP, closeBoost, ETA_H, pieceX, PIECE_PX } from './marks';
import { SIDE_COLOR } from './relations';
import { lodFor, NAMES_FROM_KM_PER_PX } from './lod';

const dpr = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
const PENCIL = '#4a4742';

/** badge text: dark on the light fills, white on the blue and red ones */
const BADGE_TEXT: Record<ArmyMarker['side'], string> = { self: INK, neutral: INK, ally: '#ffffff', enemy: '#ffffff' };

/** the goal of an own or allied march: a small flag in the owner's colour, with the time left */
function Goal({ a, px }: { a: ArmyMarker; px: number }) {
  if (!a.goal) return null;
  return (
    <g transform={`translate(${a.goal[0]} ${a.goal[1]}) scale(${px})`} pointerEvents="none">
      <path d="M0 0V-17" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M0.5 -17L12 -13.2L0.5 -9.4Z" fill={a.color} stroke={INK} strokeWidth={1} strokeLinejoin="round" />
      <text x={15} y={-9.5} fontSize={10.5} fontWeight={700} fill={INK} stroke={PAPER} strokeWidth={3} strokeLinejoin="round" paintOrder="stroke" className="font-body">
        {a.eta ? `Goal · ${a.eta}` : 'Goal'}
      </text>
    </g>
  );
}

/** The route ahead of an own or allied army: a pencil line, dashed on tracks; the selected army's is lit instead (below). */
function PencilRoute({ a }: { a: ArmyMarker }) {
  if (!a.legs || !a.legs.length) return null;
  return (
    <g pointerEvents="none" fill="none" strokeLinecap="round">
      {a.legs.map((l, i) => {
        const d = legPath(l.a, l.b, l.track ? 'track' : 'road', l.from, i === 0 && l.from > 0 ? [a.x, a.y] : undefined);
        return (
          <g key={i}>
            <path d={d} stroke="#ffffff" strokeOpacity={0.55} strokeWidth={3.6} vectorEffect="non-scaling-stroke" />
            <path d={d} stroke={PENCIL} strokeOpacity={0.85} strokeWidth={1.5} strokeDasharray={l.track ? '5 4' : undefined} vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </g>
  );
}

/** The selected army's road ahead, lit: a main road solid, a track step dashed. */
function LitRoute({ a }: { a: ArmyMarker }) {
  if (!a.route || a.route.length < 2) return null;
  return (
    <g pointerEvents="none">
      {a.legs && a.legs.length ? (
        a.legs.map((l, i) => {
          const d = legPath(l.a, l.b, l.track ? 'track' : 'road', l.from, i === 0 && l.from > 0 ? [a.x, a.y] : undefined);
          return (
            <g key={i}>
              <path d={d} fill="none" stroke="#1a1209" strokeOpacity={0.7} strokeWidth={4.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              <path d={d} fill="none" stroke="#f6d27a" strokeWidth={2.4} strokeLinecap="round" strokeDasharray={l.track ? '6 4' : undefined} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })
      ) : (
        <>
          <polyline points={a.route.map((p) => p.join(',')).join(' ')} fill="none" stroke="#1a1209" strokeOpacity={0.7} strokeWidth={4.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <polyline points={a.route.map((p) => p.join(',')).join(' ')} fill="none" stroke="#f6d27a" strokeWidth={2.4} strokeDasharray="7 5" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </g>
  );
}

/**
 * Army pieces: a rendered figure standing on the map (no base), a small shield-shaped badge above it with the total or the size band,
 * and the badge colour says friend or foe. A fixed size on screen at any zoom: the group's own scale folds out the map's.
 * Own and allied marching armies also show their route and goal; everyone's show an arrow toward the next province.
 */
export const ArmyPieces = memo(function ArmyPieces({
  armies,
  k,
  selected,
  onClick,
  touch,
}: {
  armies: ArmyMarker[];
  /** screen pixels per map km */
  k: number;
  selected: number | null;
  onClick?(id: number): void;
  touch?: boolean;
}) {
  const px = 1 / k; // map km under one screen pixel
  const lod = lodFor(px);
  const lines = px <= NAMES_FROM_KM_PER_PX;
  const ratio = dpr();
  const boost = closeBoost(px);
  const S = PIECE_PX;
  // armies standing on the same spot fan out sideways, a piece wide each
  const spots = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const a of armies) {
    const key = a.anchor !== undefined ? 'p' + a.anchor : Math.round(a.x) + ',' + Math.round(a.y);
    spots.set(key, (spots.get(key) ?? 0) + 1);
  }
  return (
    <g className="armies">
      {armies.map((a) => (a.route ? <LitRoute key={'r' + a.id} a={a} /> : lines ? <PencilRoute key={'r' + a.id} a={a} /> : null))}
      {armies.map((a) => (a.goal ? <Goal key={'g' + a.id} a={a} px={px} /> : null))}
      {armies.map((a) => {
        const key = a.anchor !== undefined ? 'p' + a.anchor : Math.round(a.x) + ',' + Math.round(a.y);
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        const fan = pieceX(n, spots.get(key) ?? 1) * boost;
        const label = pillLabel(a.units, a.size);
        const bw = badgeWidth(label.length);
        const top = -S - BADGE_TOP_GAP; // badge top
        const sel = a.id === selected;
        const angle = a.marching ? (Math.atan2(a.marching[1] - a.y, a.marching[0] - a.x) * 180) / Math.PI : 0;
        // the split row is wide: it shows for the selected army, or when nothing else stands on the spot
        const split = lod.split && a.split && (sel || (spots.get(key) ?? 1) === 1) ? UNIT_TYPES.map((t) => a.split![t]).join(' · ') : null;
        return (
          <g
            key={a.id}
            data-army={a.id}
            transform={`translate(${a.x + fan * px} ${a.y}) scale(${px * boost})`}
            className="cursor-pointer"
            onClick={
              touch
                ? undefined // a tap is resolved by the map's TapTracker through data-army
                : (e) => {
                    e.stopPropagation();
                    onClick?.(a.id);
                  }
            }
          >
            <title>{a.title}</title>
            {/* an invisible hit area round the figure and its badge */}
            {touch && <rect x={-24} y={top - 6} width={48} height={S + 24} fill="transparent" pointerEvents="all" />}
            {/* a soft shadow to the lower right */}
            <ellipse cx={3} cy={-1} rx={S * 0.34} ry={S * 0.1} fill="#000" fillOpacity={0.3} />
            {a.marching && (
              <g transform={`rotate(${angle})`} pointerEvents="none">
                <path d="M16 0H34" stroke="#ffffff" strokeOpacity={0.7} strokeWidth={4} strokeLinecap="round" />
                <path d="M16 0H34M30 -4L35 0L30 4" fill="none" stroke={PENCIL} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
              </g>
            )}
            {sel && <ellipse cx={0} cy={-S * 0.45} rx={S * 0.62} ry={S * 0.62} fill="none" stroke="#fff3cf" strokeWidth={2.4} />}
            <image href={spriteUrl(unitSprite(a.far ? 'unknown' : a.lead), S, ratio)} x={-S / 2} y={-S} width={S} height={S} />
            {a.inBattle && <image href={spriteUrl('battle', S * 1.2, ratio)} x={-S * 0.6} y={-S * 1.15} width={S * 1.2} height={S * 1.2} pointerEvents="none" />}
            {/* the badge: a shield in the side colour with the owner's colour as its thin edge */}
            <path
              d={`M${-bw / 2} ${top}H${bw / 2}V${top + BADGE_H * 0.53}Q${bw / 2} ${top + BADGE_H * 0.78} 0 ${top + BADGE_H}Q${-bw / 2} ${top + BADGE_H * 0.78} ${-bw / 2} ${top + BADGE_H * 0.53}Z`}
              fill={SIDE_COLOR[a.side]}
              stroke={INK}
              strokeOpacity={0.55}
              strokeWidth={3.4}
              strokeLinejoin="round"
            />
            <path
              d={`M${-bw / 2} ${top}H${bw / 2}V${top + BADGE_H * 0.53}Q${bw / 2} ${top + BADGE_H * 0.78} 0 ${top + BADGE_H}Q${-bw / 2} ${top + BADGE_H * 0.78} ${-bw / 2} ${top + BADGE_H * 0.53}Z`}
              fill="none"
              stroke={a.color}
              strokeWidth={1.8}
              strokeLinejoin="round"
            />
            <text x={0} y={top + 8} textAnchor="middle" dominantBaseline="central" fontSize={11.5} fontWeight={700} fill={BADGE_TEXT[a.side]} className="font-body">
              {label}
            </text>
            {a.eta && (
              <g pointerEvents="none">
                <rect x={-(8 + a.eta.length * 5.6) / 2} y={top - 3 - ETA_H} width={8 + a.eta.length * 5.6} height={ETA_H} rx={3} fill={PAPER} fillOpacity={0.92} stroke={PENCIL} strokeWidth={0.8} />
                <text x={0} y={top - 3 - ETA_H / 2 + 0.5} textAnchor="middle" dominantBaseline="central" fontSize={9.5} fontWeight={700} fill={INK} className="font-body">
                  {a.eta}
                </text>
              </g>
            )}
            {split && (
              <text x={0} y={top - 3 - ETA_H - 4} textAnchor="middle" fontSize={10} fontWeight={700} fill={INK} stroke={PAPER} strokeWidth={3} strokeLinejoin="round" paintOrder="stroke" className="font-body">
                {split}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
});
