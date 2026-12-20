import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, zoomTransform, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { World } from '../world/world';
import { TapTracker } from './mobile/rules';
import { insideShapes, interiorPoints, labelAxis, outlineOf, svgPath, visibleLabels } from './mapModel';
import type { ArmySize } from '../sim';
import { MAP_LABEL, pillLabel, TRACK_TITLE, ZOOM_IN, ZOOM_OUT, ZOOM_RESET } from './screenText';
import { buildLines, legPath, roadCurve, trackCurve } from './map/roads';
import { trackNeighbours, type Leg } from './map/routeOrders';
import { RoadLayer } from './map/RoadLayer';
import { TownLayer, type Box } from './map/TownLayer';
import { nationCapitals as worldCapitals } from './map/towns';
import { zoomBucket } from './map/lod';

export interface WorldMapProps {
  world: World;
  /** owner nation of each province */
  owners: number[];
  /** colour of each nation */
  colors: string[];
  player: number | null;
  /** nations the player is at war with: drawn hatched */
  enemies?: ReadonlySet<number>;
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
  /** the capital province of each nation (defaults to the start capitals) */
  nationCapitals?: number[];
  /** desktop: a click on a track line leaving the selected army's province, with the province it leads to */
  onTrackClick?(to: number): void;
}

export interface ArmyMarker {
  id: number;
  x: number;
  y: number;
  color: string;
  units?: number;
  /** rough size, for a distant army whose units are not known */
  size?: ArmySize;
  stance: 'mine' | 'enemy' | 'ally' | 'neutral';
  inBattle: boolean;
  /** for the selected army: the road ahead, from where it is now */
  route?: [number, number][];
  /** the same road ahead step by step, so track steps can be drawn dashed (the selected own army only) */
  legs?: Leg[];
  /** the province its next new step starts from: set only when the army can be given a march order now */
  orderFrom?: number;
  title: string;
}

const STANCE_RIM: Record<ArmyMarker['stance'], string> = { mine: '#f0c75e', enemy: '#c0392b', ally: '#9fb35a', neutral: '#1a1209' };

