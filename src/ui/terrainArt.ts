/** Drawing helpers that make the map look like a map: irregular borders, terrain marks and relief shading. */

export type Point = [number, number];

function hash(n: number): number {
  let h = n | 0;
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const SHORT_EDGE = 6;
const MAX_WOBBLE = 7;

/**
 * The straight border from a to b redrawn as a slightly irregular line. The result depends only
 * on the two end points, so two provinces that share a border get exactly the same line.
 */
export function wobblyEdge(a: Point, b: Point): Point[] {
  const forward = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);
  const [p, q] = forward ? [a, b] : [b, a];
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < SHORT_EDGE) return [a, b];
  const nx = -dy / len, ny = dx / len;
  const seed = Math.imul(p[0] * 31 + p[1], 73856093) ^ Math.imul(q[0] * 17 + q[1], 19349663);
  const out: Point[] = [];
  const split = (s: Point, e: Point, depth: number, amp: number, id: number): void => {
    if (depth === 0) {
      out.push(s);
      return;
    }
    const shift = (hash(seed + id * 7919) * 2 - 1) * amp;
    const mid: Point = [(s[0] + e[0]) / 2 + nx * shift, (s[1] + e[1]) / 2 + ny * shift];
    split(s, mid, depth - 1, amp * 0.5, id * 2);
    split(mid, e, depth - 1, amp * 0.5, id * 2 + 1);
  };
  split(p, q, len > 30 ? 3 : 2, Math.min(MAX_WOBBLE, len * 0.11), 1);
  out.push(q);
  const rounded = out.map(([x, y], i): Point => (i === 0 || i === out.length - 1 ? [x, y] : [Math.round(x * 10) / 10, Math.round(y * 10) / 10]));
  return forward ? rounded : rounded.reverse();
}

/** The outline of a polygon with every side made irregular. */
export function wobblyOutline(polygon: Point[]): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const side = wobblyEdge(polygon[i], polygon[(i + 1) % polygon.length]);
    for (let k = 0; k < side.length - 1; k++) pts.push(side[k]);
  }
  return pts;
}

export function pointInPolygon([x, y]: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function polygonArea(polygon: Point[]): number {
  let a = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x0, y0] = polygon[i], [x1, y1] = polygon[(i + 1) % polygon.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
}

/**
 * Up to `count` repeatable points inside the polygon for terrain marks, kept clear of the box
 * around the centre where the province name and its armies are drawn.
 */
export function scatter(polygon: Point[], center: Point, count: number, seed: number, clear: number): Point[] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of polygon) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  // marks stay a little inside so they do not sit on a border
  const inner = polygon.map(([x, y]): Point => [center[0] + (x - center[0]) * 0.86, center[1] + (y - center[1]) * 0.86]);
  const out: Point[] = [];
  for (let attempt = 0; attempt < count * 12 && out.length < count; attempt++) {
    const x = minX + hash(seed * 9973 + attempt * 2) * (maxX - minX);
    const y = minY + hash(seed * 9973 + attempt * 2 + 1) * (maxY - minY);
    if (Math.abs(x - center[0]) <= clear && Math.abs(y - center[1]) <= clear * 0.6) continue;
    if (!pointInPolygon([x, y], inner)) continue;
    out.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  }
  return out;
}

// ---- relief shading (needs a browser canvas) ----------------------------------

function noise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const c = (ix: number, iy: number) => hash(Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ seed);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = c(x0, y0) + (c(x0 + 1, y0) - c(x0, y0)) * sx;
  const bottom = c(x0, y0 + 1) + (c(x0 + 1, y0 + 1) - c(x0, y0 + 1)) * sx;
  return top + (bottom - top) * sy;
}

export interface ReliefInput {
  width: number;
  height: number;
  /** province outlines as drawn, with how rugged each one is (0 flat .. 1 mountain) */
  shapes: { outline: Point[]; rugged: number }[];
}

export const RELIEF_MARGIN = 12;

/**
 * A transparent picture of light and shadow, as if the land were lit from the north-west:
 * mountains throw strong shadows, forests are rough, plains roll gently. It is laid over the
 * nation colours, so those stay as they are. Returns null where no canvas is available.
 */
export function reliefImage(input: ReliefInput): { url: string; x: number; y: number; w: number; h: number } | null {
  const kmW = input.width + RELIEF_MARGIN * 2, kmH = input.height + RELIEF_MARGIN * 2;
  const s = Math.min(4, Math.sqrt(2_600_000 / (kmW * kmH)));
  const W = Math.ceil(kmW * s), H = Math.ceil(kmH * s);
  const mask = document.createElement('canvas');
  mask.width = W;
  mask.height = H;
  const mctx = mask.getContext('2d', { willReadFrequently: true });
  if (!mctx) return null;
  const trace = (ctx: CanvasRenderingContext2D, outline: Point[]) => {
    ctx.beginPath();
    outline.forEach(([x, y], i) => {
      const px = (x + RELIEF_MARGIN) * s, py = (y + RELIEF_MARGIN) * s;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
  };
  mctx.fillStyle = '#000';
  mctx.fillRect(0, 0, W, H);
  mctx.filter = `blur(${(7 * s).toFixed(1)}px)`;
  for (const shape of input.shapes) {
    const g = Math.round(40 + shape.rugged * 215);
    mctx.fillStyle = `rgb(${g},${g},${g})`;
    trace(mctx, shape.outline);
    mctx.fill();
  }
  mctx.filter = 'none';
  const rugged = mctx.getImageData(0, 0, W, H).data;

  const height = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const r = rugged[(y * W + x) * 4] / 255;
      const kx = x / s, ky = y / s;
      const ridge = 1 - Math.abs(2 * noise(kx / 11, ky / 11, 11) - 1);
      const rough = noise(kx / 4, ky / 4, 23);
      const roll = noise(kx / 38, ky / 38, 5);
      height[y * W + x] = roll * 5 + r * r * (ridge * ridge * 26 + rough * 5) + r * rough * 2.2;
    }

  const out = mctx.createImageData(W, H);
  const step = Math.max(1, Math.round(s));
  for (let y = step; y < H - step; y++)
    for (let x = step; x < W - step; x++) {
      const i = y * W + x;
      // positive: the ground rises towards the light, so this spot is lit
      const slope = (height[i + step * W + step] - height[i - step * W - step]) * -0.085;
      const a = Math.min(0.62, Math.abs(slope));
      const v = slope > 0 ? 255 : 12;
      out.data[i * 4] = v;
      out.data[i * 4 + 1] = v;
      out.data[i * 4 + 2] = slope > 0 ? 240 : 30;
      out.data[i * 4 + 3] = Math.round(a * (slope > 0 ? 200 : 255));
    }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(out, 0, 0);
  // keep the shading on land only
  ctx.globalCompositeOperation = 'destination-in';
  ctx.beginPath();
  for (const shape of input.shapes) {
    shape.outline.forEach(([x, y], i) => {
      const px = (x + RELIEF_MARGIN) * s, py = (y + RELIEF_MARGIN) * s;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
  }
  ctx.fill();
  return { url: canvas.toDataURL('image/png'), x: -RELIEF_MARGIN, y: -RELIEF_MARGIN, w: kmW, h: kmH };
}
