// The world map drawn with WebGL2. The still parts live in GPU buffers, so a frame is a handful of draw calls whatever the zoom; what is so
// of each province (owner, colour, fog) is a small texture that a conquest rewrites. `update` takes the scene and works out what changed.
import { stepLength } from '../realTime';
import type { Terrain } from '../../sim/types';
import type { World } from '../../world/world';
import { loadFlags } from '../art/flags';
import type { FlagDesign } from '../../sim/looks';
import { loadSprites, SPRITE_NAMES, type SpriteName } from '../art/sprites';
import { mix } from '../art/palette';
import { visibleLabels, type ArmyMarker } from '../mapModel';
import { regionStandings } from '../../sim/regions';
import { layoutOf, type MapId } from '../../world/scenarios';
import { legPoint, type LegKind } from '../map/roads';
import { kmPerPxOfBucket, zoomBucket } from '../map/lod';
import { LAND_BASE, landColor, SEA_COLOR, staticLayerSpec } from '../map/staticLayer';
import { nationFillOpacity, provinceFills, SIDE_COLOR, type MapMode, type Side } from '../map/relations';
import type { NationLabel } from '../map/nationLabels';
import { PIECE_PX, type FlightMark, type ProvinceMark } from '../map/marks';
import type { Leg } from '../map/routeOrders';
import type { Box } from '../map/TownLayer';
import type { MapSign } from '../ui/Signs';
import { Atlas } from './atlas';
import { Camera } from './camera';
import { BorderField } from './field';
import { borderEdges, boxesOf, distanceTo, provinceAt, pushLine, sample, shoresOf, triangulate, type Edge, type P } from './geom';
import { settings } from '../settings';
import { VIKING_WORLD } from '../../world/eras';
import { besideTown, covered, figureBox, isFocus, layoutArmies, layoutFlights, layoutMarks, layoutSigns, layoutTowns, NAMES_FROM, pieceScale, stackArmies, type ArmyLayout, type Item } from './layout';
import * as S from './shaders';

export interface Scene {
  owners: readonly number[];
  colors: readonly string[];
  player: number | null;
  sides?: readonly Side[];
  mode: MapMode;
  terrain?: readonly Terrain[];
  fogged?: ReadonlySet<number>;
  candidates?: ReadonlySet<number>;
  /** paved tracks, lower id first */
  paved?: readonly (readonly [number, number])[];
  harbours?: ReadonlySet<number>;
  capitals: ReadonlySet<number>;
  /** flags of players' own, by nation */
  banners?: readonly (FlagDesign | undefined)[];
  labels: readonly NationLabel[];
  names: readonly string[];
  marks?: readonly ProvinceMark[];
  armies: readonly ArmyMarker[];
  /** drones in the air */
  flights?: readonly FlightMark[];
  /** what allies have marked for each other */
  signs?: readonly MapSign[];
  selectedArmy: number | null;
  selectedNation: number | null;
  selectedProvince: number | null;
  /** the tracks that can be clicked: from a province to each of these */
  tracks: { from: number; to: readonly number[] } | null;
  touch: boolean;
  map?: MapId;
  /** an army is being dragged, or may be: the roads show */
  ordering?: boolean;
}

export interface Hit {
  province: number | null;
  army: ArmyMarker | null;
  /** the far end of a track of the selected army */
  track: number | null;
}

const MAX_SCALE_DESKTOP = 1.7, MAX_SCALE_TOUCH = 1.1;
/**
 * How big everything that stands on the map is (towns, flags, goods, buildings, armies) against its own size. The land is
 * laid out as if the screen had so many more px: smaller figures and more room between them, which is a bigger map.
 */
const SMALL_DESKTOP = 1, FLAGS_DESKTOP = 0.82, SMALL_TOUCH = 0.84; // px per km
const ROUGH: Record<Terrain, number> = { mountain: 255, forest: 105, plain: 48, coast: 62 };
/** a still map redraws its moving sea this often */
const IDLE_MS = 50, BATTLE_MS = 33;
/** an arrow on a road is where the next one was after so long, and is drawn anew this often */
const ARROW_MS = 1500, FLOW_MS = 40;
/** how long the new colour takes to spread over a province that changed hands, seconds */
const WAVE_SECONDS = 1.6;
/** more changes than this at once are not a conquest but another moment of the game: no waves */
const WAVES_MAX = 24;
/** what a battle is made of: glow, flashes, smoke */
const FLASHES = 3, PUFFS = 6;
/** an army that is further off than this from where it was is put there at once, km */
const GLIDE_MAX_KM = 500;
const NONE: readonly never[] = [];

