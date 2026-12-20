import { memo } from 'react';
import { SIDE_COLOR, type MapMode, type Side } from './relations';

/** how strongly the land at war with you, or allied, is tinted */
const TINT = { enemy: 0.3, ally: 0.22 } as const;

/**
 * Friend or foe over the nation colours. Land at war with you gets a flat translucent red tint and a red border, an ally's land a blue
 * tint and border, your own land a thin gold edge; neutral land is left alone. In friends & foes mode the colours themselves are the
 * washes (see `provinceFills`), so only the borders are drawn.
 * It knows nothing of the zoom (no pattern to lay out in km), so a zoom step never redraws it: it changes only when a border
 * or a relation does.
 */
export const RelationLayer = memo(function RelationLayer({ shapes, sides, mode }: { shapes: string[]; sides: Side[]; mode: MapMode }) {
  const flat = mode === 'relations';
  return (
    <g className="relations" pointerEvents="none">
      {shapes.map((d, n) => {
        if (!d) return null;
        const side = sides[n];
        if (side === 'enemy' || side === 'ally')
          return (
            <g key={n}>
              {!flat && <path d={d} fill={SIDE_COLOR[side]} fillOpacity={TINT[side]} />}
              <path d={d} fill="none" stroke={SIDE_COLOR[side]} strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
            </g>
          );
        if (side === 'self') return <path key={n} d={d} fill="none" stroke={SIDE_COLOR.self} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />;
        return null;
      })}
    </g>
  );
});
