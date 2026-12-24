// The world map as SVG over canvas: what a browser without WebGL2 gets (see WorldMap).
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, zoomTransform, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { World } from '../world/world';
import { TapTracker } from './mobile/rules';
import { outlineOf, svgPath, visibleLabels } from './mapModel';
import { MAP_LABEL, TRACK_TITLE } from './screenText';
import { MapModes, MapTip, ZoomButtons } from './map/MapChrome';
import { nationLabels, type NationLabel } from './map/nationLabels';
import type { WorldMapProps } from './map/worldMapProps';
import { buildLines, roadCurve, trackCurve } from './map/roads';
import { trackNeighbours } from './map/routeOrders';
import { ArmyPieces } from './map/ArmyPieces';
import { ProvinceMarks } from './map/ProvinceMarks';
import { RelationLayer } from './map/RelationLayer';
import type { MapMode } from './map/relations';
import { TownLayer, type Box } from './map/TownLayer';
import { nationCapitals as worldCapitals } from './map/towns';
import { kmPerPxOfBucket, zoomBucket } from './map/lod';
import { StaticCanvas, type StaticCanvasHandle } from './map/StaticCanvas';
import { roadLayerSpec, SEA_COLOR, staticLayerSpec } from './map/staticLayer';


// 1400 provinces: a province is about 140 km across, so a phone needs to come much closer than the old map did
const MAX_ZOOM_DESKTOP = 20;
const MAX_ZOOM_TOUCH = 36;
const MARGIN = 600; // km of sea around the land
const MIN_LABEL_PX = 10;
const NO_PATHS: string[] = [];


/** The provinces as one memoised layer of invisible shapes that take the pointer: the land itself is painted on the canvas under the svg. */
const ProvinceLayer = memo(function ProvinceLayer({ paths }: { paths: string[] }) {
  return (
    <g className="provinces">
      {paths.map((d, id) => (
        <path key={id} data-p={id} d={d} fill="transparent" />
      ))}
    </g>
  );
});

/** The nation names along gentle arcs: memoised, so a zoom step does not rebuild its hundreds of elements. */
const NationLabels = memo(function NationLabels({ labels, names, gref }: { labels: NationLabel[]; names: string[]; gref: RefObject<SVGGElement> }) {
  return (
    <g ref={gref} pointerEvents="none" className="map-names font-display" textAnchor="middle" dominantBaseline="middle">
      <defs>
        {labels.map((l) => {
          const h = l.span / 2, bend = l.span * 0.07;
          return (
            <path
              key={l.nation}
              id={`label-arc-${l.nation}`}
              transform={`translate(${l.x} ${l.y}) rotate(${l.angle})`}
              d={`M ${-h} ${bend * 0.5} Q 0 ${-bend * 1.5} ${h} ${bend * 0.5}`}
            />
          );
        })}
      </defs>
      {labels.map((l) => (
        <text
          key={l.nation}
          data-size={l.size}
          fontSize={l.size}
          letterSpacing={l.size * 0.12}
          fill="#1c1209"
          stroke="#ffffff"
          strokeOpacity={0.55}
          strokeWidth={l.size * 0.08}
          paintOrder="stroke"
          style={{ transition: 'opacity 200ms' }}
        >
          <textPath href={`#label-arc-${l.nation}`} startOffset="50%">
            {names[l.nation].toUpperCase()}
          </textPath>
        </text>
      ))}
    </g>
  );
});