/** a name that is moved when the flags come in is drawn twice, each for its own zooms (see NAME_VS) */
const FAR_ONLY = 1e6, NEAR_ONLY = -1;
const rgb = (hex: string): [number, number, number] => {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Program {
  p: WebGLProgram;
  u(name: string): WebGLUniformLocation | null;
}
interface Mesh {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  stride: number;
  count: number;
}

export class MapRenderer {
  readonly canvas = document.createElement('canvas');
  readonly camera: Camera;
  /** the map is held by a finger or the mouse */
  held = false;
  /** the arrow keys, -1 to 1 */
  keys = { right: 0, down: 0 };
  onLost: (() => void) | null = null;

  private readonly gl: WebGL2RenderingContext;
  private readonly atlas: Atlas;
  private readonly boxes: Float64Array;
  /** the lines with a region on one side only: where one region ends */
  /** what of the world the present map shows */
  private layout = layoutOf('world');
  private readonly borders: Edge[];
  private regionEdges: Edge[] = [];
  private readonly programs;
  private readonly meshes;
  private readonly tex;
  private readonly field: BorderField;
  private readonly fieldW: number;
  private readonly fieldH: number;
  private readonly stateData: Uint8Array;
  /** the sea moves and armies glide: not on a phone unless asked for, and never when the player wants little */
  private get lively(): boolean {
    const { graphics } = settings();
    return !this.calm && graphics !== 'light' && (!this.touch || graphics === 'high');
  }
  /** the arrows of those on the march move, on a phone too: they tell the way. Not when little movement is wanted, or nobody marches in sight */
  private get flowing(): boolean {
    if (this.calm || settings().graphics === 'light') return false;
    const { vw, vh } = this.camera, seen = (x: number, y: number) => {
      const [px, py] = this.camera.toPx(x, y);
      return px > -60 && py > -60 && px < vw + 60 && py < vh + 60;
    };
    return this.army.fixed.some((i) => i.slide && seen(i.x, i.y)) || this.army.pieces.some((p) => p.items.some((i) => i.nudge) && seen(p.army.x, p.army.y));
  }
  private get small(): number {
    return this.touch ? SMALL_TOUCH : SMALL_DESKTOP;
  }
  /** the person wants no movement */
  private readonly calm: boolean;
  /** provinces the new colour is spreading over, and how far (0–1) */
  private readonly waves = new Map<number, number>();
  private battles = false;
  private scene: Scene | null = null;
  private hover = { province: -1, track: -1 };
  private bucket = NaN;
  private landBucket = NaN;
  private cull: Box | null = null;
  private atlasVersion = 0;
  private dirty = { towns: true, marks: true, armies: true, names: true };
  private army: ArmyLayout = { pieces: [], fixed: [] };
  /** where each army is drawn this frame, on its way to where it is */
  private readonly at = new Map<number, P>();
  /** the way each army is sliding now: from where it was drawn to where it is, and when it is to be there (ms) */
  private glidePx = 0; // the fastest of them, screen px a second
  private readonly slides = new Map<number, { from: P; to: P; start: number; ms: number }>();
  private gliding = false;
  private dpr = 1;
  private time = 0;
  /** the provinces with a fortress that is seen, as laid out */
  private forts = '';
  /** capitals with an army on them */
  private occupied: ReadonlySet<number> = new Set();
  /** the countries' names that armies cover, as one text: when it changes the names are laid again */
  private coveredNames = '';
  private last = 0;
  private raf = 0;
  private timer = 0;
  private running = false;

  /** throws when the browser cannot do it: the caller then shows the SVG map */
  static async create(world: World, touch: boolean): Promise<MapRenderer> {
    const fonts = Promise.all(['600 40px Cinzel', '500 13px "EB Garamond"', '700 12px "EB Garamond"'].map((f) => document.fonts.load(f)));
    const [sprites, flags] = await Promise.all([loadSprites(SPRITE_NAMES, 128, world === VIKING_WORLD ? 'viking' : 'modern'), loadFlags()]);
    // a slow or blocked font does not hold up the map: its texts are drawn again when it comes
    const ready = await Promise.race([fonts.then(() => true, () => true), new Promise<false>((r) => setTimeout(() => r(false), 1500))]);
    const map = new MapRenderer(world, touch, sprites, flags);
    if (!ready) void fonts.then(() => map.redrawTexts(), () => undefined);
    return map;
  }

  private constructor(readonly world: World, readonly touch: boolean, sprites: ReadonlyMap<SpriteName, ImageBitmap>, flags: ImageBitmap | null) {
    const density = window.devicePixelRatio || 1;
    const gl = this.canvas.getContext('webgl2', { antialias: density < 2, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.stop();
      this.onLost?.();
    });
    this.calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    this.camera = new Camera({ width: world.width, height: world.height, maxScale: touch ? MAX_SCALE_TOUCH : MAX_SCALE_DESKTOP, cover: !touch });
    this.boxes = boxesOf(world);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.disable(gl.DEPTH_TEST);

    this.programs = {
      sea: this.program(S.FULLSCREEN_VS, S.SEA_FS), land: this.program(S.LAND_VS, S.LAND_FS), line: this.program(S.LINE_VS, S.LINE_FS),
      quad: this.program(S.QUAD_VS, S.PICTURE_FS), name: this.program(S.NAME_VS, S.PICTURE_FS),
      rough: this.program(S.LAND_VS, S.ROUGH_FS), relief: this.program(S.FULLSCREEN_VS, S.RELIEF_FS), battle: this.program(S.BATTLE_VS, S.BATTLE_FS),
    };
    const land: number[] = [], provinceLines: number[] = [], coast: number[] = [], rivers: number[] = [], borders: number[] = [];
    for (const p of world.provinces)
      for (const poly of p.shape) {
        for (const i of triangulate(poly[0])) land.push(poly[0][i][0], poly[0][i][1], p.id);
        pushLine(provinceLines, poly[0]);
      }
    const { shores, slivers } = shoresOf(world), corner = new Map<string, number>();
    for (const ring of shores) pushLine(coast, ring);
    // the gaps between countries are land too: they go with a province that has a corner there
    for (const p of world.provinces) for (const poly of p.shape) for (const v of poly[0]) corner.set(v.join(), p.id);
    for (const ring of slivers) {
      const id = ring.map((v) => corner.get(v.join())).find((p) => p !== undefined);
      if (id !== undefined) for (const i of triangulate(ring)) land.push(ring[i][0], ring[i][1], id);
    }
    for (const r of world.rivers ?? []) pushLine(rivers, r);
    const edges = (this.borders = borderEdges(world, this.boxes));
    this.findRegionEdges();
    for (const e of edges) pushLine(borders, [e.a, e.b], e.province, e.other);
    const lines = (data: readonly number[] = NONE) => this.mesh(data, [4, 1, 2], 1);
    const quads = () => this.mesh(NONE, [2, 4, 4, 3], 1);
    this.meshes = {
      land: this.mesh(land, [2, 1], 0), province: lines(provinceLines), coast: lines(coast), river: lines(rivers), border: lines(borders),
      road: lines(), track: lines(), sea: lines(), chosen: lines(), regions: lines(), wonMine: lines(), wonOther: lines(), regionHere: lines(), walls: lines(), litRoad: lines(), litTrack: lines(),
      walked: lines(), pencilRoad: lines(), pencilTrack: lines(), routeRoad: lines(), routeTrack: lines(),
      towns: quads(), marks: quads(), fixed: quads(), armies: quads(), fire: this.mesh(NONE, [2, 2, 2], 1), smoke: this.mesh(NONE, [2, 2, 2], 1), names: this.mesh(NONE, [2, 2, 2], 0),
    };

    // the grid of provinces, and from it the distances to borders and coasts
    this.fieldW = Math.min(touch ? 2048 : 4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    this.fieldH = Math.round((this.fieldW * world.height) / world.width);
    const { fieldW: w, fieldH: h } = this;
    const ids = this.provinceGrid(w, h);
    const owners = world.provinces.map((p) => p.nation);
    this.field = new BorderField(ids, w, h, world.width / w, owners);
    this.fieldOwners = owners;
    this.stateData = new Uint8Array(world.provinces.length * 12).fill(255);
    const image = (internal: number, format: number, iw: number, ih: number, data: Uint8Array | null, filter: number) => {
      const t = this.texture(filter);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, iw, ih, 0, format, gl.UNSIGNED_BYTE, data);
      return t;
    };
    this.tex = {
      field: image(gl.R8, gl.RED, w, h, this.field.data, gl.LINEAR),
      state: image(gl.RGBA8, gl.RGBA, world.provinces.length, 3, this.stateData, gl.NEAREST),
      relief: image(gl.R8, gl.RED, w, h, null, gl.LINEAR_MIPMAP_LINEAR),
      noise: image(gl.R8, gl.RED, 256, 256, tilingNoise(256), gl.LINEAR_MIPMAP_LINEAR),
      names: this.texture(gl.LINEAR_MIPMAP_LINEAR),
      place: this.texture(gl.NEAREST),
    };
    // where each province's town is, and how far it is from there to its furthest corner
    const place = new Float32Array(world.provinces.length * 4);
    world.provinces.forEach((p, i) => {
      const [x, y] = p.center;
      place.set([x, y, Math.max(1, ...p.shape.flatMap((poly) => poly[0].map((v) => Math.hypot(v[0] - x, v[1] - y))))], i * 4);
    });
    this.bind(0, this.tex.place);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, world.provinces.length, 1, 0, gl.RGBA, gl.FLOAT, place);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.noise);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.atlas = new Atlas(gl, sprites, flags);
    this.atlasVersion = this.atlas.version;
    const error = gl.getError();
    if (error) throw new Error(`WebGL error ${error}`);
  }

  private fieldOwners: readonly number[];

  // ---- the page's side ----

  /** the canvas has a new place or size */
  resize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    const { graphics } = settings(), density = window.devicePixelRatio || 1;
    this.dpr = graphics === 'light' ? Math.min(1, density) : Math.min(graphics === 'high' ? 3 : 2, density);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.camera.resize(width, height);
    // at once: a resized canvas is empty until it is drawn
    if (this.running && this.scene) this.draw();
    this.wake();
  }

  /** the player's settings have changed: everything is laid out anew */
  restyle(): void {
    this.dirty.towns = this.dirty.marks = this.dirty.armies = true;
    this.resize(this.camera.vw, this.camera.vh);
  }

  /** false once the browser has taken the graphics away: this renderer is of no more use */
  get usable(): boolean {
    return !this.gl.isContextLost();
  }

  start(): void {
    this.running = true;
    // another screen, maybe another game: nothing glides or spreads over from the last one
    this.at.clear();
    this.slides.clear();
    this.waves.clear();
    for (let i = this.world.provinces.length * 8 + 3; i < this.stateData.length; i += 4) this.stateData[i] = 255;
    this.scene = null;
    this.last = 0;
    this.wake();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
    this.raf = this.timer = 0;
    this.held = false;
    this.keys = { right: 0, down: 0 };
  }

  /** free the graphics memory: only for a renderer that is not used again */
  destroy(): void {
    this.stop();
    this.onLost = null;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** something changed: draw the next frame */
  wake(): void {
    if (!this.running || this.raf) return;
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.raf = requestAnimationFrame((now) => this.tick(now));
  }

  setHover(province: number | null, track: number | null): void {
    const p = province ?? -1, t = track ?? -1;
    if (p === this.hover.province && t === this.hover.track) return;
    const lit = this.litTrack();
    this.hover = { province: p, track: t };
    if (lit !== this.litTrack()) this.layLitTrack();
    this.wake();
  }

  /** what is under a point of the canvas */
  look(px: number, py: number): Hit {
    let army: ArmyMarker | null = null;
    for (const { army: a, hit } of this.drawOrder()) {
      const [x, y] = this.camera.toPx(...this.placeOf(a));
      if (px >= x + hit.x0 * this.small && px <= x + hit.x1 * this.small && py >= y + hit.y0 * this.small && py <= y + hit.y1 * this.small) army = a; // the last one drawn is in front
    }
    const [kx, ky] = this.camera.toKm(px, py);
    const id = provinceAt(this.world, this.boxes, kx, ky);
    let track: number | null = null, best = 7 / this.camera.s;
    const t = this.scene?.tracks;
    if (t && !army)
      for (const to of t.to) {
        const d = distanceTo(this.curve(t.from, to, 'track'), kx, ky);
        if (d < best) (best = d), (track = to);
      }
    return { province: id < 0 ? null : id, army, track };
  }

  update(next: Scene): void {
    const old = this.scene;
    this.scene = next;
    this.showMap(next.map);
    const changed = (...keys: (keyof Scene)[]) => !old || keys.some((k) => old[k] !== next[k]);
    if (changed('owners', 'colors', 'sides', 'mode', 'fogged', 'candidates', 'player', 'map')) this.writeState(next, old !== null && old.player === next.player);
    if (changed('owners', 'player', 'map')) this.layRegions(next);
    if (changed('selectedProvince')) this.fill(this.meshes.regionHere, this.regionLine((r) => next.selectedProvince !== null && r >= 0 && r === this.layout.regions[next.selectedProvince]));
    if (changed('terrain')) this.shapeLand(next.terrain);
    if (!old || key(old.paved) !== key(next.paved)) this.layRoads(next.paved);
    if (changed('labels', 'names')) this.dirty.names = true;
    if (changed('capitals', 'harbours', 'mode', 'owners', 'colors', 'map') || JSON.stringify(old?.banners) !== JSON.stringify(next.banners)) this.dirty.towns = true;
    if (changed('marks', 'mode', 'armies')) this.dirty.marks = true;
    if (changed('capitals', 'armies')) {
      const here = new Set(next.armies.flatMap((a) => (a.anchor !== undefined && !a.marching ? [a.anchor] : [])));
      if (here.size !== this.occupied.size || [...here].some((p) => !this.occupied.has(p))) {
        this.occupied = here;
        this.dirty.towns = true;
      }
    }
    if (changed('capitals', 'armies', 'labels', 'names', 'touch')) {
      const hidden = this.nameStrips(next).map((l) => (covered(l, this.feet(), this.small) ? 1 : 0)).join('');
      if (hidden !== this.coveredNames) this.dirty.names = true;
      this.coveredNames = hidden;
    }
    if (changed('mode') || (old?.flights ?? []).map((f) => `${f.x},${f.y}`).join() !== (next.flights ?? []).map((f) => `${f.x},${f.y}`).join()) this.dirty.armies = true;
    if (changed('signs')) this.dirty.armies = true;
    if (changed('armies', 'selectedArmy', 'touch')) {
      this.dirty.armies = true;
      this.layRoutes(next);
    }
    if (changed('selectedProvince')) {
      const line: number[] = [];
      if (next.selectedProvince !== null) for (const poly of this.world.provinces[next.selectedProvince].shape) pushLine(line, poly[0]);
      this.fill(this.meshes.chosen, line);
    }
    if (changed('marks')) {
      const forts = (next.marks ?? []).filter((m) => m.buildings.includes('fortress')).map((m) => m.id);
      if (forts.join() !== this.forts) {
        this.forts = forts.join();
        const wall: number[] = [];
        for (const id of forts) for (const poly of this.world.provinces[id].shape) pushLine(wall, poly[0]);
        this.fill(this.meshes.walls, wall);
      }
    }
    if (changed('tracks')) this.layLitTrack();
    this.wake();
  }

  // ---- what the scene looks like ----

  private writeState(s: Scene, sameGame: boolean): void {
    const d = this.stateData, n = this.world.provinces.length * 4;
    const before = this.fieldOwners, moved = before === s.owners ? [] : s.owners.flatMap((o, i) => (o === before[i] ? [] : [i]));
    if (!sameGame || moved.length > WAVES_MAX || this.calm) {
      this.waves.clear();
      for (let i = 0; i < this.world.provinces.length; i++) d[n * 2 + i * 4 + 3] = 255;
    } else
      for (const i of moved) {
        d.copyWithin(n * 2 + i * 4, i * 4, i * 4 + 3);
        d[n * 2 + i * 4 + 3] = 0;
        this.waves.set(i, 0);
      }
    const fills = provinceFills(s.mode, s.owners as number[], s.colors as string[], (s.sides ?? NONE) as Side[], this.layout.regions, this.layout.nowhere), strength = nationFillOpacity(s.mode);
    const cache = new Map<string, [number, number, number]>();
    const landOf = (color: string, side: Side | undefined): [number, number, number] => {
      const k = color + (side ?? '');
      let c = cache.get(k);
      if (!c) {
        // a little more of the nation's own colour than flat pastel: the relief needs something to work on
        let hex = mix(landColor(color), color, side === 'self' ? 0.66 : 0.28); // and the player's own land glows
        if (s.mode !== 'relations' && (side === 'enemy' || side === 'ally')) hex = mix(hex, SIDE_COLOR[side], side === 'enemy' ? 0.2 : 0.18);
        c = rgb(mix(LAND_BASE, hex, strength));
        cache.set(k, c);
      }
      return c;
    };
    s.owners.forEach((owner, i) => {
      const side = s.sides?.[owner], rim = side && side !== 'neutral' ? side : null;
      landOf(fills[i], side).forEach((v, k) => (d[i * 4 + k] = Math.round(v * 255)));
      d[i * 4 + 3] = owner;
      if (rim) rgb(SIDE_COLOR[rim]).forEach((v, k) => (d[n + i * 4 + k] = Math.round(v * 255)));
      d[n + i * 4 + 3] = (s.fogged?.has(i) ? 1 : 0) | (s.candidates?.has(i) ? 2 : 0) | (rim ? 4 : 0);
    });
    const { gl } = this;
    this.bind(0, this.tex.state);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.world.provinces.length, 3, gl.RGBA, gl.UNSIGNED_BYTE, d);
    // the rims follow the borders: only round the land that changed hands
    this.fieldOwners = s.owners;
    if (!moved.length) return;
    this.bind(0, this.tex.field);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, this.fieldW);
    for (const i of moved) {
      const r = this.field.refresh(this.boxes.subarray(i * 4, i * 4 + 4), s.owners);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, r.x);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, r.y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RED, gl.UNSIGNED_BYTE, this.field.data);
    }
    for (const p of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS]) gl.pixelStorei(p, 0);
  }

  /** the new colours spread a little further */
  private spread(dt: number): void {
    if (!this.waves.size) return;
    const n = this.world.provinces.length, row = this.stateData.subarray(n * 8);
    for (const [i, t] of this.waves) {
      const next = t + dt / WAVE_SECONDS;
      if (next >= 1) this.waves.delete(i);
      else this.waves.set(i, next);
      row[i * 4 + 3] = Math.min(255, Math.round(255 * Math.min(1, next)));
    }
    this.bind(0, this.tex.state);
    this.gl.texSubImage2D(this.gl.TEXTURE_2D, 0, 0, 2, n, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, row);
  }

  /** the relief of a match's terrain (without one the land is gently uneven) */
  private shapeLand(terrain: readonly Terrain[] | undefined): void {
    const { gl } = this, rough = new Uint8Array(this.world.provinces.length * 4);
    for (let i = 0; i < this.world.provinces.length; i++) rough[i * 4] = ROUGH[terrain?.[i] ?? 'coast'];
    const list = this.texture(gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.world.provinces.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rough);
    const w = 1024, h = Math.round((w * this.world.height) / this.world.width);
    const map = this.texture(gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    this.drawInto(map, w, h, () => {
      this.useBake(this.programs.rough, w, h);
      this.bind(0, list);
      gl.uniform1i(this.programs.rough.u('roughTex'), 0);
      this.triangles(this.meshes.land);
    });
    this.bind(0, map);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.drawInto(this.tex.relief, this.fieldW, this.fieldH, () => {
      this.useBake(this.programs.relief, this.fieldW, this.fieldH);
      this.bind(0, map);
      gl.uniform1i(this.programs.relief.u('roughMap'), 0);
      gl.bindVertexArray(this.meshes.land.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    this.bind(0, this.tex.relief);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteTexture(list);
    gl.deleteTexture(map);
  }

  private findRegionEdges(): void {
    const { regions } = this.layout, regionOf = (p: number) => (p < 0 || this.world.provinces.length !== regions.length ? -1 : regions[p]);
    this.regionEdges = this.borders.filter((e) => regionOf(e.province) !== regionOf(e.other));
  }

  /** another map: the view moves to its part of the world, and its regions are drawn */
  private showMap(map: MapId | undefined): void {
    const layout = layoutOf(map);
    if (layout === this.layout) return;
    this.layout = layout;
    const { x0, y0, x1, y1 } = layout.box, room = map && map !== 'world' ? 0.04 * Math.max(x1 - x0, y1 - y0) : 0;
    this.camera.setBounds(map && map !== 'world' ? { x0: x0 - room, y0: y0 - room, width: x1 - x0 + 2 * room, height: y1 - y0 + 2 * room } : { x0: 0, y0: 0, width: this.world.width, height: this.world.height });
    this.findRegionEdges();
    this.fill(this.meshes.regions, []);
  }

  /** the outlines of the regions that `which` picks */
  private regionLine(which: (region: number) => boolean): number[] {
    const out: number[] = [];
    for (const e of this.regionEdges) if (which(this.layout.regions[e.province]) || (e.other >= 0 && which(this.layout.regions[e.other]))) pushLine(out, [e.a, e.b]);
    return out;
  }

  /** regions one nation holds whole: the player's own in gold, anyone else's in white */
  private layRegions(s: Scene): void {
    if (!this.regionEdges.length) return;
    const standings = regionStandings(s.owners.map((owner, p) => ({ owner, region: this.layout.regions[p] < 0 ? undefined : this.layout.regions[p] })));
    const won = (mine: boolean) => (r: number) => {
      const holder = standings.get(r)?.holder ?? null;
      return holder !== null && (holder === s.player) === mine;
    };
    this.fill(this.meshes.wonMine, this.regionLine(won(true)));
    this.fill(this.meshes.wonOther, this.regionLine(won(false)));
    if (!this.meshes.regions.count) this.fill(this.meshes.regions, this.regionLine(() => true));
  }

  private curve(a: number, b: number, kind: LegKind): P[] {
    const p = this.world.provinces[a].center, q = this.world.provinces[b].center;
    return sample((t) => legPoint(p, q, t, kind), 10);
  }

  /** every link once; the shader leaves out those that end in fog. A paved track is a road along the track's own curve. */
  private layRoads(paved: Scene['paved']): void {
    const isPaved = new Set((paved ?? NONE).map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
    const road: number[] = [], track: number[] = [], sea: number[] = [];
    for (const p of this.world.provinces)
      for (const l of p.links) {
        if (l.to < p.id) continue;
        pushLine(l.sea ? sea : road, this.curve(p.id, l.to, 'road'), p.id, l.to);
        if (l.track) pushLine(isPaved.has(`${p.id}-${l.to}`) ? road : track, this.curve(p.id, l.to, 'track'), p.id, l.to);
      }
    this.fill(this.meshes.road, road);
    this.fill(this.meshes.track, track);
    this.fill(this.meshes.sea, sea);
  }

  private layRoutes(s: Scene): void {
    const done: number[] = [];
    const out = { pencil: { road: [] as number[], track: [] as number[] }, route: { road: [] as number[], track: [] as number[] } };
    // while an army is chosen only its own way is drawn: the others would hide it
    const focus = s.armies.some((a) => isFocus(a, s.selectedArmy));
    for (const a of s.armies) {
      if (focus && !isFocus(a, s.selectedArmy)) continue;
      const legs: readonly Leg[] = a.legs ?? NONE, to = out[a.route ? 'route' : 'pencil'];
      for (const l of legs) {
        // the part already walked, back to the town it left
        if (l === legs[0] && l.from > 0) pushLine(done, sample((t) => legPoint(l.a, l.b, t, l.track ? 'track' : 'road'), 10, 0, l.from));
        const kind = l.track ? 'track' : 'road', pts = sample((t) => legPoint(l.a, l.b, t, kind), 10, l.from, l.to);
        if (l === legs[0] && l.from > 0) pts[0] = [a.x, a.y];
        pushLine(to[kind], pts);
      }
      if (!legs.length && a.route) pushLine(to.track, a.route);
    }
    const m = this.meshes;
    this.fill(m.walked, done);
    this.fill(m.pencilRoad, out.pencil.road);
    this.fill(m.pencilTrack, out.pencil.track);
    this.fill(m.routeRoad, out.route.road);
    this.fill(m.routeTrack, out.route.track);
  }

  /** the neighbour whose road and track from the selected army are lit: pointed at itself, or by its track */
  private litTrack(): number {
    const t = this.scene?.tracks;
    if (!t) return -1;
    return this.hover.track >= 0 ? this.hover.track : t.to.includes(this.hover.province) ? this.hover.province : -1;
  }

  private layLitTrack(): void {
    const to = this.litTrack(), from = this.scene?.tracks?.from ?? -1, road: number[] = [], track: number[] = [];
    if (to >= 0) pushLine(road, this.curve(from, to, 'road')), pushLine(track, this.curve(from, to, 'track'));
    this.fill(this.meshes.litRoad, road);
    this.fill(this.meshes.litTrack, track);
  }

  private redrawTexts(): void {
    this.atlas.reset();
    this.dirty.names = true;
    this.wake();
  }

  /** where armies stand, km */
  private feet(): P[] {
    return [...this.occupied].map((p) => this.world.provinces[p].center as P);
  }

  /** the countries' names where there is room for them, some with a second place for when the view is closer */
  private nameStrips(s: Scene) {
    const all = s.labels.map((l) => ({ ...l, text: s.names[l.nation].toUpperCase() })), shown = visibleLabels(all, 1, 0);
    return all.filter((_, i) => shown.has(i)).flatMap(({ near, ...l }) => (near ? [{ ...l, when: FAR_ONLY }, { ...l, ...near, when: NEAR_ONLY }] : [{ ...l, when: l.clearFrom ?? 0 }]));
  }

  /** the nation names on a texture of their own, and the strips that carry them */
  private layNames(s: Scene): void {
    const { gl } = this, size = 2048, sheet = document.createElement('canvas');
    sheet.width = sheet.height = size;
    const c = sheet.getContext('2d')!;
    const feet = this.feet(), labels = this.nameStrips(s).filter((l) => !covered(l, feet, this.small));
    let data: number[] = [];
    for (const px of [44, 38, 32, 26]) {
      c.clearRect(0, 0, size, size);
      c.font = `600 ${px}px Cinzel, Georgia, serif`;
      c.letterSpacing = `${px * 0.12}px`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      data = [];
      let x = 0, y = 0, fits = true;
      const h = Math.ceil(px * 1.35);
      for (const l of labels) {
        const w = Math.ceil(c.measureText(l.text).width + 14);
        if (x + w > size) (x = 0), (y += h + 3);
        if (y + h > size) {
          fits = false;
          break;
        }
        c.strokeStyle = 'rgba(255,250,235,0.55)';
        c.lineWidth = px * 0.11;
        c.strokeText(l.text, x + w / 2, y + h / 2);
        c.fillStyle = '#23180d';
        c.fillText(l.text, x + w / 2, y + h / 2);
        const km = l.size / px, long = w * km, tall = h * km, bend = long * 0.055, a = (l.angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
        const left = x, top = y;
        const at = (t: number, side: number) => {
          const u = (t - 0.5) * long, v = side * tall + bend * ((t - 0.5) ** 2 * 4 - 0.5);
          return [l.x + u * cos - v * sin, l.y + u * sin + v * cos, (left + w * t) / size, (top + (side < 0 ? 0 : h)) / size, l.size, l.when];
        };
        for (let i = 0; i < 12; i++) {
          const [p, q, r, t] = [at(i / 12, -0.5), at((i + 1) / 12, -0.5), at(i / 12, 0.5), at((i + 1) / 12, 0.5)];
          data.push(...p, ...q, ...r, ...q, ...t, ...r);
        }
        x += w + 3;
      }
      if (fits) break;
    }
    this.bind(0, this.tex.names);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.fill(this.meshes.names, data);
  }

  /** pictures to numbers for the shader; `x`, `y` put them all at one place */
  private pack(out: number[], items: readonly Item[], x?: number, y?: number, f = this.small): void {
    for (const i of items) {
      const p = this.atlas.place(i.pic);
      if (!p) continue;
      // names are to be read: they shrink less than the pictures
      const size = i.scale * (i.pic.kind === 'text' ? Math.sqrt(f) : f), w = p.w * size, h = p.h * size * (i.squash ?? 1);
      out.push(x ?? i.x, y ?? i.y, i.dx * f + (0.5 - i.ax) * w, i.dy * f + (0.5 - i.ay) * h, w, h, p.u0, p.v0, p.u1, p.v1, i.angle ? (i.angle * Math.PI) / 180 : 0, i.slide ? -i.slide.km : 0,
        (i.pic.kind === 'text' ? 1 : 0) + (i.faint ? 2 : 0) + (i.slide ? 4 + (i.slide.first ? 8 : 0) + (i.slide.last ? 16 : 0) : 0) + (i.nudge ? 32 : 0));
    }
  }

  private isFocus(a: ArmyMarker): boolean {
    return isFocus(a, this.scene?.selectedArmy ?? null);
  }

  private placeOf(a: ArmyMarker): P {
    return this.at.get(a.id) ?? [a.x, a.y];
  }

  /** those further down the map stand in front, and the chosen ones before all */
  private drawOrder() {
    return this.army.pieces.slice().sort((a, b) => Number(this.isFocus(a.army)) - Number(this.isFocus(b.army)) || this.placeOf(a.army)[1] - this.placeOf(b.army)[1] || a.army.id - b.army.id);
  }

  private packArmies(): void {
    const data: number[] = [], fire: number[] = [], smoke: number[] = [], b = this.cull;
    for (const { army, items, dx } of this.drawOrder()) {
      const [x, y] = this.placeOf(army);
      if (b && (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1)) continue;
      this.pack(data, items, x, y);
      if (!army.inBattle || this.calm) continue;
      const own = (army.id * 0.618) % 1;
      const at = dx * this.small;
      // without powder there is only the dust of many feet
      const powder = this.world !== VIKING_WORLD;
      if (powder) fire.push(x, y, at, 0, 0, own);
      if (powder) for (let i = 0; i < FLASHES; i++) fire.push(x, y, at, 0, 1, (own + i / FLASHES) % 1);
      for (let i = 0; i < (powder ? PUFFS : 3); i++) smoke.push(x, y, at, 0, 2, (own + i / PUFFS) % 1);
    }
    this.battles = smoke.length > 0;
    this.fill(this.meshes.armies, data);
    this.fill(this.meshes.fire, fire);
    this.fill(this.meshes.smoke, smoke);
  }

  /** lay out again what the zoom, the view or the scene has changed; twice when the atlas had to start over on the way */
  private layOut(s: Scene): void {
    const { camera } = this, bucket = zoomBucket(this.small / camera.s), land = zoomBucket(1 / camera.s), hw = camera.vw / 2 / camera.s, hh = camera.vh / 2 / camera.s;
    const c = this.cull;
    const outside = !c || camera.x - hw < c.x0 || camera.x + hw > c.x1 || camera.y - hh < c.y0 || camera.y + hh > c.y1;
    const zoomed = bucket !== this.bucket || land !== this.landBucket; // names, goods and buildings come in at the zoom of the land itself, so that the smaller size gives room
    if (outside || zoomed) {
      // room for what stands just outside with a foot or a name inside
      const px = 90 / camera.s;
      this.cull = { x0: camera.x - hw * 1.5 - px, x1: camera.x + hw * 1.5 + px, y0: camera.y - hh * 1.5 - px, y1: camera.y + hh * 1.5 + px };
      this.bucket = bucket;
      this.landBucket = land;
      this.dirty.towns = this.dirty.marks = this.dirty.armies = true;
    }
    if (this.dirty.names) this.layNames(s);
    this.dirty.names = false;
    const glided = this.glide(s);
    for (let round = 0; round < 2; round++) {
      if (this.atlas.version !== this.atlasVersion) {
        this.atlasVersion = this.atlas.version;
        this.dirty.towns = this.dirty.marks = this.dirty.armies = true;
      }
      const d = this.dirty;
      if (d.towns) {
        const data: number[] = [];
        this.pack(data, layoutTowns({ world: this.world, capitals: s.capitals, harbours: s.harbours, holderOf: (p) => ({ nation: this.layout.flags[s.owners[p]], color: s.colors[s.owners[p]], own: s.banners?.[s.owners[p]] }), occupied: this.occupied, figure: figureBox(kmPerPxOfBucket(bucket), this.small), capitalsOnly: settings().towns === 'capitals', quiet: s.mode === 'regions' }, land, this.cull), undefined, undefined, this.touch ? this.small : FLAGS_DESKTOP);
        this.fill(this.meshes.towns, data);
      }
      if (d.marks) {
        const data: number[] = [], counts = new Map<number, number>();
        for (const a of stackArmies(s.armies, kmPerPxOfBucket(bucket), s.selectedArmy)) if (a.anchor !== undefined) counts.set(a.anchor, (counts.get(a.anchor) ?? 0) + 1);
        if (s.marks) this.pack(data, layoutMarks(s.marks, land, this.cull, s.mode, counts));
        this.fill(this.meshes.marks, data);
      }
      if (d.armies) {
        this.army = layoutArmies(s.armies, bucket, s.selectedArmy, s.touch, s.mode === 'regions', settings().armies === 'badges',
          besideTown({ world: this.world, capitals: s.capitals, occupied: this.occupied, marks: s.marks, quiet: s.mode === 'regions' }, bucket));
        const data: number[] = [];
        this.pack(data, this.army.fixed);
        if (s.flights?.length) this.pack(data, layoutFlights(s.flights, bucket));
        if (s.signs?.length) this.pack(data, layoutSigns(s.signs, this.world));
        this.fill(this.meshes.fixed, data);
      }
      if (d.armies || glided) this.packArmies();
      d.towns = d.marks = d.armies = false;
      if (!this.atlas.full) break;
      this.atlas.reset();
    }
    this.atlas.settle();
  }

  /** an army on the march slides at an even pace through the whole time until the next step, so that it never stands and jumps; true when one moved */
  private glide(s: Scene): boolean {
    const now = performance.now(), length = Math.max(200, stepLength()), still = this.calm || settings().graphics === 'light';
    let moved = false;
    this.glidePx = 0;
    this.gliding = false;
    const alive = new Set<number>();
    for (const a of s.armies) {
      alive.add(a.id);
      const p = this.at.get(a.id);
      if (!p) {
        this.at.set(a.id, [a.x, a.y]);
        moved = true;
        continue;
      }
      const d = Math.hypot(a.x - p[0], a.y - p[1]);
      if (!d) continue;
      moved = true;
      let slide = this.slides.get(a.id);
      if (!slide || slide.to[0] !== a.x || slide.to[1] !== a.y) this.slides.set(a.id, (slide = { from: [p[0], p[1]], to: [a.x, a.y], start: now, ms: length }));
      // a clock set to run faster: the rest of the way goes at the new pace
      else if (slide.ms > length * 1.01) this.slides.set(a.id, (slide = { ...slide, from: [p[0], p[1]], start: now, ms: length }));
      const share = (now - slide.start) / slide.ms;
      if (still || share >= 1 || d > GLIDE_MAX_KM) {
        (p[0] = a.x), (p[1] = a.y);
        this.slides.delete(a.id);
      } else {
        for (const i of [0, 1]) p[i] = slide.from[i] + (slide.to[i] - slide.from[i]) * share;
        this.gliding = true;
        this.glidePx = Math.max(this.glidePx, (Math.hypot(slide.to[0] - slide.from[0], slide.to[1] - slide.from[1]) * this.camera.s * 1000) / slide.ms);
      }
    }
    for (const id of this.at.keys()) if (!alive.has(id)) this.at.delete(id), this.slides.delete(id), (moved = true);
    return moved;
  }

  // ---- a frame ----

  private tick(now: number): void {
    this.raf = 0;
    if (!this.running) return;
    const dt = this.last ? Math.min(0.06, (now - this.last) / 1000) : 0.016;
    this.last = now;
    this.time += dt;
    const moving = this.camera.step(dt, this.held, this.keys.right, this.keys.down);
    this.spread(dt);
    if (this.scene) this.draw();
    // slow slides need no more pictures than the eye can tell apart
    if (moving || (this.gliding && this.glidePx > 25) || this.waves.size) this.wake();
    else if (this.gliding) this.timer = window.setTimeout(() => this.wake(), this.glidePx > 3 || this.flowing ? FLOW_MS : 100);
    else if (this.flowing) this.timer = window.setTimeout(() => this.wake(), FLOW_MS);
    else if (this.lively || this.battles) this.timer = window.setTimeout(() => this.wake(), (this.battles ? BATTLE_MS : IDLE_MS) * (settings().graphics === 'high' ? 0.5 : settings().graphics === 'light' ? 3 : 1));
    else this.last = 0;
  }

  private draw(): void {
    const s = this.scene!, { gl, camera, meshes: m, programs, tex } = this, z = camera.s;
    this.layOut(s);
    const begin = (pr: Program) => this.use(pr, [camera.x, camera.y, z], [camera.vw, camera.vh]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.bind(0, tex.field);
    this.bind(1, tex.relief);
    this.bind(2, tex.state);
    this.bind(3, tex.noise);
    this.bind(4, this.atlas.texture);
    this.bind(5, tex.names);
    this.bind(6, tex.place);
    gl.disable(gl.BLEND);
    begin(programs.sea);
    gl.uniform1i(programs.sea.u('fieldTex'), 0);
    gl.uniform1i(programs.sea.u('noiseTex'), 3);
    gl.bindVertexArray(m.land.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const beginLines = () => {
      begin(programs.line);
      gl.uniform1i(programs.line.u('stateTex'), 2);
    };
    const line = (mesh: Mesh, color: string, alpha: number, width: number, o: { dash?: [number, number, number]; cap?: boolean; shift?: [number, number]; only?: number; nation?: number } = {}) => {
      if (alpha <= 0.01 || !mesh.count) return;
      const { u } = programs.line;
      gl.uniform4f(u('ink'), ...rgb(color), alpha);
      gl.uniform1f(u('width'), width);
      gl.uniform1f(u('cap'), o.cap ? 1 : 0);
      gl.uniform2f(u('shift'), o.shift?.[0] ?? 0, o.shift?.[1] ?? 0);
      gl.uniform3f(u('dash'), ...(o.dash ?? ([0, 0, 0] as const)));
      gl.uniform1i(u('only'), o.only ?? 0);
      gl.uniform1i(u('nation'), o.nation ?? -1);
      this.instances(mesh);
    };
    const thick = 0.7 + 0.9 * smooth(0.03, 0.4, z);
    beginLines();
    line(m.sea, '#3f6c80', 0.5 * smooth(0.12, 0.3, z), 1.2, { dash: [7, 6, 0], only: 3 });
    // the land's shadow on the water lifts it off the sea
    line(m.coast, '#24424f', 0.35, 3 + 5 * smooth(0.05, 0.5, z), { shift: [1.5 * thick, 2.2 * thick] });

    begin(programs.land);
    const { u } = programs.land;
    gl.uniform1i(u('fieldTex'), 0);
    gl.uniform1i(u('reliefTex'), 1);
    gl.uniform1i(u('stateTex'), 2);
    gl.uniform1i(u('noiseTex'), 3);
    gl.uniform1i(u('placeTex'), 6);
    const hovered = this.hover.province;
    gl.uniform1i(u('hover'), hovered);
    gl.uniform1i(u('hoverNation'), hovered < 0 ? -1 : s.owners[hovered]);
    gl.uniform1i(u('selectedNation'), s.selectedNation ?? -1);
    this.triangles(m.land);

    beginLines();
    line(m.river, '#4f86a6', 0.9 * smooth(0.02, 0.07, z), 0.8 + 2.4 * smooth(0.05, 0.7, z));
    line(m.province, '#fff8e4', 0.14 + 0.46 * smooth(0.12, 0.42, z), 0.6 + 0.5 * smooth(0.05, 0.3, z));
    // every road shows, abroad and in the fog too, so that an attack can be planned: thin and faint from afar, clear close up or while an army is chosen
    const road = Math.max(0.55 * smooth(0.09, 0.17, z), smooth(0.2, 0.34, z), s.tracks || s.ordering ? smooth(0.05, 0.12, z) : 0);
    line(m.road, '#4c4033', 0.88 * road, 1.7 + 4.6 * smooth(0.12, 0.8, z));
    line(m.road, '#f3e6c4', road * smooth(0.14, 0.24, z), 0.6 + 3.2 * smooth(0.14, 0.8, z));
    line(m.track, '#6b5a43', 0.8 * Math.min(road, smooth(0.12, 0.2, z)), 1.4 + 1.2 * smooth(0.2, 0.8, z), { dash: [5, 4, 0] });
    line(m.border, '#4a3f33', 1, thick * 1.35, { cap: true, only: 1 });
    line(m.coast, '#3f5a66', 1, thick, { cap: true });
    if (s.player !== null && s.sides) line(m.border, SIDE_COLOR.self, 1, thick * 1.2, { cap: true, only: 2, nation: s.player });
    if (s.selectedNation !== null) line(m.border, '#f6d27a', 1, thick * 1.7, { cap: true, only: 2, nation: s.selectedNation });
    if (s.mode === 'regions') line(m.regions, '#2a1d12', 0.9, thick * 2.6, { cap: true });
    line(m.wonOther, '#2a1d12', 1, thick * 3.4, { cap: true });
    line(m.wonOther, '#f4ead2', 1, thick * 1.9, { cap: true });
    line(m.wonMine, '#4a3110', 1, thick * 4.4, { cap: true });
    line(m.wonMine, '#ffcf4d', 1, thick * 2.8, { cap: true });
    // a fortified province has a wall all round: a dark line, stone upon it, and gaps for the battlements
    if (z >= 0.12) {
      const t = 2.4 + 3.4 * smooth(0.15, 0.7, z);
      line(m.walls, '#2a1d12', 0.95, t + 3, { cap: true });
      line(m.walls, '#8f8877', 1, t);
      line(m.walls, '#ddd6c4', 1, t, { dash: [t * 1.5, t, 0] });
    }
    if (s.selectedProvince !== null) {
      line(m.regionHere, '#2a1d12', 0.55, thick * 2.6);
      line(m.regionHere, '#fff8e4', 1, thick * 1.6, { dash: [9, 7, 0] });
    }
    line(m.chosen, '#7a5410', 1, 4.4, { cap: true });
    line(m.chosen, '#ffe08a', 1, 2.4, { cap: true });
    line(m.litRoad, '#f6d27a', 0.95, 3);
    line(m.litTrack, '#f6d27a', 0.95, 3, { dash: [6, 4, 0] });
    if (z >= 0.1) {
      // the way every own and allied army is going, on the road itself; the arrows along it are laid with the armies
      const w = 1 + 0.5 * smooth(0.2, 0.7, z);
      line(m.walked, '#3d2a10', 0.85, 4.2 * w, { cap: true });
      line(m.walked, '#a8977a', 1, 2 * w, { dash: [3, 5, 0] });
      line(m.pencilRoad, '#3d2a10', 0.95, 4.6 * w, { cap: true });
      line(m.pencilTrack, '#3d2a10', 0.95, 4.6 * w, { cap: true });
      line(m.pencilRoad, '#f7cf6b', 1, 2.5 * w);
      line(m.pencilTrack, '#f7cf6b', 1, 2.5 * w, { dash: [7, 4, 0] });
    }
    const flow = this.lively ? (this.time * 14) % 18 : 0;
    line(m.routeRoad, '#4a3110', 1, 5.6, { cap: true });
    line(m.routeRoad, '#ffd766', 1, 3, { dash: [13, 5, flow] });
    line(m.routeTrack, '#4a3110', 1, 5.6, { cap: true });
    line(m.routeTrack, '#ffd766', 1, 3, { dash: [5, 4, flow % 9] });

    const pictures = (...meshes: Mesh[]) => {
      begin(programs.quad);
      gl.uniform1i(programs.quad.u('atlas'), 4);
      gl.uniform1f(programs.quad.u('dpr'), this.dpr);
      // standing still they are half way, where all of them show
      gl.uniform1f(programs.quad.u('drift'), this.flowing ? (performance.now() % ARROW_MS) / ARROW_MS : 0.5);
      for (const mesh of meshes) if (mesh.count) this.instances(mesh);
    };
    begin(programs.name);
    gl.uniform1i(programs.name.u('atlas'), 5);
    gl.uniform1f(programs.name.u('leave'), settings().towns === 'capitals' ? 0 : 1 / NAMES_FROM);
    this.triangles(m.names);
    // flags and town names stand on top of the nations' names
    pictures(m.towns, m.marks, m.fixed);
    const battle = (mesh: Mesh) => {
      if (!mesh.count) return;
      begin(programs.battle);
      gl.uniform1i(programs.battle.u('noiseTex'), 3);
      gl.uniform1f(programs.battle.u('size'), PIECE_PX * pieceScale(this.small / z) * this.small);
      this.instances(mesh);
    };
    battle(m.fire);
    pictures(m.armies);
    battle(m.smoke);
    gl.bindVertexArray(null);
  }

  // ---- WebGL, in small pieces ----

  private program(vs: string, fs: string): Program {
    const { gl } = this, p = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const known = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      u(name) {
        if (!known.has(name)) known.set(name, gl.getUniformLocation(p, name));
        return known.get(name)!;
      },
    };
  }

  private use(pr: Program, cam: number[], view: number[]): void {
    const { gl } = this;
    gl.useProgram(pr.p);
    gl.uniform3f(pr.u('cam'), cam[0], cam[1], cam[2]);
    gl.uniform2f(pr.u('view'), view[0], view[1]);
    gl.uniform2f(pr.u('worldSize'), this.world.width, this.world.height);
    // kept small: a phone's shader loses the fractions of a large number
    gl.uniform1f(pr.u('time'), this.time % 3600);
  }

  /** the whole world onto a texture; the negative height turns it over, so the north edge lands on row 0 */
  private useBake(pr: Program, w: number, h: number): void {
    this.use(pr, [this.world.width / 2, this.world.height / 2, w / this.world.width], [w, -h]);
  }

  private bind(unit: number, t: WebGLTexture | null): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, t);
  }

  private texture(filter: number): WebGLTexture {
    const { gl } = this, t = gl.createTexture()!;
    this.bind(0, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private drawInto(t: WebGLTexture, w: number, h: number, paint: () => void): void {
    const { gl } = this, fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    paint();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
  }

  private provinceGrid(w: number, h: number): Int16Array {
    const { gl } = this, t = this.texture(gl.NEAREST), px = new Uint8Array(w * h * 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const pr = this.program(S.LAND_VS, S.ID_FS);
    this.drawInto(t, w, h, () => {
      this.useBake(pr, w, h);
      this.triangles(this.meshes.land);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    });
    gl.deleteTexture(t);
    gl.deleteProgram(pr.p);
    const ids = new Int16Array(w * h);
    for (let i = 0; i < ids.length; i++) ids[i] = px[i * 4] + px[i * 4 + 1] * 256 - 1;
    return ids;
  }

  /** a vertex array over one buffer; `parts` are the attribute sizes in order; divisor 1 for instances */
  private mesh(data: readonly number[], parts: number[], divisor: 0 | 1): Mesh {
    const { gl } = this, vao = gl.createVertexArray()!, buffer = gl.createBuffer()!, stride = parts.reduce((a, b) => a + b, 0);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    parts.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(i, divisor);
      offset += n;
    });
    const m: Mesh = { vao, buffer, stride, count: 0 };
    this.fill(m, data);
    return m;
  }

  private fill(m: Mesh, data: readonly number[]): void {
    m.count = data.length / m.stride;
    if (!m.count) return;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, m.buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(data), this.gl.DYNAMIC_DRAW);
  }

  private triangles(m: Mesh): void {
    this.gl.bindVertexArray(m.vao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, m.count);
  }

  private instances(m: Mesh): void {
    this.gl.bindVertexArray(m.vao);
    this.gl.drawArraysInstanced(this.gl.TRIANGLE_STRIP, 0, 4, m.count);
  }
}

export { SEA_COLOR };
const key = (paved: Scene['paved']): string => paved?.map((p) => p.join('-')).join(',') ?? '';

/** soft noise that repeats without a seam */
function tilingNoise(size: number): Uint8Array {
  let seed = 7;
  const next = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const sum = new Float32Array(size * size);
  for (let cells = 8, weight = 0.5; cells <= 64; cells *= 2, weight /= 2) {
    const grid = Float32Array.from({ length: cells * cells }, next), step = cells / size;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const gx = x * step, gy = y * step, x0 = Math.floor(gx), y0 = Math.floor(gy);
        const fx = smooth(0, 1, gx - x0), fy = smooth(0, 1, gy - y0), x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
        const top = grid[y0 * cells + x0] * (1 - fx) + grid[y0 * cells + x1] * fx, low = grid[y1 * cells + x0] * (1 - fx) + grid[y1 * cells + x1] * fx;
        sum[y * size + x] += (top * (1 - fy) + low * fy) * weight;
      }
  }
  return Uint8Array.from(sum, (v) => Math.round((v / 0.9375) * 255));
}
