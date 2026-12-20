import { memo } from 'react';
import type { Lines } from './roads';

/**
 * Ink roads, thin dashed tracks and dashed blue sea lines: three paths in all, however many links the world has.
 * They are drawn from the map's own data and say nothing about armies, so a track with a hidden army shows nothing of it.
 * At world zoom only the roads show, lightly; tracks come in from middle zoom.
 */
export const RoadLayer = memo(function RoadLayer({ lines, world }: { lines: Lines; /** the whole world in view */ world: boolean }) {
  return (
    <g className="roads" pointerEvents="none" fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke">
      {lines.sea && <path d={lines.sea} stroke="#b4d8e2" strokeOpacity={0.75} strokeWidth={1.1} strokeDasharray="7 5" vectorEffect="non-scaling-stroke" />}
      {lines.roads && <path d={lines.roads} stroke="#4f3217" strokeOpacity={world ? 0.4 : 0.78} strokeWidth={world ? 0.8 : 1.3} vectorEffect="non-scaling-stroke" />}
      {!world && lines.tracks && <path d={lines.tracks} stroke="#6b5334" strokeOpacity={0.85} strokeWidth={0.9} strokeDasharray="3.5 3" vectorEffect="non-scaling-stroke" />}
    </g>
  );
});
