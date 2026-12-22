// Roads, tracks and sea lines as map geometry. Pure: the layers and the tests both use it.
import type { World } from '../../world/world';

type P = [number, number];
export type LegKind = 'road' | 'track';

/** how far the middle of a line sits from the straight chord, as a share of the chord */
const BEND: Record<LegKind, number> = { road: 0.1, track: -0.17 };
/** a sea line bends the same way as a road */
const SEA_BEND = 0.08;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The control point of a leg. The end points are put in a fixed order first, so a line looks the same from either end. */
function control(a: P, b: P, bend: number): P {
  const flip = a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  const [p, q] = flip ? [b, a] : [a, b];
  const dx = q[0] - p[0], dy = q[1] - p[1];
  return [(p[0] + q[0]) / 2 - dy * bend, (p[1] + q[1]) / 2 + dx * bend];
}

function curve(a: P, b: P, bend: number): string {
  const c = control(a, b, bend);
  return `M${r1(a[0])} ${r1(a[1])}Q${r1(c[0])} ${r1(c[1])} ${r1(b[0])} ${r1(b[1])}`;
}

/** SVG path of a main road: a gentle bend */
export function roadCurve(a: P, b: P): string {
  return curve(a, b, BEND.road);
}

/** SVG path of a track: bent to the other side, so road and track both show */
export function trackCurve(a: P, b: P): string {
  return curve(a, b, BEND.track);
}

export function seaCurve(a: P, b: P): string {
  return curve(a, b, SEA_BEND);
}

/** the point a share `t` (0–1) of the way along a leg from a to b */
export function legPoint(a: P, b: P, t: number, kind: LegKind): P {
  const c = control(a, b, BEND[kind]);
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
}

/** the leg from a to b as a path, from `from` (0–1) of the way on; `at` is where a part-walked leg is taken up (where the army piece stands) */
export function legPath(a: P, b: P, kind: LegKind, from = 0, at?: P): string {
  if (from <= 0) return kind === 'track' ? trackCurve(a, b) : roadCurve(a, b);
  const c = control(a, b, BEND[kind]);
  const start = at ?? legPoint(a, b, from, kind);
  const cc: P = [(1 - from) * c[0] + from * b[0], (1 - from) * c[1] + from * b[1]];
  return `M${r1(start[0])} ${r1(start[1])}Q${r1(cc[0])} ${r1(cc[1])} ${r1(b[0])} ${r1(b[1])}`;
}

/** the major rivers as one svg path, one polyline each (the world's own coordinates are whole km) */
export function riverPath(rivers: readonly (readonly (readonly [number, number])[])[]): string {
  let d = '';
  for (const line of rivers) line.forEach((pt, i) => (d += `${i ? 'L' : 'M'}${pt[0]} ${pt[1]}`));
  return d;
}

export interface Lines {
  roads: string;
  tracks: string;
  sea: string;
}

/**
 * Every link of the world once, as three paths (one per kind, so the map needs three nodes).
 * A line is left out when either end is in `hidden` (provinces out of sight).
 * A paved track (`paved`, lower id first) is a road: it is drawn along the track's own curve, in the road style, and not as a track.
 */
export function buildLines(world: World, hidden?: ReadonlySet<number>, paved?: readonly (readonly [number, number])[]): Lines {
  const pavedKeys = new Set<number>();
  for (const [a, b] of paved ?? []) pavedKeys.add(Math.min(a, b) * world.provinces.length + Math.max(a, b));
  const roads: string[] = [], tracks: string[] = [], sea: string[] = [];
  const seen = new Set<number>();
  const n = world.provinces.length;
  for (const p of world.provinces) {
    for (const l of p.links) {
      const lo = Math.min(p.id, l.to), hi = Math.max(p.id, l.to);
      const key = lo * n + hi;
      if (seen.has(key)) continue;
      seen.add(key);
      if (hidden && (hidden.has(p.id) || hidden.has(l.to))) continue;
      const a = world.provinces[lo].center, b = world.provinces[hi].center;
      if (l.sea) sea.push(seaCurve(a, b));
      else {
        roads.push(roadCurve(a, b));
        if (l.track || world.provinces[l.to].links.some((m) => m.to === p.id && m.track)) (pavedKeys.has(key) ? roads : tracks).push(trackCurve(a, b));
      }
    }
  }
  return { roads: roads.join(''), tracks: tracks.join(''), sea: sea.join('') };
}
