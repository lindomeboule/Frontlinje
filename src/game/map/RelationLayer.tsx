import { memo } from 'react';
import { SIDE_COLOR, type MapMode, type Side } from './relations';

/**
 * Friend or foe over the nation colours. Land at war with you gets red pencil hatching and a red border, an ally's land a blue
 * wash and a blue border, your own land a thin gold edge; neutral land is left alone. In friends & foes mode the colours
 * themselves are the washes (see `provinceFills`), so only the borders are drawn.
 * Live SVG, memoised on the nation outlines and sides: it redraws when a border or a relation changes, or the zoom moves a bucket.
 */
export const RelationLayer = memo(function RelationLayer({
  shapes,
  sides,
  mode,
  kmPerPx,
}: {
  shapes: string[];
  sides: Side[];
  mode: MapMode;
  kmPerPx: number;
}) {
  const flat = mode === 'relations';
  // pencil lines a fixed distance apart on screen: the pattern is laid out in km at the present zoom
  const gap = 6 * kmPerPx;
  return (
    <g className="relations" pointerEvents="none">
      <defs>
        <pattern id="enemy-hatch" width={gap} height={gap} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={gap / 2} y1={0} x2={gap / 2} y2={gap} stroke="#a8362b" strokeWidth={1.3 * kmPerPx} strokeOpacity={0.7} />
        </pattern>
      </defs>
      {shapes.map((d, n) => {
        if (!d) return null;
        const side = sides[n];
        if (side === 'enemy')
          return (
            <g key={n}>
              {!flat && <path d={d} fill="url(#enemy-hatch)" />}
              <path d={d} fill="none" stroke={SIDE_COLOR.enemy} strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
            </g>
          );
        if (side === 'ally')
          return (
            <g key={n}>
              {!flat && <path d={d} fill={SIDE_COLOR.ally} fillOpacity={0.24} />}
              <path d={d} fill="none" stroke={SIDE_COLOR.ally} strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
            </g>
          );
        if (side === 'self') return <path key={n} d={d} fill="none" stroke={SIDE_COLOR.self} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />;
        return null;
      })}
    </g>
  );
});
