// Every small picture of the GPU map on one texture: the sprites from the start, texts and badges as they are first needed.
// When it is full it starts over (`version` goes up, and whoever holds places on it asks for them again).
import { FLAG_BOX, paintFlag } from '../art/flags';
import { INK, PAPER } from '../art/palette';
import type { UnitType } from '../../sim/types';
import { PLACE_COLOR, PLACE_SIGN } from '../places';
import { SPRITE_NAMES, type SpriteName } from '../art/sprites';
import { mix } from '../art/palette';
import { SIDE_COLOR } from '../map/relations';
import { BADGE, PLATE_ROWS, plateSize, type Pic } from './layout';

const SIZE = 2048;
const GAP = 8; // room between pictures, so the smaller copies of the texture do not run into each other
const RES = 2; // texture px per screen px of texts and badges
const SPRITE = 128;
const BODY = '"EB Garamond", Georgia, serif';
const PENCIL = '#4a4742';

/** the outline of a five-pointed star */
function star(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  for (let i = 0; i < 10; i++) c.lineTo(x + Math.sin((i * Math.PI) / 5) * (i % 2 ? r * 0.45 : r), y - Math.cos((i * Math.PI) / 5) * (i % 2 ? r * 0.45 : r));
  c.closePath();
}

export interface Place {
  /** texture coordinates */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** its own size, screen px (sprites and shadows: 1 × 1) */
  w: number;
  h: number;
}

/** a sign for each kind of unit in a 16 × 16 box, dark on paper: read at a glance, where a picture would be a blur */
function unitGlyph(c: CanvasRenderingContext2D, unit: UnitType): void {
  const line = (d: string, width = 2) => {
    c.lineWidth = width;
    c.stroke(new Path2D(d));
  };
  const fill = (d: string) => c.fill(new Path2D(d));
  c.strokeStyle = c.fillStyle = INK;
  c.lineCap = c.lineJoin = 'round';
  switch (unit) {
    case 'infantry': // two crossed rifles
      line('M2 14L13 2M14 14L3 2', 1.8);
      return line('M2.4 13.6L5 10.8M13.6 13.6L11 10.8', 3.4);
    case 'cavalry': // a horseshoe
      line('M4 14C0 7 3 2 8 2S16 7 12 14', 3);
      return line('M2.5 14H5.5M10.5 14H13.5', 2.2);
    case 'artillery': // a gun on its wheel
      line('M5 9L15 3', 3.4);
      line('M6 10L1 14', 2);
      return line('M10 11a3.6 3.6 0 1 1 -7.2 0a3.6 3.6 0 1 1 7.2 0', 1.8);
    case 'armored': // a car with a turret
      fill('M1 11V8L4 6H12L15 8V11ZM5 6V3H10V6Z');
      line('M10 4H15', 1.6);
      return fill('M6.500 12a2 2 0 1 1 -4 0a2 2 0 1 1 4 0M13.500 12a2 2 0 1 1 -4 0a2 2 0 1 1 4 0');
    case 'engineer': // a spade
      line('M13 2L7 9', 2);
      line('M11 1.500L14.500 4.500', 2);
      return fill('M3 7L9 12.500C7 15.500 3 15.500 1 15C.5 12.500 .8 9 3 7Z');
    case 'mountain': // peaks
      return fill('M0 14L6 3L9 8.500L10.500 6L16 14Z');
    case 'hero': // a star
      return fill('M8 .5L10.300 5.300L15.500 6L11.700 9.600L12.700 14.800L8 12.300L3.300 14.800L4.300 9.600L.5 6L5.700 5.300Z');
    case 'ship': // a hull with a funnel
      fill('M1 10H15L13 14.500H3ZM4 9V6H12V9Z');
      return line('M8 5.500V2', 2.6);
    case 'destroyer': // a low, sharp hull with one gun
      fill('M0 9H16L13 13H3ZM5 8V5H9V8Z');
      line('M7 5V2M10.500 7L15 5', 1.6);
      return;
    case 'submarine': // a hull with a tower, under the waves
      fill('M0 10Q0 7 4 7H12Q16 7 16 10T12 13H4Q0 13 0 10ZM6 7V4H10V7Z');
      return line('M8 4V1.500H11', 1.6);
    case 'battleship': // a heavy hull with guns fore and aft
      fill('M0 9H16L14 14.500H2ZM5.500 8.500V3.500H10.500V8.500Z');
      return line('M8 3.500V1M4 7L0.500 5M12 7L15.500 5', 2);
    case 'machinegun': // a barrel on a tripod
      line('M1 5H9', 4.4);
      line('M9 5H15', 2);
      return line('M6 7L2 14M6 7L11 14M6 7V13', 1.7);
    case 'tank': // tracks all the way round, and a gun on top
      fill('M4 7H12Q16 7 16 10.500T12 14H4Q0 14 0 10.500T4 7ZM5 6V2.500H10V6Z');
      line('M10 4H15.500', 1.8);
      c.fillStyle = PAPER;
      return fill('M5 10.500a1.300 1.300 0 1 1 -2.600 0a1.300 1.300 0 1 1 2.600 0M9.300 10.500a1.300 1.300 0 1 1 -2.600 0a1.300 1.300 0 1 1 2.600 0M13.600 10.500a1.300 1.300 0 1 1 -2.600 0a1.300 1.300 0 1 1 2.600 0');
    case 'storm': // a shield with a bolt
      line('M2 3L8 1.500L14 3V8C14 12 11 14 8 15C5 14 2 12 2 8Z', 1.7);
      return fill('M9.500 3.500L5 9H7.700L6.500 13L11.200 7.200H8.400Z');
    case 'train': // an engine on its rail
      fill('M1 4H6V7H12V4.500H14V7H15V11H1Z');
      line('M1 14.500H15', 1.5);
      return fill('M5.500 12a1.700 1.700 0 1 1 -3.400 0a1.700 1.700 0 1 1 3.400 0M13.500 12a1.700 1.700 0 1 1 -3.400 0a1.700 1.700 0 1 1 3.400 0');
    default: // a new kind of unit without a sign of its own is caught when the game is built
      unit satisfies never;
  }
}

