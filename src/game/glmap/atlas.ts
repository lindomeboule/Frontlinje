// Every small picture of the GPU map on one texture: the sprites from the start, texts and badges as they are first needed.
// When it is full it starts over (`version` goes up, and whoever holds places on it asks for them again).
import { INK, mix, PAPER } from '../art/palette';
import { SPRITE_NAMES, type SpriteName } from '../art/sprites';
import { SIDE_COLOR } from '../map/relations';
import { BADGE, type Pic } from './layout';

const SIZE = 2048;
const GAP = 8; // room between pictures, so the smaller copies of the texture do not run into each other
const RES = 2; // texture px per screen px of texts and badges
const SPRITE = 128;
const BODY = '"EB Garamond", Georgia, serif';
const PENCIL = '#4a4742';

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

const keyOf = (p: Pic): string => {
  switch (p.kind) {
    case 'sprite': return p.name;
    case 'text': return `t${p.px}${p.bold ? 'b' : ''}|${p.text}`;
    case 'badge': return `b${p.side}${p.color}|${p.label}`;
    case 'eta': return `e|${p.text}`;
    case 'goal': return `g${p.color}|${p.text}`;
    case 'bar': return `r${p.width}|${p.share}`;
    case 'dot': return `d${p.color}`;
    case 'flag': return `f${p.color}`;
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

  constructor(private readonly gl: WebGL2RenderingContext, private readonly sprites: ReadonlyMap<SpriteName, ImageBitmap>) {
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
        // a banner with a pale band on a pole, in the country's colour; its foot is at (52, 62)
        return {
          w: 64, h: 64, unit: true,
          paint: (c) => {
            c.lineJoin = c.lineCap = 'round';
            c.strokeStyle = '#2a1d12';
            c.lineWidth = 7;
            c.beginPath();
            c.moveTo(52, 60);
            c.lineTo(52, 8);
            c.stroke();
            c.strokeStyle = '#d9bd86';
            c.lineWidth = 2.5;
            c.stroke();
            const cloth = new Path2D('M50 11C38 5 24 17 6 10L14 25L6 40C24 47 38 35 50 41Z');
            c.fillStyle = mix(p.color, '#2a1d12', 0.12);
            c.fill(cloth);
            c.save();
            c.clip(cloth);
            c.strokeStyle = '#fff4d6';
            c.lineWidth = 8;
            c.stroke(new Path2D('M52 26C38 20 24 32 4 25'));
            c.restore();
            c.strokeStyle = '#2a1d12';
            c.lineWidth = 3.5;
            c.stroke(cloth);
            c.fillStyle = '#e6ae3c';
            c.lineWidth = 2.5;
            c.beginPath();
            c.arc(52, 7, 4, 0, Math.PI * 2);
            c.fill();
            c.stroke();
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
