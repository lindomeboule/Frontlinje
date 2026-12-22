// A small, flat picture of the world for the pages outside a game: drawn once, kept as an image address.
import { colorNations } from '../../sim';
import { layoutOf, OUTSIDE_COLOR, type MapId } from '../../world/scenarios';
import { WORLD } from '../../world/world';
import { mix, PAPER } from '../art/palette';

const SEA = '#6f9fb6', LINE = '#4a3a28';
const cache = new Map<string, string>();

/** The world map `w` × `h` px, or the part round one country, which is then marked. Empty where there is no canvas. */
export function worldPicture(w: number, h: number, nation?: number, map?: MapId): string {
  const name = `${w}x${h}/${nation ?? ''}/${map ?? ''}`;
  const kept = cache.get(name);
  if (kept !== undefined) return kept;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) return '';
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const layout = layoutOf(map), owners = layout.owners;
  for (const p of WORLD.provinces) {
    if (owners[p.id] < 0) continue;
    if (nation !== undefined && owners[p.id] !== nation) continue;
    x0 = Math.min(x0, p.center[0]); x1 = Math.max(x1, p.center[0]);
    y0 = Math.min(y0, p.center[1]); y1 = Math.max(y1, p.center[1]);
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  // a map of a part of the world shows all of it; the whole world fills the picture; a country gets room round it so its neighbours show
  const scale = nation === undefined ? (map && map !== 'world' ? Math.min : Math.max)(w / ((x1 - x0) * 1.03), h / ((y1 - y0) * 1.12)) : Math.min(w / Math.max(2600, (x1 - x0) * 2.2), h / Math.max(1300, (y1 - y0) * 1.7));
  c.fillStyle = SEA;
  c.fillRect(0, 0, w, h);
  c.lineJoin = 'round';
  // pale, like the map in the game
  const colors = colorNations(WORLD, owners).map((k) => mix(k, PAPER, 0.5));
  const trace = (id: number): void => {
    c.beginPath();
    for (let p = 0; p < owners.length; p++)
      if (owners[p] === id) for (const polygon of WORLD.provinces[p].shape)
        for (const ring of polygon) {
          ring.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo']((x - cx) * scale + w / 2, (y - cy) * scale + h / 2));
          c.closePath();
        }
  };
  if (layout.nowhere >= 0) {
    trace(-1);
    c.fillStyle = mix(OUTSIDE_COLOR, SEA, 0.35);
    c.fill('evenodd');
  }
  layout.nations.forEach((id) => {
    trace(id);
    c.strokeStyle = LINE;
    c.lineWidth = 1.6;
    c.stroke();
    c.fillStyle = colors[id];
    c.fill('evenodd');
  });
  if (nation !== undefined) {
    trace(nation);
    c.strokeStyle = '#e6ae3c';
    c.lineWidth = 5;
    c.stroke();
    c.fillStyle = colors[nation];
    c.fill('evenodd');
  }
  const url = canvas.toDataURL('image/png');
  cache.set(name, url);
  return url;
}