const keyOf = (p: Pic): string => {
  switch (p.kind) {
    case 'sprite': return p.name;
    case 'text': return `t${p.px}${p.bold ? 'b' : ''}|${p.text}`;
    case 'badge': return `b${p.side}${p.color}|${p.label}`;
    case 'plate': return `P${p.side}${p.color}|${p.power}|${p.stars?.join('') ?? ''}|${p.rows.join()}`;
    case 'eta': return `e|${p.text}`;
    case 'heading': return `h${p.side}`;
    case 'yield': return `y${p.extra ? 1 : 0}|${p.text}`;
    case 'goal': return `g${p.color}|${p.text}`;
    case 'sign': return `S${p.color}|${p.text}`;
    case 'bar': return `r${p.width}|${p.share}`;
    case 'dot': return `d${p.color}`;
    case 'medal': return `m${p.of}`;
    case 'here': return `H${p.color}`;
    case 'flag': return `f${p.own ? JSON.stringify(p.own) : p.nation}`;
    default: return `*${p.kind}`;
  }
};

export class Atlas {
  readonly texture: WebGLTexture;
  version = 0;
  /** something did not fit since the last `reset` */
  full = false;
  private places = new Map<string, Place>();
  private x = 0;
  private y = 0;
  private row = 0;
  private stale = false;
  private readonly pad = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly sprites: ReadonlyMap<SpriteName, ImageBitmap>, private readonly flags: ImageBitmap | null) {
    this.ctx = this.pad.getContext('2d', { willReadFrequently: true })!;
    this.texture = gl.createTexture()!;
    this.use();
    gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, SIZE, SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 3);
    this.reset();
  }

  private use(): void {
    this.gl.activeTexture(this.gl.TEXTURE0);
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
  }

  /** start over: the sprites first, always in the same places */
  reset(): void {
    this.places.clear();
    this.x = this.y = this.row = 0;
    this.version++;
    this.full = false;
    for (const name of SPRITE_NAMES) this.place({ kind: 'sprite', name });
    this.place({ kind: 'shadow' });
  }

  /** where a picture is, drawn now if it is new. Null when the atlas is full: `reset` it and lay everything out again. */
  place(pic: Pic): Place | null {
    const key = keyOf(pic), hit = this.places.get(key);
    if (hit) return hit;
    const { w, h, paint, unit } = this.plan(pic);
    const res = unit ? 1 : RES;
    const tw = Math.ceil(w * res), th = Math.ceil(h * res);
    if (this.x + tw > SIZE) (this.x = 0), (this.y += this.row + GAP), (this.row = 0);
    if (this.y + th > SIZE) {
      this.full = true;
      return null;
    }
    const { gl, ctx, pad } = this;
    if (pad.width < tw + GAP) pad.width = tw + GAP;
    if (pad.height < th + GAP) pad.height = th + GAP;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pad.width, pad.height);
    ctx.setTransform(res, 0, 0, res, 0, 0);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    paint(ctx);
    this.use();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    // the empty edge goes with it: after a reset there is an older picture underneath
    const cw = Math.min(tw + GAP, SIZE - this.x), ch = Math.min(th + GAP, SIZE - this.y);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, this.x, this.y, gl.RGBA, gl.UNSIGNED_BYTE, ctx.getImageData(0, 0, cw, ch));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const place: Place = { u0: this.x / SIZE, v0: this.y / SIZE, u1: (this.x + tw) / SIZE, v1: (this.y + th) / SIZE, w: unit ? 1 : w, h: unit ? 1 : h };
    this.places.set(key, place);
    this.x += tw + GAP;
    this.row = Math.max(this.row, th);
    this.stale = true;
    return place;
  }

  /** before drawing: the smaller copies of the texture follow what was added */
  settle(): void {
    if (!this.stale) return;
    this.stale = false;
    this.use();
    this.gl.generateMipmap(this.gl.TEXTURE_2D);
  }

  /** a picture's size in screen px and how it is drawn; `unit` pictures are scaled by whoever places them */
  private plan(p: Pic): { w: number; h: number; unit?: boolean; paint(c: CanvasRenderingContext2D): void } {
    const measure = (font: string, text: string) => {
      this.ctx.font = font;
      return this.ctx.measureText(text).width;
    };
    const halo = (c: CanvasRenderingContext2D, text: string, x: number, y: number, width: number) => {
      c.strokeStyle = PAPER;
      c.lineWidth = width;
      c.strokeText(text, x, y);
      c.fillStyle = INK;
      c.fillText(text, x, y);
    };
    switch (p.kind) {
      case 'sprite': {
        const img = this.sprites.get(p.name);
        return { w: SPRITE, h: SPRITE, unit: true, paint: (c) => img && c.drawImage(img, 0, 0, SPRITE, SPRITE) };
      }
      case 'shadow':
        return {
          w: 64, h: 64, unit: true,
          paint: (c) => {
            const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
            g.addColorStop(0, 'rgba(26,20,12,0.45)');
            g.addColorStop(0.5, 'rgba(26,20,12,0.28)');
            g.addColorStop(1, 'rgba(26,20,12,0)');
            c.fillStyle = g;
            c.fillRect(0, 0, 64, 64);
          },
        };
      case 'ring':
        return {
          w: 128, h: 128, unit: true,
          paint: (c) => {
            for (const [color, width] of [['rgba(42,29,18,0.7)', 15], ['#ffd766', 9]] as const) {
              c.strokeStyle = color;
              c.lineWidth = width;
              c.beginPath();
              c.arc(64, 64, 54, 0, Math.PI * 2);
              c.stroke();
            }
          },
        };
      case 'flag':
        return {
          w: 112, h: 112, unit: true,
          paint: (c) => {
            c.scale(112 / FLAG_BOX, 112 / FLAG_BOX);
            paintFlag(c, this.flags, p.nation, p.color, p.own);
          },
        };
      case 'place':
        return {
          w: 64, h: 64, unit: true,
          paint: (c) => {
            const disc = (r: number, fill: string) => {
              c.beginPath();
              c.arc(32, 32, r, 0, Math.PI * 2);
              c.fillStyle = fill;
              c.fill();
            };
            disc(31, 'rgba(26,20,12,0.28)');
            disc(28, '#2a1d12');
            disc(21, '#fff4d6');
            disc(9, '#7a231d');
          },
        };
      case 'text': {
        const font = `${p.bold ? 700 : 500} ${p.px}px ${BODY}`, w = measure(font, p.text) + 6, h = p.px * 1.5;
        return { w, h, paint: (c) => ((c.font = font), halo(c, p.text, w / 2, h / 2, p.px * 0.26)) };
      }
      case 'badge': {
        const w = BADGE.width(p.label.length), h = BADGE.height;
        return {
          w: w + 4, h: h + 4,
          paint: (c) => {
            c.translate(2, 2);
            c.beginPath();
            c.moveTo(0, 0);
            c.lineTo(w, 0);
            c.lineTo(w, h * 0.53);
            c.quadraticCurveTo(w, h * 0.78, w / 2, h);
            c.quadraticCurveTo(0, h * 0.78, 0, h * 0.53);
            c.closePath();
            c.strokeStyle = 'rgba(43,33,24,0.6)';
            c.lineWidth = 3.4;
            c.stroke();
            c.fillStyle = SIDE_COLOR[p.side];
            c.fill();
            c.strokeStyle = p.color;
            c.lineWidth = 1.8;
            c.stroke();
            c.font = `700 12px ${BODY}`;
            c.fillStyle = p.side === 'ally' || p.side === 'enemy' ? '#ffffff' : INK;
            c.fillText(p.label, w / 2, 8.3);
          },
        };
      }
      case 'plate': {
        const { w, h } = plateSize(p.rows.length, !!p.stars), rows = p.rows.slice(0, PLATE_ROWS), foot = h - 15;
        return {
          w: w + 6, h: h + 6,
          paint: (c) => {
            c.translate(3, 2);
            c.beginPath();
            c.roundRect(0, 0, w, h, 4);
            c.strokeStyle = 'rgba(42,29,18,0.85)';
            c.lineWidth = 4;
            c.stroke();
            c.fillStyle = PAPER;
            c.fill();
            c.save();
            c.clip();
            c.fillStyle = SIDE_COLOR[p.side];
            c.fillRect(0, 0, w, 4);
            c.fillStyle = '#1d3241';
            c.fillRect(0, foot, w, 15);
            c.restore();
            c.strokeStyle = SIDE_COLOR[p.side];
            c.lineWidth = 1.8;
            c.stroke();
            c.textAlign = 'right';
            rows.forEach(([unit, n], i) => {
              const y = 12.5 + i * 13;
              c.save();
              c.translate(4, y - 6);
              c.scale(0.75, 0.75);
              unitGlyph(c, unit);
              c.restore();
              c.font = `700 11.5px ${BODY}`;
              c.fillStyle = INK;
              c.fillText(n > 999 ? `${Math.floor(n / 1000)}k` : String(n), w - 5, y + 0.8);
              // its experience: up to four stars beside it
              for (let s = 0; s < (p.stars?.[i] ?? 0); s++) {
                star(c, 25.5 + s * 6.4, y, 3.4);
                c.strokeStyle = '#7a5a1d';
                c.lineWidth = 1;
                c.stroke();
                c.fillStyle = '#f2b530';
                c.fill();
              }
            });
            // the strength: a gold sword and the number (stars are for experience)
            c.strokeStyle = '#ffcf4d';
            c.lineWidth = 2;
            c.beginPath();
            c.moveTo(15, foot + 3);
            c.lineTo(8.6, foot + 9.4);
            c.moveTo(7, foot + 7.2);
            c.lineTo(10.8, foot + 11);
            c.moveTo(8.4, foot + 9.6);
            c.lineTo(6.2, foot + 11.8);
            c.stroke();
            c.font = `700 11.5px ${BODY}`;
            c.fillStyle = '#ffe3a0';
            c.fillText(p.power > 9999 ? `${Math.floor(p.power / 1000)}k` : String(p.power), w - 5, foot + 8.3);
          },
        };
      }
      case 'yield': {
        const font = `700 11px ${BODY}`, w = measure(font, p.text) + 8, h = 14;
        return {
          w: w + 2, h: h + 2,
          paint: (c) => {
            c.beginPath();
            c.roundRect(1, 1, w, h, 3);
            c.fillStyle = p.extra ? '#4b5a22' : 'rgba(241,230,201,0.94)';
            c.fill();
            c.strokeStyle = p.extra ? '#e8dcb4' : PENCIL;
            c.lineWidth = 0.8;
            c.stroke();
            c.font = font;
            c.fillStyle = p.extra ? '#fff8dc' : INK;
            c.fillText(p.text, 1 + w / 2, 1.6 + h / 2);
          },
        };
      }
      case 'eta': {
        const font = `700 10px ${BODY}`, w = measure(font, p.text) + 8, h = BADGE.etaHeight;
        return {
          w: w + 2, h: h + 2,
          paint: (c) => {
            c.beginPath();
            c.roundRect(1, 1, w, h, 3);
            c.fillStyle = 'rgba(241,230,201,0.94)';
            c.fill();
            c.strokeStyle = PENCIL;
            c.lineWidth = 0.8;
            c.stroke();
            c.font = font;
            c.fillStyle = INK;
            c.fillText(p.text, 1 + w / 2, 1.4 + h / 2);
          },
        };
      }
      case 'sign': {
        // its left bottom corner is the foot of the pole
        const font = `700 11px ${BODY}`, w = measure(font, p.text) + 14, h = 26;
        return {
          w, h,
          paint: (c) => {
            c.strokeStyle = INK;
            c.lineWidth = 2;
            c.beginPath();
            c.moveTo(3, h - 1);
            c.lineTo(3, 10);
            c.stroke();
            c.beginPath();
            c.roundRect(1, 1, w - 2, 16, 3);
            c.fillStyle = p.color;
            c.fill();
            c.lineWidth = 1.2;
            c.strokeStyle = '#fff3d6';
            c.stroke();
            c.font = font;
            c.textAlign = 'left';
            c.textBaseline = 'middle';
            c.fillStyle = '#fffaf0';
            c.fillText(p.text, 7, 9.5);
          },
        };
      }
      case 'goal': {
        // its left bottom corner is the foot of the pole
        const font = `700 11px ${BODY}`, w = measure(font, p.text) + 22, h = 20;
        return {
          w, h,
          paint: (c) => {
            c.strokeStyle = INK;
            c.lineWidth = 1.8;
            c.beginPath();
            c.moveTo(1, h - 1);
            c.lineTo(1, 2);
            c.stroke();
            c.beginPath();
            c.moveTo(1.5, 2);
            c.lineTo(13, 5.8);
            c.lineTo(1.5, 9.6);
            c.closePath();
            c.fillStyle = p.color;
            c.fill();
            c.lineWidth = 1;
            c.stroke();
            c.font = font;
            c.textAlign = 'left';
            halo(c, p.text, 17, 10, 3);
          },
        };
      }
      case 'bar':
        return {
          w: p.width + 2, h: 5.4,
          paint: (c) => {
            c.beginPath();
            c.roundRect(1, 1, p.width, 3.4, 1.7);
            c.fillStyle = 'rgba(255,255,255,0.88)';
            c.fill();
            c.strokeStyle = PENCIL;
            c.lineWidth = 0.8;
            c.stroke();
            c.beginPath();
            c.roundRect(1, 1, Math.max(3.4, p.width * p.share), 3.4, 1.7);
            c.fillStyle = '#e2b04f';
            c.fill();
          },
        };
      // where on the road an army is now
      case 'here':
        return {
          w: 26, h: 26,
          paint: (c) => {
            for (const [r, color] of [[12.5, '#2a1d12'], [10.5, '#fff8e6'], [7, p.color]] as const) {
              c.beginPath();
              c.arc(13, 13, r, 0, Math.PI * 2);
              c.fillStyle = color;
              c.fill();
            }
          },
        };
      case 'medal':
        return {
          w: 26, h: 26,
          paint: (c) => {
            c.beginPath();
            c.arc(13, 13, 11.2, 0, Math.PI * 2);
            c.fillStyle = PLACE_COLOR[p.of];
            c.fill();
            c.strokeStyle = '#2a1d12';
            c.lineWidth = 3;
            c.stroke();
            c.strokeStyle = '#e8c26a';
            c.lineWidth = 1.7;
            c.stroke();
            c.translate(13, 13);
            c.scale(0.34, 0.34);
            c.fillStyle = '#fff6dc';
            c.fill(new Path2D(PLACE_SIGN[p.of]));
          },
        };
      case 'dot':
        return {
          w: 6, h: 6,
          paint: (c) => {
            c.beginPath();
            c.arc(3, 3, 2.2, 0, Math.PI * 2);
            c.fillStyle = p.color;
            c.fill();
            c.strokeStyle = '#fff8e6';
            c.lineWidth = 0.9;
            c.stroke();
          },
        };
      case 'fortRing':
        return {
          w: 16, h: 16,
          paint: (c) => {
            c.beginPath();
            c.arc(8, 8, 6, 0, Math.PI * 2);
            c.strokeStyle = PENCIL;
            c.lineWidth = 2.4;
            c.stroke();
          },
        };
      case 'heading':
        return {
          w: 17, h: 17,
          paint: (c) => {
            c.beginPath();
            c.moveTo(3, 2.5);
            c.lineTo(15, 8.5);
            c.lineTo(3, 14.5);
            c.lineTo(6.2, 8.5);
            c.closePath();
            c.lineJoin = 'round';
            c.strokeStyle = '#3d2a10';
            c.lineWidth = 2.4;
            c.stroke();
            // much lighter than the road it moves along, with a touch of whose it is
            c.fillStyle = mix(SIDE_COLOR[p.side], '#ffffff', 0.8);
            c.fill();
          },
        };
      case 'arrow':
        // its left edge is the army's place; the shaft starts clear of the figure
        return {
          w: 40, h: 14,
          paint: (c) => {
            for (const [color, width] of [['rgba(255,255,255,0.75)', 4.4], [PENCIL, 1.9]] as const) {
              c.strokeStyle = color;
              c.lineWidth = width;
              c.beginPath();
              c.moveTo(17, 7);
              c.lineTo(36, 7);
              c.moveTo(31, 3);
              c.lineTo(36, 7);
              c.lineTo(31, 11);
              c.stroke();
            }
          },
        };
      case 'pontoon':
        return {
          w: 20, h: 14,
          paint: (c) => {
            c.translate(10, 7);
            const line = (color: string, width: number, d: [number, number, number, number][]) => {
              c.strokeStyle = color;
              c.lineWidth = width;
              c.beginPath();
              for (const [x0, y0, x1, y1] of d) c.moveTo(x0, y0), c.lineTo(x1, y1);
              c.stroke();
            };
            line('rgba(255,255,255,0.75)', 6, [[-6, 0, 6, 0]]);
            line('#6b5a45', 1.8, [[-6, 0, 6, 0], [-4, -4, -4, 4], [0, -4, 0, 4], [4, -4, 4, 4]]);
          },
        };
    }
  }
}
