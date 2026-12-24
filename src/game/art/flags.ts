// The countries' flags: one sheet with all of them flat (scripts/make-flags.mjs), and how one is drawn as cloth in the wind.
import { createElement } from 'react';
import { flagShapes, type FlagDesign } from '../../sim/looks';
import { bannerOf } from '../../world/banners';

export const FLAG_COLS = 14, FLAG_W = 120, FLAG_H = 80;
const SHEET = 'art/flags.png';
const sheetUrl = (): string => {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}${SHEET}`;
};
export const flagCell = (nation: number): [number, number] => [(nation % FLAG_COLS) * FLAG_W, Math.floor(nation / FLAG_COLS) * FLAG_H];

let sheet: Promise<ImageBitmap | null> | null = null;
/** the sheet, fetched once; null when it cannot be had, and then the map does without */
export function loadFlags(): Promise<ImageBitmap | null> {
  sheet ??= fetch(sheetUrl())
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
    .then((b) => createImageBitmap(b))
    .catch(() => {
      sheet = null;
      return null;
    });
  return sheet;
}

/** the picture is a square of this many units; the pole's foot stands at FLAG_FOOT, as shares of it */
export const FLAG_BOX = 48;
export const FLAG_FOOT: [number, number] = [5 / FLAG_BOX, 46.5 / FLAG_BOX];
const DARK = '#2a1d12';

/** a flag of a player's own, flat, as large as those on the sheet */
function ownCloth(design: FlagDesign): HTMLCanvasElement {
  const k = document.createElement('canvas');
  [k.width, k.height] = [FLAG_W, FLAG_H];
  const c = k.getContext('2d')!;
  for (const s of flagShapes(design)) {
    c.save();
    if (s.at) c.translate(s.at[0], s.at[1]), c.scale(s.at[2], s.at[2]);
    c.fillStyle = s.fill;
    c.fill(new Path2D(s.d));
    c.restore();
  }
  return k;
}

/** A flag on a brass pole, waving: narrow strips of it moved up and down along a wave, and lit by the slope. Without a sheet the cloth is `plain`. */
export function paintFlag(c: CanvasRenderingContext2D, flags: ImageBitmap | null, nation: number, plain: string, its?: FlagDesign): void {
  const own = its ?? bannerOf(nation);
  const x0 = 6.5, y0 = 6, w = 38, h = 25, phase = (t: number) => t * 6.6 + 0.5;
  const wave = (t: number) => Math.sin(phase(t)) * h * 0.1 * (0.25 + 0.75 * t);
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(5, 45);
  c.lineTo(5, 4);
  c.strokeStyle = DARK;
  c.lineWidth = 4.6;
  c.stroke();
  c.strokeStyle = '#d9a94e';
  c.lineWidth = 2;
  c.stroke();

  const edge = new Path2D();
  for (let i = 0; i <= 40; i++) edge[i ? 'lineTo' : 'moveTo'](x0 + (w * i) / 40, y0 + wave(i / 40));
  for (let i = 40; i >= 0; i--) edge.lineTo(x0 + (w * i) / 40, y0 + h + wave(i / 40));
  edge.closePath();
  c.save();
  c.clip(edge);
  const cloth = own ? ownCloth(own) : flags;
  const [sx, sy] = own ? [0, 0] : flagCell(nation), strips = 114;
  for (let i = 0; i < strips; i++) {
    const t = i / strips, x = x0 + w * t, y = y0 + wave(t), slope = Math.cos(phase(t));
    // strips overlap a little, so no seam shows
    if (cloth) c.drawImage(cloth, sx + FLAG_W * t, sy, FLAG_W / strips, FLAG_H, x, y, (w / strips) * 1.8, h);
    else {
      c.fillStyle = plain;
      c.fillRect(x, y, (w / strips) * 1.8, h);
    }
    c.fillStyle = slope > 0 ? `rgba(0,0,0,${slope * 0.22})` : `rgba(255,255,255,${-slope * 0.22})`;
    c.fillRect(x, y - 1, w / strips, h + 2);
  }
  c.restore();
  c.strokeStyle = DARK;
  c.lineWidth = 1.5;
  c.stroke(edge);
  c.fillStyle = '#e6ae3c';
  c.lineWidth = 1.2;
  c.beginPath();
  c.arc(5, 3.4, 2.4, 0, Math.PI * 2);
  c.fill();
  c.stroke();
}

/** A flag of a player's own, flat. */
export function OwnFlag({ design, width, className = '' }: { design: FlagDesign; width: number; className?: string }) {
  return createElement(
    'svg',
    { 'aria-hidden': true, viewBox: `0 0 ${FLAG_W} ${FLAG_H}`, width, height: (width * FLAG_H) / FLAG_W, className: `inline-block shrink-0 rounded-[2px] border border-[#2a1d12] shadow-sm ${className}`, style: { boxSizing: 'content-box' } },
    ...flagShapes(design).map((s, i) => createElement('path', { key: i, d: s.d, fill: s.fill, transform: s.at && `translate(${s.at[0]} ${s.at[1]}) scale(${s.at[2]})` })),
  );
}

/** A country's flag, flat, for panels and lists; its player's own when there is one. */
export function Flag({ nation, own: its, width, className = '' }: { nation: number; own?: FlagDesign; width: number; className?: string }) {
  const own = its ?? bannerOf(nation);
  if (own) return createElement(OwnFlag, { design: own, width, className });
  const k = width / FLAG_W, [x, y] = flagCell(nation);
  return createElement('span', {
    'aria-hidden': true,
    className: `inline-block shrink-0 rounded-[2px] border border-[#2a1d12] shadow-sm ${className}`,
    style: { width, height: FLAG_H * k, boxSizing: 'content-box', backgroundImage: `url(${sheetUrl()})`, backgroundSize: `${FLAG_COLS * width}px auto`, backgroundPosition: `${-x * k}px ${-y * k}px` },
  });
}
