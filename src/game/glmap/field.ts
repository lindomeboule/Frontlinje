// How far every spot of the map is from the nearest national border or coast: it gives the soft rim along a border and the shallows by a
// shore. Kept on a grid; when a province changes hands only the land around it is worked out again. Pure.

/** what one step of the stored distance stands for, km */
export const FIELD_KM = 2;
/** inland the distance only matters near a border: past this it is cut off, so a change stays local */
const LAND_MAX_KM = 100;

export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class BorderField {
  readonly data: Uint8Array;

  /** `ids`: the province of every cell, -1 at sea, north row first */
  constructor(private readonly ids: Int16Array, readonly w: number, readonly h: number, private readonly kmPerCell: number, owners: readonly number[]) {
    this.data = new Uint8Array(w * h);
    this.work({ x: 0, y: 0, w, h }, { x: 0, y: 0, w, h }, owners, true);
  }

  /** a province has a new owner; `box` is minx, miny, maxx, maxy of its land, km. Returns the cells that may have changed. */
  refresh(box: ArrayLike<number>, owners: readonly number[]): GridRect {
    const reach = Math.ceil(LAND_MAX_KM / this.kmPerCell) + 1;
    const around = (pad: number): GridRect => {
      const x = Math.max(0, Math.floor(box[0] / this.kmPerCell) - pad), y = Math.max(0, Math.floor(box[1] / this.kmPerCell) - pad);
      return { x, y, w: Math.min(this.w, Math.ceil(box[2] / this.kmPerCell) + pad) - x, h: Math.min(this.h, Math.ceil(box[3] / this.kmPerCell) + pad) - y };
    };
    const inner = around(reach);
    // borders out to twice the reach have a say in the cells written
    this.work(around(reach * 2), inner, owners, false);
    return inner;
  }

  /** two sweeps over `area`, each cell taking the nearest of its neighbours; the result is written inside `write` */
  private work(area: GridRect, write: GridRect, owners: readonly number[], sea: boolean): void {
    const { ids, w: W } = this, { w, h } = area;
    const owner = new Int16Array(w * h), d = new Float32Array(w * h).fill(1e6);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const id = ids[(y + area.y) * W + x + area.x];
        owner[y * w + x] = id < 0 ? -1 : owners[id];
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x, o = owner[i];
        if ((x + 1 < w && o !== owner[i + 1]) || (x > 0 && o !== owner[i - 1]) || (y + 1 < h && o !== owner[i + w]) || (y > 0 && o !== owner[i - w])) d[i] = 0.5;
      }
    const D = Math.SQRT2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 1);
        if (y > 0) {
          v = Math.min(v, d[i - w] + 1);
          if (x > 0) v = Math.min(v, d[i - w - 1] + D);
          if (x + 1 < w) v = Math.min(v, d[i - w + 1] + D);
        }
        d[i] = v;
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        let v = d[i];
        if (x + 1 < w) v = Math.min(v, d[i + 1] + 1);
        if (y + 1 < h) {
          v = Math.min(v, d[i + w] + 1);
          if (x + 1 < w) v = Math.min(v, d[i + w + 1] + D);
          if (x > 0) v = Math.min(v, d[i + w - 1] + D);
        }
        d[i] = v;
      }
    const landMax = LAND_MAX_KM / FIELD_KM, k = this.kmPerCell / FIELD_KM;
    for (let y = write.y; y < write.y + write.h; y++)
      for (let x = write.x; x < write.x + write.w; x++) {
        const i = (y - area.y) * w + x - area.x, land = owner[i] >= 0;
        if (land || sea) this.data[y * W + x] = Math.min(land ? landMax : 255, d[i] * k);
      }
  }
}
