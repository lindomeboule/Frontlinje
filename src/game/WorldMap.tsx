import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, zoomTransform, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { World } from '../world/world';
import type { Terrain } from '../sim/types';
import { TapTracker } from './mobile/rules';
import { insideShapes, interiorPoints, labelAxis, outlineOf, svgPath, visibleLabels, type ArmyMarker } from './mapModel';
import { MAP_LABEL, TRACK_TITLE, ZOOM_IN, ZOOM_OUT, ZOOM_RESET } from './screenText';
import { buildLines, roadCurve, trackCurve } from './map/roads';
import { trackNeighbours } from './map/routeOrders';
import { ArmyPieces } from './map/ArmyPieces';
import { ProvinceMarks } from './map/ProvinceMarks';
import type { ProvinceMark } from './map/marks';
import { RelationLayer } from './map/RelationLayer';
import { MAP_MODE_LABEL, MAP_MODES, type MapMode, type Side } from './map/relations';
import { TownLayer, type Box } from './map/TownLayer';
import { nationCapitals as worldCapitals } from './map/towns';
import { kmPerPxOfBucket, zoomBucket } from './map/lod';
import { StaticCanvas, type StaticCanvasHandle } from './map/StaticCanvas';
import { roadLayerSpec, SEA_COLOR, staticLayerSpec } from './map/staticLayer';

export type { ArmyMarker };

export interface WorldMapProps {
  world: World;
  /** owner nation of each province */
  owners: number[];
  /** colour of each nation */
  colors: string[];
  player: number | null;
  /** how each nation stands to the player (friend or foe): hatching, washes and borders; the map modes need it */
  sides?: Side[];
  /** what every province shows by its capital: goods, buildings, construction */
  marks?: ProvinceMark[];
  /** the map mode, when the parent keeps it (otherwise the map does) */
  mapMode?: MapMode;
  onMapMode?(mode: MapMode): void;
  selectedNation: number | null;
  selectedProvince: number | null;
  /** names to show for each nation (defaults to the world's names) */
  nationNames?: string[];
  onSelect(province: number | null): void;
  /** extra text for the hover tooltip, under the names */
  describe?(province: number): string | undefined;
  /** a counter: when it changes the map flies to the player's land */
  focusPlayer?: number;
  /** a counter: when it changes the map flies to the selected army */
  focusArmy?: number;
  /** armies to draw, in map km */
  armies?: ArmyMarker[];
  selectedArmy?: number | null;
  onArmyClick?(id: number): void;
  /** touch screen: taps go through a TapTracker (pan and pinch stay with d3-zoom), no hover tooltip, no zoom buttons, bigger army hit areas */
  touch?: boolean;
  /** touch only: a tap on sea or outside land */
  onTapEmpty?(): void;
  /** provinces hidden from the player: drawn under a veil of fog */
  fogged?: ReadonlySet<number>;
  /** terrain of every province in this match (it picks the forest, mountain and hill decoration); without it there is none */
  terrain?: Terrain[];
  /** the capital province of each nation (defaults to the start capitals) */
  nationCapitals?: number[];
  /** tracks paved into roads (they are drawn as roads), lower id first */
  paved?: readonly (readonly [number, number])[];
  /** provinces with a harbour the player can see: it stands by the capital in the quay's place */
  harbours?: ReadonlySet<number>;
  /** provinces an order being aimed (sail, bombard, build road) can end on: lit with a gold wash and edge */
  candidates?: ReadonlySet<number>;
  /** desktop: a click on a track line leaving the selected army's province, with the province it leads to */
  onTrackClick?(to: number): void;
}

// 1400 provinces: a province is about 140 km across, so a phone needs to come much closer than the old map did
const MAX_ZOOM_DESKTOP = 20;
const MAX_ZOOM_TOUCH = 36;
const MARGIN = 600; // km of sea around the land
const MIN_LABEL_PX = 10;
const NO_PATHS: string[] = [];