/** Army pills: a little flag in the owner's colour and the number of units, the same size on screen at any zoom. */
const ArmyLayer = memo(function ArmyLayer({ armies, k, selected, onClick, touch }: { armies: ArmyMarker[]; k: number; selected: number | null; onClick?(id: number): void; touch?: boolean }) {
  const px = 1 / k; // km per screen pixel is folded into the group's own scale below
  const stack = new Map<string, number>();
  return (
    <g className="armies">
      {armies.map((a) =>
        a.route && a.route.length > 1 ? (
          <g key={'r' + a.id} pointerEvents="none">
            {a.legs && a.legs.length ? (
              // the road ahead along the drawn roads: a main road lit solid, a track step dashed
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
            {/* the goal: a ring of the same screen size at any zoom */}
            <circle cx={a.route[a.route.length - 1][0]} cy={a.route[a.route.length - 1][1]} r={7 * px} fill="none" stroke="#f6d27a" strokeWidth={2.4} vectorEffect="non-scaling-stroke" />
          </g>
        ) : null,
      )}
      {armies.map((a) => {
        const key = Math.round(a.x) + ',' + Math.round(a.y);
        const n = stack.get(key) ?? 0;
        stack.set(key, n + 1);
        const label = pillLabel(a.units, a.size);
        const w = 22 + label.length * 7.5;
        const sel = a.id === selected;
        return (
          <g
            key={a.id}
            data-army={a.id}
            transform={`translate(${a.x} ${a.y}) scale(${px}) translate(0 ${-n * (touch ? 44 : 22)})`}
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
            {/* touch: an invisible hit area of 22 screen px radius (the group is already scaled by 1/k) */}
            {touch && <circle r={22} fill="transparent" pointerEvents="all" />}
            {sel && <rect x={-w / 2 - 4} y={-14} width={w + 8} height={28} rx={5} fill="none" stroke="#fff3cf" strokeWidth={2} />}
            <rect x={-w / 2} y={-10} width={w} height={20} rx={3} fill="#15100b" fillOpacity={0.92} stroke={STANCE_RIM[a.stance]} strokeWidth={a.stance === 'neutral' ? 1 : 1.8} />
            <rect x={-w / 2 + 4} y={-6} width={13} height={12} fill={a.color} stroke="#000" strokeOpacity={0.6} strokeWidth={0.8} />
            <text x={-w / 2 + 21} y={0.5} dominantBaseline="middle" fontSize={13} fontWeight={700} fill="#fbeccb" className="font-body">
              {label}
            </text>
            {a.inBattle && <text x={w / 2 + 3} y={1} dominantBaseline="middle" fontSize={14} fill="#f3a28f">⚔</text>}
          </g>
        );
      })}
    </g>
  );
});

// 1400 provinces: a province is about 140 km across, so a phone needs to come much closer than the old map did
const MAX_ZOOM_DESKTOP = 20;
const MAX_ZOOM_TOUCH = 36;
const MARGIN = 600; // km of sea around the land
const MIN_LABEL_PX = 10;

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

/** Provinces as one memoised layer: a hover never re-renders 500 paths. */
const ProvinceLayer = memo(function ProvinceLayer({ paths, owners, colors }: { paths: string[]; owners: number[]; colors: string[] }) {
  return (
    <g className="provinces">
      {paths.map((d, id) => (
        <path key={id} data-p={id} d={d} fill={colors[owners[id]]} stroke="#2a1d12" strokeOpacity={0.28} strokeWidth={0.5} vectorEffect="non-scaling-stroke" />
      ))}
    </g>
  );
});

export function WorldMap(props: WorldMapProps) {
  const { world, owners, colors, player, enemies, selectedNation, selectedProvince, onSelect } = props;
  const names = props.nationNames ?? world.nations.map((n) => n.name);
  const MAX_ZOOM = props.touch ? MAX_ZOOM_TOUCH : MAX_ZOOM_DESKTOP;
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const scaleRef = useRef(1);
  const [hover, setHover] = useState<{ province: number; x: number; y: number } | null>(null);
  const [zoomK, setZoomK] = useState(1);
  const zoomFrame = useRef(0);
  // what is on screen, in map km with room round it: the towns draw only inside it
  const [cull, setCull] = useState<Box | null>(null);
  const cullRef = useRef<Box | null>(null);
  const [trackHover, setTrackHover] = useState<number | null>(null);
  const tracker = useRef<TapTracker | null>(null);
  const taps = () => (tracker.current ??= new TapTracker());
  // the svg's size: a resize re-renders, so the army pills get the right screen scale
  const [, setBox] = useState('');

  const viewBox = [-MARGIN, -MARGIN, world.width + 2 * MARGIN, world.height + 2 * MARGIN];
  const provincePaths = useMemo(() => world.provinces.map((p) => svgPath(p.shape)), [world]);
  const landPath = useMemo(() => svgPath(world.land), [world]);
  // roads, tracks and sea lines: three paths, redrawn only when the fog changes
  const lines = useMemo(() => buildLines(world, props.fogged), [world, props.fogged]);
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
    const r = svg.getBoundingClientRect();
    return Math.max(viewBox[2] / Math.max(1, r.width), viewBox[3] / Math.max(1, r.height));
  };

  // screen pixels per km at zoom 1, read once per render (the svg keeps its size while playing)
  const kmPerPxNow = () => 1 / kmPerPx();

  /** keep `cull` round what is on screen: it changes only when the view leaves it or has come much closer, so a pan does not redraw the towns every frame */
  const updateCull = (t: ZoomTransform) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const u = kmPerPx();
    const hw = ((r.width / 2) * u) / t.k, hh = ((r.height / 2) * u) / t.k;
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
        updateLabels();
        // the army pills keep their screen size: re-render them once per frame at most
        cancelAnimationFrame(zoomFrame.current);
        zoomFrame.current = requestAnimationFrame(() => {
          setZoomK(e.transform.k);
          updateCull(e.transform);
        });
      });
    zoomRef.current = z;
    select(svg).call(z).on('dblclick.zoom', null);
    updateLabels();
    const measure = () => {
      const r = svg.getBoundingClientRect();
      setBox(Math.round(r.width) + 'x' + Math.round(r.height));
    };
    measure(); // the first render had no svg to measure yet
    updateCull(zoomTransform(svg));
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      updateLabels();
      measure();
      updateCull(zoomTransform(svg));
    });
    ro?.observe(svg);
    window.addEventListener('resize', measure); // also covers browsers without ResizeObserver
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      select(svg).on('.zoom', null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);

  useEffect(updateLabels, [labels]);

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
  const kmNow = kmPerPx() / zoomK;
  const bucket = zoomBucket(kmNow);
  const orderFrom = props.armies?.find((m) => m.id === props.selectedArmy)?.orderFrom;
  const trackTargets = useMemo(() => (orderFrom === undefined ? [] : trackNeighbours(world, orderFrom)), [world, orderFrom]);

  const hoverNation = hover ? owners[hover.province] : null;
  const description = hover && props.describe ? props.describe(hover.province) : undefined;

  return (
    <div className="relative h-full w-full overflow-hidden bg-sea-deep select-none">
      <svg
        ref={svgRef}
        className="block h-full w-full cursor-grab active:cursor-grabbing"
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
        <defs>
          <radialGradient id="sea" cx="50%" cy="45%" r="70%">
            <stop offset="0%" stopColor="#2c4252" />
            <stop offset="65%" stopColor="#1d3040" />
            <stop offset="100%" stopColor="#101c26" />
          </radialGradient>
          <pattern id="war-hatch" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="60" height="60" fill="none" />
            <line x1="0" y1="0" x2="0" y2="60" stroke="#5a0f0c" strokeWidth="22" strokeOpacity="0.5" />
          </pattern>
          {/* painted relief: lit noise, laid over the nation colours as a multiply layer */}
          <filter id="relief" filterUnits="userSpaceOnUse" x={viewBox[0]} y={viewBox[1]} width={viewBox[2]} height={viewBox[3]} colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.0022" numOctaves={5} seed={7} result="noise" />
            <feDiffuseLighting in="noise" surfaceScale={9} diffuseConstant={1.05} lightingColor="#fff4dc" result="lit">
              <feDistantLight azimuth={225} elevation={42} />
            </feDiffuseLighting>
            <feComposite in="lit" in2="SourceGraphic" operator="in" />
          </filter>
        </defs>
        <rect x={viewBox[0] - viewBox[2]} y={viewBox[1] - viewBox[3]} width={viewBox[2] * 3} height={viewBox[3] * 3} fill="url(#sea)" />
        <g ref={groupRef}>
          {/* a pale halo along the coasts, then a dark ink coastline */}
          <path d={landPath} fill="none" stroke="#e9d6a6" strokeOpacity={0.16} strokeWidth={70} strokeLinejoin="round" />
          <path d={landPath} fill="none" stroke="#e9d6a6" strokeOpacity={0.14} strokeWidth={28} strokeLinejoin="round" />
          <ProvinceLayer paths={provincePaths} owners={owners} colors={colors} />
          <path d={landPath} fill="#fff" filter="url(#relief)" opacity={0.55} style={{ mixBlendMode: 'multiply' }} pointerEvents="none" />
          {enemies && (
            <g pointerEvents="none">
              {[...enemies].map((n) => nationShapes[n] && <path key={n} d={nationShapes[n]} fill="url(#war-hatch)" />)}
            </g>
          )}
          <g pointerEvents="none" fill="none" stroke="#21160d" strokeOpacity={0.85} strokeWidth={1.1} vectorEffect="non-scaling-stroke">
            {nationShapes.map((d, n) => d && <path key={n} d={d} vectorEffect="non-scaling-stroke" />)}
          </g>
          <path d={landPath} fill="none" stroke="#1a1209" strokeWidth={1.3} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          <RoadLayer lines={lines} world={kmNow >= 14} />
          {player !== null && nationShapes[player] && (
            <path d={nationShapes[player]} fill="none" stroke="#f0c75e" strokeOpacity={0.85} strokeWidth={2} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          {hoverNation !== null && nationShapes[hoverNation] && (
            <path d={nationShapes[hoverNation]} fill="#e2b04f" fillOpacity={0.4} stroke="#f6d27a" strokeWidth={1.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          {selectedNation !== null && nationShapes[selectedNation] && (
            <path d={nationShapes[selectedNation]} fill="#f1d58a" fillOpacity={0.16} stroke="#f6d27a" strokeWidth={2.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          {props.fogged && props.fogged.size > 0 && (
            <g pointerEvents="none" fill="#0d0905" fillOpacity={0.28}>
              {[...props.fogged].map((p) => <path key={p} d={provincePaths[p]} />)}
            </g>
          )}
          {selectedProvince !== null && (
            <path d={provincePaths[selectedProvince]} fill="none" stroke="#fff3cf" strokeWidth={1.6} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          <g ref={labelsRef} pointerEvents="none" className="font-display" textAnchor="middle" dominantBaseline="middle">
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
                stroke="#efe0b8"
                strokeOpacity={0.45}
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
          <TownLayer world={world} nationCaps={nationCaps} bucket={bucket} cull={cull} />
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
          {props.armies && <ArmyLayer armies={props.armies} k={zoomK * kmPerPxNow()} selected={props.selectedArmy ?? null} onClick={props.onArmyClick} touch={props.touch} />}
        </g>
      </svg>

      {/* vignette and paper grain: static, above the map, never in the zoomed group */}
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(8,5,2,0.55) 100%)' }} />
      <div className="paper-grain pointer-events-none absolute inset-0 opacity-[0.13]" />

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
