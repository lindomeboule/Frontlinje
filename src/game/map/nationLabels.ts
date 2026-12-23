// Where each nation's name lies on the map: along the largest piece of its land, as large as fits. Pure; both maps use it.
import type { World } from '../../world/world';
import { insideShapes, interiorPoints, labelAxis } from '../mapModel';

/** what stands at a capital, in px from its point: the flag and an army with its plate above, the city's name below */
const CAPITAL_BOX = { x0: -46, x1: 58, y0: -70, y1: 22 };
/** px a km: the flags come in at 0.19, and most play is done from here on */
const PLAY_ZOOM = 0.3;
/** past this the names have faded anyway */
const CLOSEST_ZOOM = 1.4;


export interface NationLabel {
  nation: number;
  x: number;
  y: number;
  /** font size in km */
  size: number;
  /** degrees, clockwise; the name is laid along a gentle arc this way */
  angle: number;
  /** length of the arc the name is centred on, km */
  span: number;
  /** px a km from which the capital's flag and name no longer lie on it; missing: they never do */
  clearFrom?: number;
  /** where it goes once the flags have come in, when that is another place: the first is then only for the far view */
  near?: { x: number; y: number; size: number; angle: number; span: number };
}

const REGION_REACH_KM = 2600;

/** The names of the regions: straight, in the middle of each one's land and as large as it is wide. They may cross the water between its countries. */
export function regionLabels(world: World, regionOf: readonly number[], names: readonly string[]): NationLabel[] {
  return names.flatMap((name, region) => {
    let area = 0, x = 0, y = 0;
    const land = world.provinces.filter((p) => regionOf[p.id] === region);
    if (!land.length) return []; // a region of another map, or one that lies only partly on this one
    const far = (a: (typeof land)[number], b: (typeof land)[number]) => Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]);
    const middle = land.reduce((best, p) => (land.reduce((s, q) => s + far(p, q), 0) < land.reduce((s, q) => s + far(best, q), 0) ? p : best));
    for (const p of land) {
      // land over the ocean (French Guiana) does not pull the name out to sea
      if (far(p, middle) > REGION_REACH_KM) continue;
      area += p.areaKm2;
      x += p.center[0] * p.areaKm2;
      y += p.center[1] * p.areaKm2;
    }
    const size = Math.max(42, Math.min(330, (Math.sqrt(area) * 1.3) / (name.length * 0.84)));
    return [{ nation: region, x: x / area, y: y / area, size, angle: 0, span: name.length * size }];
  });
}

interface Spot { x: number; y: number; angle: number; size: number }

/** whether a name written there would touch what stands at one of the capitals, seen at `zoom` px a km */
function touches(s: Spot, length: number, capitals: readonly (readonly [number, number])[], zoom: number): boolean {
  const r = (s.angle * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), half = (length * s.size * 0.84) / 2;
  for (let k = -8; k <= 8; k++)
    for (const side of [-0.45, 0, 0.45]) {
      const u = (half * k) / 8, v = side * s.size;
      for (const [cx, cy] of capitals) {
        const px = (s.x + u * cos - v * sin - cx) * zoom, py = (s.y + u * sin + v * cos - cy) * zoom;
        if (px > CAPITAL_BOX.x0 && px < CAPITAL_BOX.x1 && py > CAPITAL_BOX.y0 && py < CAPITAL_BOX.y1) return true;
      }
    }
  return false;
}

/**
 * Moves a name off the capitals, its own and those of the neighbours: the largest place on its own land that is free, preferring one that reads straight and lies near the
 * middle. Where there is none it stays, and waits until the view is close enough (`clearFrom`).
 */
