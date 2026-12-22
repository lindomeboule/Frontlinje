// One-off, kept for the record: reads the Natural Earth 1:50m rivers and lake centerlines shapefile
// and keeps the major rivers (featurecla 'River', scalerank <= 4) as simplified lon/lat lines.
// The shapefile is treated as data only: this script reads it, nothing in it is run or copied into the repo.
// Usage: node scripts/rivers-from-shapefile.mjs <dir with ne_50m_rivers_lake_centerlines.shp/.dbf> data/rivers-50m.json
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , dir, out] = process.argv;
if (!dir || !out) throw new Error('usage: node scripts/rivers-from-shapefile.mjs <dir> <out.json>');
const base = join(dir, 'ne_50m_rivers_lake_centerlines');

const MAX_SCALERANK = 4;
const SIMPLIFY_DEG = 0.02;

/** .shp: PolyLine records as arrays of lines ([lon, lat][]); null shapes give null */
function readShp(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const records = [];
  let pos = 100;
  while (pos + 8 <= buf.length) {
    const words = view.getInt32(pos + 4, false);
    const start = pos + 8;
    const end = start + words * 2;
    if (end > buf.length) throw new Error('shp: record runs past the end of the file');
    const type = view.getInt32(start, true);
    if (type === 0) records.push(null);
    else if (type === 3) {
      const numParts = view.getInt32(start + 36, true);
      const numPoints = view.getInt32(start + 40, true);
      const partsAt = start + 44;
      const pointsAt = partsAt + numParts * 4;
      const parts = [];
      for (let k = 0; k < numParts; k++) parts.push(view.getInt32(partsAt + k * 4, true));
      const lines = [];
      for (let k = 0; k < numParts; k++) {
        const from = parts[k];
        const to = k + 1 < numParts ? parts[k + 1] : numPoints;
        const line = [];
        for (let i = from; i < to; i++) line.push([view.getFloat64(pointsAt + i * 16, true), view.getFloat64(pointsAt + i * 16 + 8, true)]);
        lines.push(line);
      }
      records.push(lines);
    } else throw new Error(`shp: unexpected shape type ${type}`);
    pos = end;
  }
  return records;
}

/** .dbf: one object per record, field values as trimmed UTF-8 text */
function readDbf(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const count = view.getUint32(4, true);
  const headerLen = view.getUint16(8, true);
  const recLen = view.getUint16(10, true);
  const fields = [];
  for (let p = 32; p < headerLen && buf[p] !== 0x0d; p += 32) {
    let n = 0;
    while (n < 11 && buf[p + n] !== 0) n++;
    fields.push({ name: buf.toString('latin1', p, p + n), length: buf[p + 16] });
  }
  const rows = [];
  for (let i = 0; i < count; i++) {
    let at = headerLen + i * recLen + 1;
    const row = {};
    for (const f of fields) {
      row[f.name] = buf.toString('utf8', at, at + f.length).replace(/\0/g, '').trim();
      at += f.length;
    }
    rows.push(row);
  }
  return rows;
}

/** Douglas-Peucker on [x, y] points */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let far = -1, farD = tol;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const d = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * (px - ax) - dx * (py - ay)) / len;
      if (d > farD) { farD = d; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const shapes = readShp(readFileSync(base + '.shp'));
const rows = readDbf(readFileSync(base + '.dbf'));
if (shapes.length !== rows.length) throw new Error(`shp has ${shapes.length} records, dbf has ${rows.length}`);

const round = (v) => Math.round(v * 100) / 100;
const rivers = [];
for (let i = 0; i < rows.length; i++) {
  const row = rows[i];
  const scalerank = Number(row.scalerank);
  if (row.featurecla !== 'River' || !(scalerank <= MAX_SCALERANK) || !shapes[i]) continue;
  const lines = [];
  for (const line of shapes[i]) {
    const pts = simplify(line, SIMPLIFY_DEG).map(([x, y]) => [round(x), round(y)]);
    // rounding can fold neighbours together: drop repeats
    const clean = pts.filter((p, k) => k === 0 || p[0] !== pts[k - 1][0] || p[1] !== pts[k - 1][1]);
    if (clean.length >= 2) lines.push(clean);
  }
  if (lines.length) rivers.push({ name: row.name, scalerank, lines });
}
rivers.sort((a, b) => a.scalerank - b.scalerank || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
const text = JSON.stringify({
  source: 'Natural Earth 1:50m rivers and lake centerlines (public domain), naturalearthdata.com',
  rivers,
});
writeFileSync(out, text);
console.log(`${rivers.length} rivers kept of ${rows.length} records, ${rivers.reduce((s, r) => s + r.lines.length, 0)} lines, ${text.length} bytes`);
