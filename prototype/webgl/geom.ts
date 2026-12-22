// Plain geometry for the GPU: triangles from polygon rings, line segments, curve points.
export type P = [number, number];

const cross = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Ear clipping of one closed ring without holes (the world has none). Returns indices into the ring. */
export function triangulate(ring: P[]): number[] {
  let n = ring.length;
  if (n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1]) n--;
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  const left = Array.from({ length: n }, (_, i) => (area > 0 ? i : n - 1 - i));
  const out: number[] = [];
  let i = 0, misses = 0;
  while (left.length > 3) {
    const m = left.length;
    const ia = left[(i + m - 1) % m], ib = left[i % m], ic = left[(i + 1) % m];
    const a = ring[ia], b = ring[ib], c = ring[ic];
    const turn = cross(a, b, c);
    let ear = turn > 0;
    if (ear)
      for (const k of left) {
        if (k === ia || k === ib || k === ic) continue;
        const p = ring[k];
        if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue;
        if (cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0) {
          ear = false;
          break;
        }
      }
    // a ring that touches itself can leave no clean ear: after a full turn take the corner anyway
    if (ear || turn === 0 || misses > m) {
      if (turn !== 0) out.push(ia, ib, ic);
      left.splice(i % m, 1);
      misses = 0;
    } else {
      i++;
      misses++;
    }
    if (left.length) i %= left.length;
  }
  if (left.length === 3) out.push(left[0], left[1], left[2]);
  return out;
}

/** A growing list of line segments: ax, ay, bx, by and the length along the line at a (for dashes), km. */
export class Segments {
  data: number[] = [];
  add(points: readonly (readonly [number, number])[]): this {
    let run = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      this.data.push(a[0], a[1], b[0], b[1], run);
      run += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return this;
  }
}

export function sample(at: (t: number) => P, steps: number, from = 0): P[] {
  return Array.from({ length: steps + 1 }, (_, i) => at(from + ((1 - from) * i) / steps));
}
