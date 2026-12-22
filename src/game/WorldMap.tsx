import { useState } from 'react';
import { GlWorldMap } from './glmap/GlWorldMap';
import type { ArmyMarker } from './mapModel';
import type { WorldMapProps } from './map/worldMapProps';
import { SvgWorldMap } from './SvgWorldMap';

export type { ArmyMarker, WorldMapProps };

/** once the GPU map has failed on this page it is not tried again */
let failed = typeof WebGL2RenderingContext === 'undefined';

/** The world map: drawn by the GPU, or as SVG where that cannot be done. */
export function WorldMap(props: WorldMapProps) {
  const [svg, setSvg] = useState(failed);
  if (svg) return <SvgWorldMap {...props} />;
  return (
    <GlWorldMap
      {...props}
      onFail={() => {
        failed = true;
        setSvg(true);
      }}
    />
  );
}