function besideCapital(first: Spot, length: number, land: { x: number; y: number }[], step: number, axis: number, all: readonly (readonly [number, number])[]): Spot & { clearFrom?: number } {
  const far = Math.sqrt(land.length) * step * 1.6 + 90 / PLAY_ZOOM, capital = all.filter(([x, y]) => Math.hypot(x - first.x, y - first.y) < far);
  if (!touches(first, length, capital, PLAY_ZOOM)) return first;
  const cell = (x: number, y: number) => Math.round(x / step) * 100003 + Math.round(y / step);
  const own = new Set(land.map((p) => cell(p.x, p.y)));
  const onLand = (s: Spot) => {
    const r = (s.angle * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), half = (length * s.size * 0.86) / 2;
    let miss = 0;
    for (let k = -4; k <= 4; k++)
      for (const side of [-0.36, 0.36]) {
        const u = (half * k) / 4, v = side * s.size;
        if (!own.has(cell(s.x + u * cos - v * sin, s.y + u * sin + v * cos)) && ++miss > 1) return false;
      }
    return true;
  };
  const reach = Math.sqrt(land.length) * step;
  let best: Spot | null = null, worth = 0;
  for (const angle of new Set([first.angle, axis, 0]))
    for (const share of [1, 0.85, 0.72, 0.6, 0.5]) {
      const size = first.size * share;
      if (size < 40) break;
      for (const p of land) {
        // a name on its side is harder to read, and one far from the middle harder to connect with the country
        const value = size * (Math.abs(angle) > 50 ? 0.72 : 1) * (1 - 0.35 * Math.min(1, Math.hypot(p.x - first.x, p.y - first.y) / reach));
        if (value <= worth) continue;
        const s = { x: p.x, y: p.y, angle, size };
        if (onLand(s) && !touches(s, length, capital, PLAY_ZOOM)) (best = s), (worth = value);
      }
    }
  if (best) return best;
  let zoom = PLAY_ZOOM;
  while (zoom < CLOSEST_ZOOM && touches(first, length, capital, zoom)) zoom *= 1.15;
  return { ...first, clearFrom: zoom };
}

/** `capitals`: the province with each nation's capital, or -1; the names keep clear of what stands there */
export function nationLabels(world: World, owners: readonly number[], names: readonly string[], capitals: readonly number[] = []): NationLabel[] {
  const out: NationLabel[] = [];
  const flags = capitals.filter((c, id) => c >= 0 && owners.includes(id)).map((c) => world.provinces[c].center as [number, number]);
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
    const onBiggest = () => {
      const big = main.reduce((a, b) => (b.areaKm2 > a.areaKm2 ? b : a));
      const mainland = big.shape.reduce((p, q) => (ringArea(q[0] as [number, number][]) > ringArea(p[0] as [number, number][]) ? q : p));
      const own = interiorPoints([mainland], Math.sqrt(big.areaKm2) / 12);
      return own.length >= 6 ? labelAxis(own) : ax;
    };
    if (main.length > 1 && !onOwnLand(ax)) ax = onBiggest();
    /** how large the name can be written along the axis, and whether it then lies on the nation's own land */
    const write = () => {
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
      return { angle, size, room, chars, ok: fits(size) };
    };
    let w = write();
    if (!w.ok && main.length > 1) {
      const first = { ax, w };
      ax = onBiggest();
      w = write();
      if (!w.ok) ({ ax, w } = first);
    }
    const { angle, size, room, chars } = w;
    const first: Spot = { x: ax.x, y: ax.y, size, angle };
    let spot: Spot & { clearFrom?: number } = first;
    if (flags.length) {
      const step = Math.sqrt(mainArea) / 20;
      spot = besideCapital(first, chars, interiorPoints(shapes, step).map((p) => ({ x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step })), step, Math.abs(ax.angle) >= 6 ? ax.angle : 0, flags);
    }
    const spanOf = (s: Spot) => Math.max(room * (s.size / size), chars * s.size * 0.9) * 1.15;
    if (spot === first || spot.clearFrom) out.push({ nation: id, ...spot, span: spanOf(first) });
    else out.push({ nation: id, ...first, span: spanOf(first), near: { ...spot, span: spanOf(spot) } });
  });
  return out;
}