interface Label {
  nation: number;
  x: number;
  y: number;
  /** font size in km */
  size: number;
  /** degrees, clockwise; the name is laid along a gentle arc this way */
  angle: number;
  /** length of the arc the name is centred on, km */
  span: number;
}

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
const NationLabels = memo(function NationLabels({ labels, names, gref }: { labels: Label[]; names: string[]; gref: RefObject<SVGGElement> }) {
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

export function WorldMap(props: WorldMapProps) {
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
  const lines = useMemo(() => buildLines(world, props.fogged, props.paved), [world, props.fogged, pavedKey]); // eslint-disable-line react-hooks/exhaustive-deps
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

  const labels = useMemo<Label[]>(() => {
    const out: Label[] = [];
    world.nations.forEach((_, id) => {
      const ps = world.provinces.filter((p) => owners[p.id] === id);
      if (!ps.length) return;
      // the name goes on the nation's largest piece of land joined by land links (not islands far away)
      const seen = new Set<number>();
      let main: typeof ps = [], mainArea = -1;
      for (const start of ps) {
        if (seen.has(start.id)) continue;
        const part: typeof ps = [];
        const stack = [start.id];
        seen.add(start.id);
        while (stack.length) {
          const p = world.provinces[stack.pop()!];
          part.push(p);
          for (const l of p.links)
            if (!l.sea && owners[l.to] === id && !seen.has(l.to)) (seen.add(l.to), stack.push(l.to));
        }
        const area = part.reduce((s, p) => s + p.areaKm2, 0);
        if (area > mainArea) (main = part), (mainArea = area);
      }
      // points spread over the land itself give its true middle, direction and spread
      // only the mainland: islands much smaller than the biggest piece (Svalbard, say) would drag the name off
      const ringArea = (r: [number, number][]) => {
        let v = 0;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) v += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
        return Math.abs(v) / 2;
      };
      const pieces = main.flatMap((p) => p.shape).map((poly) => ({ poly, area: ringArea(poly[0] as [number, number][]) }));
      const biggest = Math.max(...pieces.map((q) => q.area));
      const shapes = pieces.filter((q) => q.area >= biggest * 0.35).map((q) => q.poly);
      let pts = interiorPoints(shapes, Math.sqrt(mainArea) / 14);
      if (pts.length < 6) pts = shapes.flatMap((poly) => poly[0].map(([x, y]) => ({ x, y, w: 1 })));
      let ax = labelAxis(pts);
      // a crescent (Norway) lays its line across someone else's land: then name its biggest province instead
      const onOwnLand = (a: typeof ax) => {
        const r = (a.angle * Math.PI) / 180, half = a.sdMajor * 1.4;
        let hits = 0;
        for (let k = -4; k <= 4; k++) if (insideShapes(shapes, a.x + Math.cos(r) * half * (k / 4), a.y + Math.sin(r) * half * (k / 4))) hits++;
        return hits >= 7;
      };
      if (main.length > 1 && !onOwnLand(ax)) {
        const big = main.reduce((a, b) => (b.areaKm2 > a.areaKm2 ? b : a));
        const mainland = big.shape.reduce((p, q) => (ringArea(q[0] as [number, number][]) > ringArea(p[0] as [number, number][]) ? q : p));
        const own = interiorPoints([mainland], Math.sqrt(big.areaKm2) / 12);
        if (own.length >= 6) ax = labelAxis(own);
      }
      // a uniform strip of length L has spread L/√12; use a little less so the name stays inside
      const along = ax.sdMajor * 3.1, across = ax.sdMinor * 3.1;
      const elongated = ax.sdMajor > ax.sdMinor * 1.5;
      const chars = Math.max(3, names[id].length);
      const room = elongated ? along : Math.max(along, across) * 0.95;
      const angle = elongated && Math.abs(ax.angle) >= 6 ? ax.angle : 0;
      let size = Math.max(40, Math.min(600, (room * 0.85) / (chars * 0.84), (elongated ? across : room) * 0.5));
      // last check: the written name must lie on the nation's own land; shrink it until it does
      const own = main.flatMap((p) => p.shape);
      const fits = (sz: number) => {
        const r = (angle * Math.PI) / 180, half = (chars * sz * 0.84) / 2;
        let hits = 0;
        for (let k = -4; k <= 4; k++) if (insideShapes(own, ax.x + Math.cos(r) * half * (k / 4), ax.y + Math.sin(r) * half * (k / 4))) hits++;
        return hits >= 8;
      };
      for (let tries = 0; tries < 6 && size > 40 && !fits(size); tries++) size = Math.max(40, size * 0.8);
      out.push({ nation: id, x: ax.x, y: ax.y, size, angle, span: Math.max(room, chars * size * 0.9) * 1.15 });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, ownerKey]);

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
  useEffect(() => {
    if (props.focusPlayer === undefined || player === null || !zoomRef.current || !svgRef.current) return;
    const ps = world.provinces.filter((p) => owners[p.id] === player);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focusPlayer]);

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
    () => staticLayerSpec(world, owners, colors, { terrain: props.terrain, mode, sides: mode === 'relations' ? sides : undefined }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world, ownerKey, colorKey, mode, sideKey, props.terrain],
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
            // the tracks that leave the selected army: hover a neighbour or a line and both ways light up; a click on the track line is the order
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
                      onClick={(e) => {
                        e.stopPropagation();
                        setTrackHover(null);
                        props.onTrackClick?.(to);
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
        </g>
      </svg>

      {hover && (
        <div
          className="pointer-events-none fixed z-30 max-w-[16rem] rounded-[3px] border border-amber-500/70 bg-[#15100b]/95 px-3 py-2 font-body text-amber-50 shadow-[0_6px_18px_rgba(0,0,0,0.55),inset_0_0_0_1px_rgba(0,0,0,0.6)]"
          style={{ left: hover.x + 16, top: hover.y + 14 }}
        >
          <div className="font-display text-[15px] font-semibold leading-tight tracking-wide text-amber-200">{names[owners[hover.province]]}</div>
          {world.provinces[hover.province].name !== names[owners[hover.province]] ? (
            <div className="text-[14px] italic leading-snug text-amber-50/85">{world.provinces[hover.province].name}</div>
          ) : null}
          {description && <div className="text-[13px] leading-snug text-amber-50/70">{description}</div>}
        </div>
      )}

      {sides && !props.touch && (
        // on a phone the choice sits in the Map tab menu (MobileShell), clear of the sheet
        <div
          role="group"
          aria-label="Map mode"
          className="absolute bottom-4 left-[4.5rem] z-20 flex overflow-hidden rounded-sm border border-amber-500/40 bg-wood/90 shadow-lg"
        >
          {MAP_MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`h-11 px-3 font-display text-[14px] tracking-wide focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${mode === m ? 'bg-wood-light text-amber-100' : 'text-amber-100/70 hover:bg-wood-light'}`}
            >
              {MAP_MODE_LABEL[m]}
            </button>
          ))}
        </div>
      )}

      {!props.touch && (
        <div className="absolute bottom-4 left-4 z-20 flex flex-col overflow-hidden rounded-sm border border-amber-500/40 bg-wood/90 shadow-lg">
          {[
            ['+', ZOOM_IN, () => zoomBy(1.6)],
            ['−', ZOOM_OUT, () => zoomBy(1 / 1.6)],
            ['⤢', ZOOM_RESET, zoomReset],
          ].map(([label, title, fn]) => (
            <button
              key={title as string}
              type="button"
              title={title as string}
              aria-label={title as string}
              onClick={fn as () => void}
              className="h-11 w-11 font-display text-lg text-amber-100/90 hover:bg-wood-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {label as string}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