export function SvgWorldMap(props: WorldMapProps) {
  const { world, owners, colors, player, selectedNation, selectedProvince, onSelect } = props;
  // the names as one stable array: the label layer is memoised on it
  const nameList = props.nationNames ?? world.nations.map((n) => n.name);
  const nameKey = nameList.join('|');
  const names = useMemo(() => nameList, [nameKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const MAX_ZOOM = props.touch ? MAX_ZOOM_TOUCH : MAX_ZOOM_DESKTOP;
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const scaleRef = useRef(1);
  const [hover, setHover] = useState<{ province: number; x: number; y: number } | null>(null);
  // the zoom in quarter-octave steps: the only part of the zoom that re-renders React (a frame moves the map's group and the canvas directly)
  const [bucket, setBucket] = useState(() => zoomBucket(40));
  const lastK = useRef(1);
  const textBack = useRef(0);
  const lastCatchUp = useRef(0);
  const canvasRef = useRef<StaticCanvasHandle>(null);
  const roadCanvasRef = useRef<StaticCanvasHandle>(null);
  // the svg's size, read when it changes only: a layout read on every zoom frame forces a style and layout pass over thousands of nodes
  const sizeRef = useRef({ w: 0, h: 0 });
  // what is on screen, in map km with room round it: the towns draw only inside it
  const [cull, setCull] = useState<Box | null>(null);
  const cullRef = useRef<Box | null>(null);
  const [trackHover, setTrackHover] = useState<number | null>(null);
  const [ownMode, setOwnMode] = useState<MapMode>('nations');
  const mode = props.mapMode ?? ownMode;
  const setMode = (m: MapMode) => (props.onMapMode ? props.onMapMode(m) : setOwnMode(m));
  const tracker = useRef<TapTracker | null>(null);
  const taps = () => (tracker.current ??= new TapTracker());
  // the svg's size: a resize re-renders, so the army pills get the right screen scale
  const [box, setBox] = useState('');

  const viewBox = [-MARGIN, -MARGIN, world.width + 2 * MARGIN, world.height + 2 * MARGIN];
  const provincePaths = useMemo(() => world.provinces.map((p) => svgPath(p.shape)), [world]);
  // the provinces an order can end on, as one path built once per set: a long sailing list is one element to repaint, not seventy
  const candidatePath = useMemo(() => (props.candidates ? [...props.candidates].map((p) => provincePaths[p] ?? '').join('') : ''), [props.candidates, provincePaths]);
  const landPath = useMemo(() => svgPath(world.land), [world]);
  // roads, tracks and sea lines: three paths, redrawn only when the fog changes
  const pavedKey = props.paved?.map((p) => p.join('-')).join(',') ?? '';
  const lines = useMemo(() => buildLines(world, undefined, props.paved), [world, pavedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const capKey = props.nationCapitals?.join(',');
  const nationCaps = useMemo(() => new Set(props.nationCapitals ?? worldCapitals(world)), [world, capKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // nation borders follow ownership; a nation that still holds exactly its start provinces uses the stored outline
  const ownerKey = owners.join(',');
  const nationShapes = useMemo(() => {
    const held: number[][] = world.nations.map(() => []);
    owners.forEach((o, p) => held[o]?.push(p));
    return held.map((ps, id) => {
      if (!ps.length) return '';
      const start = world.nations[id].provinces;
      const same = ps.length === start.length && ps.every((p, i) => p === start[i]);
      return svgPath(same ? world.nations[id].outline : outlineOf(world, ps));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, ownerKey]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const labels = useMemo(() => nationLabels(world, owners, names), [world, ownerKey]);

  /** km per screen pixel at zoom 1 */
  const kmPerPx = () => {
    const svg = svgRef.current;
    if (!svg) return 1;
    if (sizeRef.current.w === 0) {
      const r = svg.getBoundingClientRect();
      sizeRef.current = { w: r.width, h: r.height };
    }
    return Math.max(viewBox[2] / Math.max(1, sizeRef.current.w), viewBox[3] / Math.max(1, sizeRef.current.h));
  };

  /** the pieces' size on screen: km under one pixel, as a CSS variable on their group (a frame of zoom re-renders nothing) */
  const sizeArmies = () => {
    const g = svgRef.current?.querySelector<SVGGElement>('g.armies');
    if (g) g.style.setProperty('--army-px', String(kmPerPx() / scaleRef.current));
  };
  const syncBucket = () => setBucket(zoomBucket(kmPerPx() / scaleRef.current));

  /** keep `cull` round what is on screen: it changes only when the view leaves it or has come much closer, so a pan does not redraw the towns every frame */
  const updateCull = (t: ZoomTransform) => {
    const svg = svgRef.current;
    if (!svg) return;
    const u = kmPerPx();
    const hw = ((sizeRef.current.w / 2) * u) / t.k, hh = ((sizeRef.current.h / 2) * u) / t.k;
    const mx = (viewBox[0] + viewBox[2] / 2 - t.x) / t.k, my = (viewBox[1] + viewBox[3] / 2 - t.y) / t.k;
    const box = { x0: mx - hw, x1: mx + hw, y0: my - hh, y1: my + hh };
    const c = cullRef.current;
    const outside = !c || box.x0 < c.x0 || box.x1 > c.x1 || box.y0 < c.y0 || box.y1 > c.y1;
    const tooBig = !!c && (c.x1 - c.x0) > 4.5 * (box.x1 - box.x0);
    if (!outside && !tooBig) return;
    const next = { x0: box.x0 - hw * 0.4, x1: box.x1 + hw * 0.4, y0: box.y0 - hh * 0.4, y1: box.y1 + hh * 0.4 };
    cullRef.current = next;
    setCull(next);
  };

  // the zoom handler is bound once, so it reads the latest labels through this ref
  const labelData = useRef({ labels, names });
  labelData.current = { labels, names };

  const updateLabels = () => {
    const g = labelsRef.current;
    if (!g) return;
    const px = scaleRef.current / kmPerPx();
    const { labels, names } = labelData.current;
    const shown = visibleLabels(labels.map((l) => ({ ...l, text: names[l.nation] })), px, MIN_LABEL_PX);
    g.querySelectorAll<SVGTextElement>('text').forEach((t, i) => {
      const screen = Number(t.dataset.size) * px;
      t.style.opacity = !shown.has(i) ? '0' : screen > 70 ? '0.35' : '0.92';
    });
  };

  // zoom and pan
  useEffect(() => {
    const svg = svgRef.current!;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, MAX_ZOOM])
      .translateExtent([
        [viewBox[0], viewBox[1]],
        [viewBox[0] + viewBox[2], viewBox[1] + viewBox[3]],
      ])
      .on('zoom', (e) => {
        groupRef.current?.setAttribute('transform', e.transform.toString());
        scaleRef.current = e.transform.k;
        canvasRef.current?.follow(e.transform);
        roadCanvasRef.current?.follow(e.transform);
        sizeArmies();
        // a frame of a gesture moves what is drawn and nothing else. Svg text is laid out again whenever the scale changes, so the map's names
        // wait while it does (a pan keeps them); the towns, symbols and names follow the zoom once the gesture has settled, and every
        // half second of a long one
        const now = performance.now();
        if (e.transform.k !== lastK.current) {
          lastK.current = e.transform.k;
          if (props.touch) svg.classList.add('zooming'); // a desktop wheel step would only make them flicker
        }
        window.clearTimeout(textBack.current);
        textBack.current = window.setTimeout(() => catchUp(true), 150);
        if (now - lastCatchUp.current > 500) catchUp(false);
      });
    const catchUp = (settled: boolean) => {
      lastCatchUp.current = performance.now();
      const t = zoomTransform(svg);
      if (settled) {
        svg.classList.remove('zooming');
        updateLabels();
      }
      syncBucket();
      updateCull(t);
    };
    zoomRef.current = z;
    select(svg).call(z).on('dblclick.zoom', null);
    updateLabels();
    const measure = () => {
      const r = svg.getBoundingClientRect();
      sizeRef.current = { w: r.width, h: r.height };
      setBox(Math.round(r.width) + 'x' + Math.round(r.height));
      syncBucket();
      sizeArmies();
    };
    measure(); // the first render had no svg to measure yet
    updateCull(zoomTransform(svg));
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      measure();
      updateLabels();
      updateCull(zoomTransform(svg));
    });
    ro?.observe(svg);
    window.addEventListener('resize', measure); // also covers browsers without ResizeObserver
    return () => {
      ro?.disconnect();
      window.clearTimeout(textBack.current);
      window.removeEventListener('resize', measure);
      select(svg).on('.zoom', null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);

  useEffect(updateLabels, [labels]);
  // a freshly drawn group of armies gets its size at once, before the first paint
  useLayoutEffect(sizeArmies, [!!props.armies, bucket]); // eslint-disable-line react-hooks/exhaustive-deps

  // fly to the player's land
  const flyToLand = (ps: typeof world.provinces) => {
    if (!zoomRef.current || !svgRef.current) return;
    if (!ps.length) return;
    const xs = ps.flatMap((p) => p.shape.flatMap((poly) => poly[0].map((v) => v[0])));
    const ys = ps.flatMap((p) => p.shape.flatMap((poly) => poly[0].map((v) => v[1])));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.max(1, Math.min(MAX_ZOOM * 0.6, 0.45 * Math.min(viewBox[2] / (x1 - x0 + 1), viewBox[3] / (y1 - y0 + 1))));
    const cx = viewBox[0] + viewBox[2] / 2, cy = viewBox[1] + viewBox[3] / 2;
    const t = zoomIdentity.translate(cx, cy).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const sel = select(svgRef.current);
    (reduce ? sel : sel.transition().duration(900)).call(zoomRef.current.transform as never, t);
  };
  useEffect(() => {
    if (props.focusPlayer !== undefined && player !== null) flyToLand(world.provinces.filter((p) => owners[p.id] === player));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focusPlayer]);
  useEffect(() => {
    const place = props.place;
    if (place) flyToLand(world.provinces.filter((p) => (place.country ? owners[p.id] === owners[place.province] : p.id === place.province)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.place]);

  // fly to the selected army, keeping the zoom if it is already close enough
  useEffect(() => {
    if (props.focusArmy === undefined || !zoomRef.current || !svgRef.current) return;
    const a = props.armies?.find((m) => m.id === props.selectedArmy);
    if (!a) return;
    const k = Math.max(zoomTransform(svgRef.current).k, Math.min(4, MAX_ZOOM * 0.6));
    const cx = viewBox[0] + viewBox[2] / 2, cy = viewBox[1] + viewBox[3] / 2;
    const t = zoomIdentity.translate(cx, cy).scale(k).translate(-a.x, -a.y);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const sel = select(svgRef.current);
    (reduce ? sel : sel.transition().duration(700)).call(zoomRef.current.transform as never, t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focusArmy]);

  const zoomBy = (f: number) => {
    if (!svgRef.current || !zoomRef.current) return;
    select(svgRef.current).transition().duration(300).call(zoomRef.current.scaleBy as never, f);
  };
  const zoomReset = () => {
    if (!svgRef.current || !zoomRef.current) return;
    select(svgRef.current).transition().duration(500).call(zoomRef.current.transform as never, zoomIdentity);
  };

  const provinceAt = (target: EventTarget | null): number | null => {
    const p = (target as SVGElement | null)?.getAttribute?.('data-p');
    return p === null || p === undefined ? null : Number(p);
  };

  const armyAt = (target: EventTarget | null): number | null => {
    const g = (target as Element | null)?.closest?.('[data-army]');
    const id = g?.getAttribute('data-army');
    return id === null || id === undefined ? null : Number(id);
  };

  // how close the view is: km on the map under one screen pixel
  const kmNow = kmPerPxOfBucket(bucket);
  const sides = props.sides;
  // pieces standing on a province share a row there; its marks make room
  const armyCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const a of props.armies ?? []) if (a.anchor !== undefined) m.set(a.anchor, (m.get(a.anchor) ?? 0) + 1);
    return m;
  }, [props.armies]);
  // what the canvas under the map shows: it follows owners, colours, the mode and the terrain, and nothing of the view
  const roadSpec = useMemo(() => roadLayerSpec(lines), [lines]);
  const colorKey = colors.join(',');
  const sideKey = mode === 'relations' ? (sides ?? []).join(',') : '';
  const spec = useMemo(
    () => staticLayerSpec(world, owners, colors, { mode, sides: mode === 'relations' ? sides : undefined }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world, ownerKey, colorKey, mode, sideKey],
  );
  const orderFrom = props.armies?.find((m) => m.id === props.selectedArmy)?.orderFrom;
  const trackTargets = useMemo(() => (orderFrom === undefined ? [] : trackNeighbours(world, orderFrom)), [world, orderFrom]);

  const hoverNation = hover ? owners[hover.province] : null;
  const description = hover && props.describe ? props.describe(hover.province) : undefined;

  return (
    <div className="relative h-full w-full overflow-hidden select-none" style={{ background: SEA_COLOR }}>
      <StaticCanvas ref={canvasRef} world={world} spec={spec} provincePaths={provincePaths} nationPaths={nationShapes} landPath={landPath} viewBox={viewBox} svg={svgRef.current} size={sizeRef} sizeKey={box} background={SEA_COLOR} />
      <StaticCanvas ref={roadCanvasRef} world={world} spec={roadSpec} provincePaths={NO_PATHS} nationPaths={NO_PATHS} landPath="" viewBox={viewBox} svg={svgRef.current} size={sizeRef} sizeKey={box} maxDpr={1} />
      <svg
        ref={svgRef}
        className="relative block h-full w-full cursor-grab active:cursor-grabbing"
        viewBox={viewBox.join(' ')}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        style={props.touch ? { touchAction: 'none' } : undefined}
        aria-label={MAP_LABEL}
        onPointerDown={props.touch ? (e) => taps().down(e.pointerId, e.clientX, e.clientY) : undefined}
        onPointerCancel={props.touch ? () => taps().cancel() : undefined}
        // a release outside the svg or a lost capture would leave a dangling pointer: forget it
        onLostPointerCapture={props.touch ? () => taps().cancel() : undefined}
        onPointerUp={
          props.touch
            ? (e) => {
                if (!taps().up(e.pointerId, e.clientX, e.clientY)) return;
                const army = armyAt(e.target);
                if (army !== null) return props.onArmyClick?.(army);
                const p = provinceAt(e.target);
                if (p !== null) return onSelect(p);
                if (props.onTapEmpty) props.onTapEmpty();
                else onSelect(null);
              }
            : undefined
        }
        onPointerMove={(e) => {
          if (props.touch) return taps().move(e.pointerId, e.clientX, e.clientY);
          const p = provinceAt(e.target);
          if (p === null) setHover(null);
          else setHover({ province: p, x: e.clientX, y: e.clientY });
        }}
        onPointerLeave={props.touch ? () => taps().cancel() : () => setHover(null)}
        onClick={props.touch ? undefined : (e) => onSelect(provinceAt(e.target))}
        onContextMenu={(e) => {
          e.preventDefault();
          if (props.touch) return;
          const army = armyAt(e.target), p = provinceAt(e.target);
          if (army !== null) props.onOrder?.({ army });
          else if (p !== null) props.onOrder?.({ province: p });
        }}
      >
        <g ref={groupRef}>
          <ProvinceLayer paths={provincePaths} />
          {sides && <RelationLayer shapes={nationShapes} sides={sides} mode={mode} />}
          {hoverNation !== null && nationShapes[hoverNation] && (
            <path d={nationShapes[hoverNation]} fill="#e2b04f" fillOpacity={0.4} stroke="#f6d27a" strokeWidth={1.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          {selectedNation !== null && nationShapes[selectedNation] && (
            <path d={nationShapes[selectedNation]} fill="#f1d58a" fillOpacity={0.16} stroke="#f6d27a" strokeWidth={2.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          {props.fogged && props.fogged.size > 0 && (
            <g pointerEvents="none" fill="#4a5963" fillOpacity={0.22}>
              {[...props.fogged].map((p) => <path key={p} d={provincePaths[p]} />)}
            </g>
          )}
          {candidatePath !== '' && (
            <path d={candidatePath} pointerEvents="none" fill="#f6d27a" fillOpacity={0.4} stroke="#b8860b" strokeWidth={2} vectorEffect="non-scaling-stroke" data-candidates="" />
          )}
          {selectedProvince !== null && (
            <path d={provincePaths[selectedProvince]} fill="none" stroke="#3a2f22" strokeWidth={1.8} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          <NationLabels labels={labels} names={names} gref={labelsRef} />
          <TownLayer world={world} nationCaps={nationCaps} bucket={bucket} cull={cull} touch={props.touch} harbours={props.harbours} />
          {trackTargets.length > 0 && !props.touch && (
            // the tracks that leave the selected army: hover a neighbour or a line and both ways light up; the right button on the track line is the order
            <g>
              {trackTargets.map((to) => {
                const a = world.provinces[orderFrom!].center, b = world.provinces[to].center;
                const lit = trackHover === to || hover?.province === to;
                return (
                  <g key={to}>
                    {lit && (
                      <g pointerEvents="none" fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke">
                        <path d={roadCurve(a, b)} stroke="#f6d27a" strokeWidth={3} strokeOpacity={0.95} vectorEffect="non-scaling-stroke" />
                        <path d={trackCurve(a, b)} stroke="#f6d27a" strokeWidth={3} strokeOpacity={0.95} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
                      </g>
                    )}
                    <path
                      d={trackCurve(a, b)}
                      data-track={to}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      vectorEffect="non-scaling-stroke"
                      pointerEvents="stroke"
                      className="cursor-pointer"
                      onPointerEnter={() => setTrackHover(to)}
                      onPointerLeave={() => setTrackHover((h) => (h === to ? null : h))}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setTrackHover(null);
                        props.onOrder?.({ track: to });
                      }}
                    >
                      <title>{TRACK_TITLE}</title>
                    </path>
                  </g>
                );
              })}
            </g>
          )}
          {props.marks && <ProvinceMarks marks={props.marks} bucket={bucket} cull={cull} mode={mode} armyCounts={armyCounts} />}
          {props.armies && <ArmyPieces armies={props.armies} bucket={bucket} selected={props.selectedArmy ?? null} onClick={props.onArmyClick} touch={props.touch} />}
          {props.signs?.map((s, i) => {
            const [x, y] = world.provinces[s.province].center, above = props.signs!.slice(0, i).filter((o) => o.province === s.province).length;
            return (
              <g key={i} style={{ transform: `translate(${x}px, ${y}px) scale(var(--army-px, 1)) translate(12px, ${-above * 20}px)` }} pointerEvents="none">
                <path d="M0 0V-17" stroke="#2a2118" strokeWidth={1.8} strokeLinecap="round" />
                <path d="M0.5 -17L12 -13.2L0.5 -9.4Z" fill={s.color} stroke="#2a2118" strokeWidth={1} strokeLinejoin="round" />
                <text x={15} y={-9.5} fontSize={11} fontWeight={700} fill="#2a2118" stroke="#f3e6c8" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke" className="font-body">{s.text}</text>
              </g>
            );
          })}
        </g>
      </svg>

      {hover && <MapTip x={hover.x} y={hover.y} title={names[owners[hover.province]]} name={world.provinces[hover.province].name} text={description} />}
      {sides && !props.touch && <MapModes mode={mode} onMode={setMode} />}
      {!props.touch && <ZoomButtons right={!props.sides} onZoom={zoomBy} onReset={zoomReset} />}
    </div>
  );
}
