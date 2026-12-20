import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { World } from '../world/world';
import { outlineOf, svgPath, visibleLabels } from './mapModel';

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
}

const MAX_ZOOM = 16;
const MARGIN = 600; // km of sea around the land
const MIN_LABEL_PX = 10;

interface Label {
  nation: number;
  x: number;
  y: number;
  /** font size in km */
  size: number;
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
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const scaleRef = useRef(1);
  const [hover, setHover] = useState<{ province: number; x: number; y: number } | null>(null);

  const viewBox = [-MARGIN, -MARGIN, world.width + 2 * MARGIN, world.height + 2 * MARGIN];
  const provincePaths = useMemo(() => world.provinces.map((p) => svgPath(p.shape)), [world]);
  const landPath = useMemo(() => svgPath(world.land), [world]);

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
      // label at the area-weighted centre of the largest province's neighbourhood: the biggest province of the nation
      const total = ps.reduce((s, p) => s + p.areaKm2, 0);
      const main = ps.reduce((a, b) => (b.areaKm2 > a.areaKm2 ? b : a));
      const near = ps.filter((p) => Math.hypot(p.center[0] - main.center[0], p.center[1] - main.center[1]) < Math.sqrt(total) * 0.9);
      const w = near.reduce((s, p) => s + p.areaKm2, 0);
      const x = near.reduce((s, p) => s + p.center[0] * p.areaKm2, 0) / w;
      const y = near.reduce((s, p) => s + p.center[1] * p.areaKm2, 0) / w;
      out.push({ nation: id, x, y, size: Math.max(60, Math.min(520, Math.sqrt(w) * 0.16)) });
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

  const updateLabels = () => {
    const g = labelsRef.current;
    if (!g) return;
    const px = scaleRef.current / kmPerPx();
    const shown = visibleLabels(labels.map((l) => ({ ...l, text: world.nations[l.nation].name })), px, MIN_LABEL_PX);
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
      });
    zoomRef.current = z;
    select(svg).call(z).on('dblclick.zoom', null);
    updateLabels();
    const ro = new ResizeObserver(updateLabels);
    ro.observe(svg);
    return () => {
      ro.disconnect();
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
        aria-label="Världskarta"
        onPointerMove={(e) => {
          const p = provinceAt(e.target);
          if (p === null) setHover(null);
          else setHover({ province: p, x: e.clientX, y: e.clientY });
        }}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => onSelect(provinceAt(e.target))}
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
        </defs>
        <rect x={viewBox[0] - viewBox[2]} y={viewBox[1] - viewBox[3]} width={viewBox[2] * 3} height={viewBox[3] * 3} fill="url(#sea)" />
        <g ref={groupRef}>
          {/* a pale halo along the coasts, then a dark ink coastline */}
          <path d={landPath} fill="none" stroke="#e9d6a6" strokeOpacity={0.16} strokeWidth={70} strokeLinejoin="round" />
          <path d={landPath} fill="none" stroke="#e9d6a6" strokeOpacity={0.14} strokeWidth={28} strokeLinejoin="round" />
          <ProvinceLayer paths={provincePaths} owners={owners} colors={colors} />
          {enemies && (
            <g pointerEvents="none">
              {[...enemies].map((n) => nationShapes[n] && <path key={n} d={nationShapes[n]} fill="url(#war-hatch)" />)}
            </g>
          )}
          <g pointerEvents="none" fill="none" stroke="#21160d" strokeOpacity={0.85} strokeWidth={1.1} vectorEffect="non-scaling-stroke">
            {nationShapes.map((d, n) => d && <path key={n} d={d} vectorEffect="non-scaling-stroke" />)}
          </g>
          <path d={landPath} fill="none" stroke="#1a1209" strokeWidth={1.3} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          {player !== null && nationShapes[player] && (
            <path d={nationShapes[player]} fill="none" stroke="#f0c75e" strokeOpacity={0.85} strokeWidth={2} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          {hoverNation !== null && nationShapes[hoverNation] && (
            <path d={nationShapes[hoverNation]} fill="#e2b04f" fillOpacity={0.4} stroke="#f6d27a" strokeWidth={1.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          {selectedNation !== null && nationShapes[selectedNation] && (
            <path d={nationShapes[selectedNation]} fill="#f1d58a" fillOpacity={0.16} stroke="#f6d27a" strokeWidth={2.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          {selectedProvince !== null && (
            <path d={provincePaths[selectedProvince]} fill="none" stroke="#fff3cf" strokeWidth={1.6} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          )}
          <g ref={labelsRef} pointerEvents="none" className="font-display" textAnchor="middle" dominantBaseline="middle">
            {labels.map((l) => (
              <text
                key={l.nation}
                x={l.x}
                y={l.y}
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
                {names[l.nation].toUpperCase()}
              </text>
            ))}
          </g>
        </g>
      </svg>

      {/* vignette and paper grain: static, above the map, never in the zoomed group */}
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(8,5,2,0.55) 100%)' }} />
      <div className="paper-grain pointer-events-none absolute inset-0 opacity-[0.13]" />

      {hover && (
        <div
          className="pointer-events-none fixed z-30 max-w-[16rem] rounded-sm border border-amber-500/50 bg-parchment-light/95 px-3 py-1.5 font-body text-ink shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
          style={{ left: hover.x + 16, top: hover.y + 14 }}
        >
          <div className="font-display text-[15px] font-semibold leading-tight tracking-wide">{names[owners[hover.province]]}</div>
          {world.provinces[hover.province].name !== names[owners[hover.province]] ? (
            <div className="text-[14px] italic leading-snug text-ink/80">{world.provinces[hover.province].name}</div>
          ) : null}
          {description && <div className="text-[13px] leading-snug text-ink/75">{description}</div>}
        </div>
      )}

      <div className="absolute bottom-4 left-4 z-20 flex flex-col overflow-hidden rounded-sm border border-amber-500/40 bg-wood/90 shadow-lg">
        {[
          ['+', 'Zooma in', () => zoomBy(1.6)],
          ['−', 'Zooma ut', () => zoomBy(1 / 1.6)],
          ['⤢', 'Visa hela världen', zoomReset],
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
    </div>
  );
}
