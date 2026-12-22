// The world map drawn with WebGL2: everything still lives in GPU buffers, so a frame is a handful of draw calls whatever the zoom.
import { landColor, staticLayerSpec } from '../../src/game/map/staticLayer';
import { coastalProvinces } from '../../src/game/map/towns';
import { legPoint, type LegKind } from '../../src/game/map/roads';
import { SIDE_COLOR } from '../../src/game/map/relations';
import { insideShapes } from '../../src/game/mapModel';
import { loadSprites, unitSprite, type SpriteName } from '../../src/game/art/sprites';
import { sample, Segments, triangulate, type P } from './geom';
import { capitals, colors, findPath, makeArmies, nationLabels, owners, PLAYER, rnd, sides, terrain, world, type Army } from './scene';
import * as S from './shaders';

const SPRITES: SpriteName[] = ['forest', 'mountains', 'hills', 'capital', 'town', 'quay', 'soldier', 'cavalry', 'cannon', 'engineer', 'mountain', 'armored'];
const TEX_W = 4096;
const MAX_SCALE = 1.1; // px per km
const W = world.width, H = world.height;

export interface Hit {
  province: number | null;
  army: Army | null;
}
export interface GlMap {
  destroy(): void;
  /** milliseconds from start to the first frame */
  loadMs: number;
  renderer: string;
}
type Rect = [number, number, number, number];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

export async function createGlMap(canvas: HTMLCanvasElement, onHover: (hit: Hit, x: number, y: number) => void): Promise<GlMap> {
  const t0 = performance.now();
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!context) throw new Error('WebGL2 saknas i den här webbläsaren.');
  const gl = context;
  const [sprites] = await Promise.all([loadSprites(SPRITES, 256), document.fonts.load('600 40px Cinzel'), document.fonts.load('500 24px "EB Garamond"')]);

  // ---- small helpers ----
  const undo: (() => void)[] = [];
  function program(vs: string, fs: string) {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const cache = new Map<string, WebGLUniformLocation | null>();
    const u = (n: string): WebGLUniformLocation | null => {
      if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n));
      return cache.get(n)!;
    };
    return { p, u };
  }
  type Program = ReturnType<typeof program>;
  interface Mesh {
    vao: WebGLVertexArrayObject;
    count: number;
    set(d: Float32Array): void;
  }
  /** a vertex array over one float buffer; `parts` are the attribute sizes in order; divisor 1 for instances */
  function mesh(data: Float32Array, parts: number[], divisor: 0 | 1): Mesh {
    const vao = gl.createVertexArray()!, buf = gl.createBuffer();
    const stride = parts.reduce((a, b) => a + b, 0);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let off = 0;
    parts.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, off * 4);
      gl.vertexAttribDivisor(i, divisor);
      off += n;
    });
    const m: Mesh = {
      vao,
      count: data.length / stride,
      set(d) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
        m.count = d.length / stride;
      },
    };
    return m;
  }
  function texture(filter: number, target: number = gl.TEXTURE_2D) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(target, t);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  const bind = (unit: number, tex: WebGLTexture | null, target: number = gl.TEXTURE_2D) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, tex);
  };

  // ---- land ----
  const land: number[] = [];
  for (const p of world.provinces)
    for (const poly of p.shape) for (const i of triangulate(poly[0])) land.push(poly[0][i][0], poly[0][i][1], p.id);
  const landMesh = mesh(new Float32Array(land), [2, 1], 0);
  const fillData = new Uint8Array(world.provinces.length * 4), roughData = new Uint8Array(world.provinces.length * 4);
  const ROUGH = { mountain: 255, forest: 105, plain: 48, coast: 62 };
  world.provinces.forEach((_, i) => {
    const pale = rgb(landColor(colors[owners[i]])), own = rgb(colors[owners[i]]);
    // a little more of the nation's own colour than today's flat pastel: the relief needs something to work on
    pale.forEach((v, k) => (fillData[i * 4 + k] = Math.round(255 * (v * 0.72 + own[k] * 0.28))));
    fillData[i * 4 + 3] = owners[i];
    roughData[i * 4] = ROUGH[terrain[i]];
  });
  const dataTexture = (d: Uint8Array) => {
    const t = texture(gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, world.provinces.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    return t;
  };
  const fillTex = dataTexture(fillData), roughTex = dataTexture(roughData);

  // ---- baked once: distance to the nearest border or coast, and the relief ----
  const TEX_H = Math.round((TEX_W * H) / W);
  function target(w: number, h: number, ids: boolean) {
    const tex = texture(ids ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
    if (ids) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fb };
  }
  const use = (pr: Program, cam: number[], view: number[], time: number) => {
    gl.useProgram(pr.p);
    gl.uniform3f(pr.u('cam'), cam[0], cam[1], cam[2]);
    gl.uniform2f(pr.u('view'), view[0], view[1]);
    gl.uniform2f(pr.u('worldSize'), W, H);
    gl.uniform1f(pr.u('time'), time);
  };
  // a negative view height turns the picture over, so the north edge lands on texture row 0
  const useBake = (pr: Program, w: number, h: number) => use(pr, [W / 2, H / 2, w / W], [w, -h], 0);
  gl.disable(gl.BLEND);

  const idTarget = target(TEX_W, TEX_H, true);
  useBake(program(S.LAND_VS, S.ID_FS), TEX_W, TEX_H);
  gl.bindVertexArray(landMesh.vao);
  gl.drawArrays(gl.TRIANGLES, 0, landMesh.count);
  const ids = new Uint8Array(TEX_W * TEX_H * 4);
  gl.readPixels(0, 0, TEX_W, TEX_H, gl.RGBA, gl.UNSIGNED_BYTE, ids);
  gl.deleteFramebuffer(idTarget.fb);
  gl.deleteTexture(idTarget.tex);

  const borderTex = texture(gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, TEX_W, TEX_H, 0, gl.RED, gl.UNSIGNED_BYTE, borderDistance(ids, TEX_W, TEX_H, W / TEX_W));

  const roughH = Math.round(TEX_H / 4), rough = target(1024, roughH, false);
  const roughProgram = program(S.LAND_VS, S.ROUGH_FS);
  useBake(roughProgram, 1024, roughH);
  bind(0, roughTex);
  gl.uniform1i(roughProgram.u('roughTex'), 0);
  gl.drawArrays(gl.TRIANGLES, 0, landMesh.count);
  bind(0, rough.tex);
  gl.generateMipmap(gl.TEXTURE_2D);

  const relief = target(TEX_W, TEX_H, false);
  const reliefProgram = program(S.FULLSCREEN_VS, S.RELIEF_FS);
  useBake(reliefProgram, TEX_W, TEX_H);
  bind(0, rough.tex);
  gl.uniform1i(reliefProgram.u('roughMap'), 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  bind(0, relief.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // ---- lines ----
  const lineMesh = (s = new Segments()) => mesh(new Float32Array(s.data), [4, 1], 1);
  const curve = (a: number, b: number, kind: LegKind, from = 0): P[] => {
    const p = world.provinces[a].center as P, q = world.provinces[b].center as P;
    return sample((t) => legPoint(p, q, t, kind), 10, from);
  };
  const seg = { province: new Segments(), nation: new Segments(), coast: new Segments(), river: new Segments(), road: new Segments(), track: new Segments(), sea: new Segments() };
  for (const p of world.provinces) {
    for (const poly of p.shape) seg.province.add(poly[0]);
    for (const l of p.links) {
      if (l.to < p.id) continue;
      (l.sea ? seg.sea : seg.road).add(curve(p.id, l.to, 'road'));
      if (l.track) seg.track.add(curve(p.id, l.to, 'track'));
    }
  }
  for (const n of world.nations) for (const poly of n.outline) for (const ring of poly) seg.nation.add(ring);
  for (const poly of world.land) for (const ring of poly) seg.coast.add(ring);
  for (const r of world.rivers ?? []) seg.river.add(r);
  const lines = {
    province: lineMesh(seg.province), nation: lineMesh(seg.nation), coast: lineMesh(seg.coast), river: lineMesh(seg.river),
    road: lineMesh(seg.road), track: lineMesh(seg.track), sea: lineMesh(seg.sea), route: lineMesh(), selected: lineMesh(),
  };

  // ---- pictures ----
  const art = texture(gl.LINEAR_MIPMAP_LINEAR, gl.TEXTURE_2D_ARRAY);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, 256, 256, SPRITES.length);
  // through a canvas: the unpack setting does not reach a finished bitmap
  const pad = document.createElement('canvas');
  pad.width = pad.height = 256;
  const padCtx = pad.getContext('2d')!;
  SPRITES.forEach((name, i) => {
    padCtx.clearRect(0, 0, 256, 256);
    padCtx.drawImage(sprites.get(name)!, 0, 0, 256, 256);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 256, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, pad);
  });
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  const layer = (n: SpriteName) => SPRITES.indexOf(n);

  const decor: number[] = [];
  for (const op of staticLayerSpec(world, owners, colors, { terrain }).drawOps)
    if (op.kind === 'sprite') {
      decor.push(op.x, op.y, 0, 0, -op.w * 0.95, -op.w * 0.3, -1, 0.8);
      decor.push(op.x, op.y, 0, 0, -op.w, -op.w, layer(op.sprite), 1);
    }
  const decorMesh = mesh(new Float32Array(decor), [2, 4, 2], 1);
  const townMesh = mesh(new Float32Array(0), [2, 4, 2], 1);
  const armyMesh = mesh(new Float32Array(0), [2, 4, 2], 1);
  const isCapital = new Set(capitals), coastal = coastalProvinces(world);
  let townStep = NaN;
  /** the towns keep their size on screen, so they are laid out again when the zoom has moved a step */
  function layTowns(s: number) {
    const step = Math.round(Math.log2(s) * 8);
    if (step === townStep) return;
    townStep = step;
    const z = 2 ** (step / 8), d: number[] = [];
    for (const p of world.provinces) {
      const nation = isCapital.has(p.id);
      const px = nation ? Math.min(46, 12 + z * 110) : Math.min(34, Math.sqrt(p.areaKm2) * z * 0.26);
      if (px < 9 || s < 0.06) continue; // with the world in view the names say enough
      const [x, y] = p.center;
      d.push(x, y, 0, -1, px * 1.05, px * 0.4, -1, 1);
      if (coastal.has(p.id) && px > 24) d.push(x, y, px * 0.72, 1, px * 0.6, px * 0.6, layer('quay'), 1);
      d.push(x, y, 0, 2, px, px, layer(nation ? 'capital' : 'town'), 1);
    }
    townMesh.set(new Float32Array(d));
  }

  // ---- names and number badges on one atlas ----
  const ATLAS = 4096;
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = ATLAS;
  const ctx = sheet.getContext('2d')!;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  let ax = 0, ay = 0, rowH = 0;
  function put(width: number, height: number, paint: (cx: number, cy: number) => void): Rect {
    const w = Math.ceil(width), h = Math.ceil(height);
    if (ax + w > ATLAS) (ax = 0), (ay += rowH + 2), (rowH = 0);
    if (ay + h > ATLAS) throw new Error('atlas full');
    paint(ax + w / 2, ay + h / 2);
    const r: Rect = [ax / ATLAS, ay / ATLAS, (ax + w) / ATLAS, (ay + h) / ATLAS];
    ax += w + 2;
    rowH = Math.max(rowH, h);
    return r;
  }
  const write = (text: string, x: number, y: number, halo: string, haloPx: number, ink: string) => {
    ctx.strokeStyle = halo;
    ctx.lineWidth = haloPx;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = ink;
    ctx.fillText(text, x, y);
  };
  const names: number[] = [];
  const NAME_PX = 44;
  ctx.font = `600 ${NAME_PX}px Cinzel, Georgia, serif`;
  ctx.letterSpacing = `${NAME_PX * 0.12}px`;
  for (const l of nationLabels()) {
    const w = ctx.measureText(l.text).width + 16, h = NAME_PX * 1.35;
    const r = put(w, h, (x, y) => write(l.text, x, y, 'rgba(255,250,235,0.55)', 5, '#23180d'));
    const km = l.size / NAME_PX, long = w * km, tall = h * km, bend = long * 0.055;
    const c = Math.cos((l.angle * Math.PI) / 180), s = Math.sin((l.angle * Math.PI) / 180);
    const at = (t: number, side: number) => {
      const x = (t - 0.5) * long, y = side * tall + bend * ((t - 0.5) ** 2 * 4 - 0.5);
      return [l.x + x * c - y * s, l.y + x * s + y * c, r[0] + (r[2] - r[0]) * t, side < 0 ? r[1] : r[3], l.size];
    };
    const n = 14;
    for (let i = 0; i < n; i++) {
      const [a, b, d, e] = [at(i / n, -0.5), at((i + 1) / n, -0.5), at(i / n, 0.5), at((i + 1) / n, 0.5)];
      names.push(...a, ...b, ...d, ...b, ...e, ...d);
    }
  }
  const nameMesh = mesh(new Float32Array(names), [2, 2, 1], 0);
  const tags: number[] = [];
  ctx.letterSpacing = '0px';
  for (const p of world.provinces) {
    const nation = isCapital.has(p.id);
    ctx.font = `${nation ? 600 : 500} 26px "EB Garamond", Georgia, serif`;
    const w = Math.ceil(ctx.measureText(p.name).width + 8);
    const r = put(w, 34, (x, y) => write(p.name, x, y, 'rgba(255,252,240,0.85)', 5, '#2a1d12'));
    const k = 0.56; // px on screen per atlas px
    // a name comes in when its province has room for it
    const from = Math.max(nation ? 0.13 : 0.24, (w * k * 0.72) / Math.sqrt(p.areaKm2));
    tags.push(p.center[0], p.center[1], 0, 13, w * k, 34 * k, ...r, Math.min(from, 0.9));
  }
  const tagMesh = mesh(new Float32Array(tags), [2, 4, 4, 1], 1);
  const badges = new Map<string, Rect>();
  const badge = (a: Army): Rect => {
    const side = sides[a.owner], key = side + a.units;
    let r = badges.get(key);
    if (!r) {
      r = put(60, 40, (x, y) => {
        ctx.fillStyle = SIDE_COLOR[side];
        ctx.strokeStyle = '#2a1d12';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x - 27, y - 17, 54, 34, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = side === 'enemy' || side === 'ally' ? '#fff' : '#2a1d12';
        ctx.fillText(String(a.units), x, y + 1);
      });
      badges.set(key, r);
    }
    return r;
  };
  const armies = makeArmies();
  ctx.font = '600 28px "EB Garamond", Georgia, serif';
  armies.forEach(badge);
  const badgeMesh = mesh(new Float32Array(0), [2, 4, 4, 1], 1);
  const atlas = texture(gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
  gl.generateMipmap(gl.TEXTURE_2D);
  sheet.width = sheet.height = 1; // its pixels are on the GPU now

  const programs = {
    sea: program(S.FULLSCREEN_VS, S.SEA_FS), land: program(S.LAND_VS, S.LAND_FS), line: program(S.LINE_VS, S.LINE_FS),
    sprite: program(S.SPRITE_VS, S.SPRITE_FS), name: program(S.NAME_VS, S.TEXT_FS), tag: program(S.TAG_VS, S.TEXT_FS),
  };

  // ---- camera ----
  let vw = 1, vh = 1;
  const cam = { x: W / 2, y: H / 2, s: 0.001 };
  let goal = 0.001; // the zoom it is on its way to
  /** the map point that stays under the pointer while the zoom moves */
  let anchor: { px: number; py: number; x: number; y: number } | null = null;
  const speed = { x: 0, y: 0 };
  let flight: { x: number; y: number; s: number } | null = null;
  const keys = new Set<string>();
  const fit = () => Math.min(MAX_SCALE, Math.max(vw / (W * 1.02), vh / (H * 1.06)));
  const clampCam = () => {
    cam.s = Math.max(fit(), Math.min(MAX_SCALE, cam.s));
    const hw = vw / 2 / cam.s, hh = vh / 2 / cam.s;
    cam.x = hw * 2 >= W * 1.02 ? W / 2 : Math.max(hw - W * 0.01, Math.min(W * 1.01 - hw, cam.x));
    cam.y = hh * 2 >= H * 1.06 ? H / 2 : Math.max(hh - H * 0.03, Math.min(H * 1.03 - hh, cam.y));
  };
  const toKm = (px: number, py: number): P => [cam.x + (px - vw / 2) / cam.s, cam.y + (py - vh / 2) / cam.s];
  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    vw = Math.max(1, r.width);
    vh = Math.max(1, r.height);
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    clampCam();
    goal = Math.max(goal, fit());
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  undo.push(() => observer.disconnect());
  resize();
  const home = world.provinces[capitals[PLAYER]].center;

  // ---- armies ----
  const KM_PER_SECOND = 14;
  const kmOf = (a: number, b: number) => world.provinces[a].links.find((l) => l.to === b)?.km ?? 100;
  const share = (a: Army) => Math.min(1, a.gone / kmOf(a.at, a.path[0]));
  const place = (a: Army): P => {
    const from = world.provinces[a.at].center as P;
    return a.path.length ? legPoint(from, world.provinces[a.path[0]].center as P, share(a), 'road') : from;
  };
  let selected: Army | null = null, selectedProvince = -1;
  let hit: Hit = { province: null, army: null };
  function march(dt: number) {
    for (const a of armies) {
      if (!a.path.length) {
        // the others wander inside their own country, so that there is something to look at
        if (a.owner !== PLAYER && rnd() < dt * 0.12) {
          const roads = world.provinces[a.at].links.filter((l) => !l.sea && owners[l.to] === a.owner);
          if (roads.length) (a.path = [roads[Math.floor(rnd() * roads.length)].to]), (a.gone = 0);
        }
        continue;
      }
      a.gone += KM_PER_SECOND * dt;
      const km = kmOf(a.at, a.path[0]);
      if (a.gone >= km) (a.at = a.path.shift()!), (a.gone = a.path.length ? a.gone - km : 0);
    }
  }
  const pieceSize = () => Math.max(17, Math.min(50, 14 + cam.s * 70));
  const drawn: { a: Army; at: P; dx: number }[] = [];
  function layArmies() {
    drawn.length = 0;
    const standing = new Map<number, number>();
    const px = pieceSize(), hw = (vw / 2 + 120) / cam.s, hh = (vh / 2 + 80) / cam.s;
    // until the view is close only the armies that matter to the player are shown: the player's own, allies and enemies
    const far = cam.s < 0.24;
    for (const a of armies) {
      if (far && sides[a.owner] === 'neutral') continue;
      const at = place(a);
      if (Math.abs(at[0] - cam.x) > hw || Math.abs(at[1] - cam.y) > hh) continue;
      let dx = 0;
      if (!a.path.length) {
        const n = standing.get(a.at) ?? 0;
        standing.set(a.at, n + 1);
        dx = (n + 1) * px * 0.95; // beside the town, not on it
      }
      drawn.push({ a, at, dx });
    }
    drawn.sort((p, q) => p.at[1] - q.at[1]);
    const d: number[] = [], b: number[] = [];
    const k = Math.max(0.42, Math.min(0.56, 0.3 + cam.s));
    for (const { a, at, dx } of drawn) {
      const step = a.path.length ? Math.abs(Math.sin(a.gone * 0.45)) * px * 0.045 : 0;
      if (a === selected) d.push(at[0], at[1], dx, -px * 0.04, px * 1.35, px * 0.62, -2, 1);
      d.push(at[0], at[1], dx + px * 0.05, -px * 0.03, px * 0.95, px * 0.36, -1, 1);
      d.push(at[0], at[1], dx, px * 0.04 - step, px, px, layer(unitSprite(a.lead)), 1);
      b.push(at[0], at[1], dx, -px * 0.98 - 5, 60 * k, 40 * k, ...badge(a), 0);
    }
    armyMesh.set(new Float32Array(d));
    badgeMesh.set(new Float32Array(b));
  }
  function layRoute() {
    const s = new Segments();
    if (selected?.path.length) {
      const pts = curve(selected.at, selected.path[0], 'road', share(selected));
      for (let i = 1; i < selected.path.length; i++) pts.push(...curve(selected.path[i - 1], selected.path[i], 'road').slice(1));
      s.add(pts);
    }
    if (s.data.length || lines.route.count) lines.route.set(new Float32Array(s.data));
  }

  // ---- pointing ----
  const boxes = world.provinces.map((p): Rect => {
    const xs = p.shape.flatMap((s) => s[0].map((v) => v[0])), ys = p.shape.flatMap((s) => s[0].map((v) => v[1]));
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  function look(px: number, py: number): Hit {
    const size = pieceSize();
    let army: Army | null = null;
    for (const o of drawn) {
      const x = (o.at[0] - cam.x) * cam.s + vw / 2 + o.dx, y = (o.at[1] - cam.y) * cam.s + vh / 2;
      if (Math.abs(px - x) < size * 0.5 && py < y + 4 && py > y - size - 16) army = o.a; // the last one drawn is in front
    }
    const [x, y] = toKm(px, py);
    const i = boxes.findIndex((b, k) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && insideShapes(world.provinces[k].shape, x, y));
    return { province: i < 0 ? null : i, army };
  }
  function pick(h: Hit) {
    selected = h.army;
    selectedProvince = h.army ? -1 : (h.province ?? -1);
    const s = new Segments();
    if (selectedProvince >= 0) for (const poly of world.provinces[selectedProvince].shape) s.add(poly[0]);
    lines.selected.set(new Float32Array(s.data));
  }

  // mouse events (not pointer events), like the d3-zoom of today's map: the measurement can drive both the same way
  let mouse = { x: 0, y: 0, inside: false };
  let drag: { x: number; y: number; moved: number; t: number } | null = null;
  const local = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const on = <T extends Event>(el: EventTarget, type: string, fn: (e: T) => void, opts?: AddEventListenerOptions) => {
    el.addEventListener(type, fn as EventListener, opts);
    undo.push(() => el.removeEventListener(type, fn as EventListener, opts));
  };
  const zoomTo = (s: number, px: number, py: number) => {
    flight = null;
    goal = Math.max(fit(), Math.min(MAX_SCALE, s));
    const [x, y] = toKm(px, py);
    anchor = { px, py, x, y };
    speed.x = speed.y = 0;
  };
  on<WheelEvent>(canvas, 'wheel', (e) => {
    e.preventDefault();
    const [x, y] = local(e);
    const delta = e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode ? 400 : 1);
    zoomTo(goal * Math.exp(-delta * 0.0019 * (e.ctrlKey ? 5 : 1)), x, y);
  }, { passive: false });
  on<MouseEvent>(canvas, 'mousedown', (e) => {
    canvas.focus();
    if (e.button !== 0) return;
    const [x, y] = local(e);
    drag = { x, y, moved: 0, t: performance.now() };
    flight = anchor = null;
    goal = cam.s;
    speed.x = speed.y = 0;
  });
  on<MouseEvent>(window, 'mousemove', (e) => {
    const [x, y] = local(e);
    mouse = { x, y, inside: e.target === canvas };
    if (!drag) return;
    const dx = x - drag.x, dy = y - drag.y, now = performance.now(), dt = Math.max(4, now - drag.t) / 1000;
    cam.x -= dx / cam.s;
    cam.y -= dy / cam.s;
    speed.x = speed.x * 0.6 - (dx / dt) * 0.4;
    speed.y = speed.y * 0.6 - (dy / dt) * 0.4;
    drag = { x, y, moved: drag.moved + Math.abs(dx) + Math.abs(dy), t: now };
    if (drag.moved > 4) canvas.style.cursor = 'grabbing';
  });
  on<MouseEvent>(window, 'mouseup', (e) => {
    if (!drag || e.button !== 0) return;
    if (performance.now() - drag.t > 60) speed.x = speed.y = 0; // held still before letting go
    if (drag.moved <= 4) (speed.x = speed.y = 0), pick(look(drag.x, drag.y));
    drag = null;
  });
  on<MouseEvent>(canvas, 'mouseleave', () => (mouse.inside = false));
  on<MouseEvent>(canvas, 'contextmenu', (e) => {
    e.preventDefault();
    const [x, y] = local(e);
    const to = look(x, y).province;
    if (!selected || selected.owner !== PLAYER || to === null) return;
    // a step under way is finished first
    const under = selected.path.length > 0, from = under ? selected.path[0] : selected.at;
    const path = findPath(from, to);
    if (under) selected.path = [from, ...path];
    else (selected.path = path), (selected.gone = 0);
  });
  on<KeyboardEvent>(window, 'keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === '+' || k === '=') zoomTo(goal * 1.5, vw / 2, vh / 2);
    else if (k === '-') zoomTo(goal / 1.5, vw / 2, vh / 2);
    else if (k === 'h') flight = { x: home[0], y: home[1], s: 0.42 };
    else if (k === '0') flight = { x: W / 2, y: H / 2, s: fit() };
    else if (k === 'escape') pick({ province: null, army: null });
    else keys.add(k);
  });
  on<KeyboardEvent>(window, 'keyup', (e) => keys.delete(e.key.toLowerCase()));
  on(window, 'blur', () => {
    keys.clear();
    drag = null;
  });

  function moveCamera(dt: number) {
    const right = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
    const down = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'));
    if (right || down) {
      flight = anchor = null;
      goal = cam.s;
      const k = Math.min(1, dt * 12);
      speed.x += (right * 900 - speed.x) * k;
      speed.y += (down * 900 - speed.y) * k;
    }
    if (flight) {
      const k = 1 - Math.exp(-dt * 4.5), before = cam.s;
      cam.s *= (flight.s / cam.s) ** k;
      // the centre closes in as the zoom does, so the target does not swing out of view on the way
      const zoomShare = Math.abs(Math.log(flight.s / before)) > 0.01 ? Math.min(1, (1 / before - 1 / cam.s) / (1 / before - 1 / flight.s)) : k;
      const m = Math.max(k, zoomShare);
      cam.x += (flight.x - cam.x) * m;
      cam.y += (flight.y - cam.y) * m;
      goal = cam.s;
      if (Math.abs(Math.log(flight.s / cam.s)) < 0.002 && m > 0.99) flight = null;
      else if (Math.abs(Math.log(flight.s / cam.s)) < 0.002 && Math.hypot(flight.x - cam.x, flight.y - cam.y) * cam.s < 0.5) flight = null;
    } else if (anchor) {
      cam.s *= (goal / cam.s) ** (1 - Math.exp(-dt * 14));
      if (Math.abs(Math.log(goal / cam.s)) < 0.001) cam.s = goal;
      cam.x = anchor.x - (anchor.px - vw / 2) / cam.s;
      cam.y = anchor.y - (anchor.py - vh / 2) / cam.s;
      if (cam.s === goal) anchor = null;
    } else if (!drag) {
      cam.x += (speed.x * dt) / cam.s;
      cam.y += (speed.y * dt) / cam.s;
      if (!right && !down) (speed.x *= Math.exp(-dt * 5)), (speed.y *= Math.exp(-dt * 5));
    }
    clampCam();
  }

  // ---- a frame ----
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const line = (m: Mesh, color: string, alpha: number, width: number, o: { dash?: [number, number, number]; cap?: boolean; shift?: [number, number] } = {}) => {
    if (alpha <= 0.01 || !m.count) return;
    const { u } = programs.line;
    gl.uniform4f(u('ink'), ...rgb(color), alpha);
    gl.uniform1f(u('width'), width);
    gl.uniform1f(u('cap'), o.cap ? 1 : 0);
    gl.uniform2f(u('shift'), ...(o.shift ?? ([0, 0] as const)));
    gl.uniform3f(u('dash'), ...(o.dash ?? ([0, 0, 0] as const)));
    gl.bindVertexArray(m.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m.count);
  };
  const instanced = (m: Mesh) => {
    if (!m.count) return;
    gl.bindVertexArray(m.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m.count);
  };
  let time = 0, last = 0, raf = 0;
  function draw() {
    const s = cam.s;
    const begin = (pr: Program) => use(pr, [cam.x, cam.y, s], [vw, vh], time);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    bind(0, borderTex);
    bind(1, relief.tex);
    bind(2, fillTex);
    bind(3, atlas);
    bind(4, art, gl.TEXTURE_2D_ARRAY);
    begin(programs.sea);
    gl.uniform1i(programs.sea.u('borderTex'), 0);
    gl.bindVertexArray(landMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const thick = 0.7 + 0.9 * smooth(0.03, 0.4, s);
    begin(programs.line);
    line(lines.sea, '#3f6c80', 0.55 * smooth(0.04, 0.09, s), 1.2, { dash: [7, 6, 0] });
    // the land's shadow on the water lifts it off the sea
    line(lines.coast, '#24424f', 0.35, 3 + 5 * smooth(0.05, 0.5, s), { shift: [1.5 * thick, 2.2 * thick] });

    begin(programs.land);
    const { u } = programs.land;
    gl.uniform1i(u('borderTex'), 0);
    gl.uniform1i(u('reliefTex'), 1);
    gl.uniform1i(u('fillTex'), 2);
    gl.uniform1i(u('hover'), hit.province ?? -1);
    gl.uniform1i(u('hoverNation'), hit.province === null ? -1 : owners[hit.province]);
    gl.uniform1i(u('selected'), selectedProvince);
    gl.bindVertexArray(landMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, landMesh.count);

    begin(programs.line);
    line(lines.river, '#4f86a6', 0.9 * smooth(0.02, 0.07, s), 0.8 + 2.4 * smooth(0.05, 0.7, s));
    line(lines.province, '#fff8e4', 0.32 + 0.3 * smooth(0.06, 0.3, s), 0.6 + 0.5 * smooth(0.05, 0.3, s));
    const road = smooth(0.05, 0.12, s);
    line(lines.road, '#5f5446', 0.75 * road, 1.2 + 3 * smooth(0.12, 0.8, s));
    line(lines.road, '#eadfc4', road * smooth(0.14, 0.24, s), 0.4 + 2.2 * smooth(0.14, 0.8, s));
    line(lines.track, '#6b5a43', 0.8 * smooth(0.12, 0.2, s), 1.1 + 0.6 * smooth(0.2, 0.8, s), { dash: [4, 4, 0] });
    line(lines.nation, '#4a3f33', 1, thick * 1.35, { cap: true });
    line(lines.coast, '#3f5a66', 1, thick, { cap: true });
    line(lines.selected, '#7a5410', 1, 4.4, { cap: true });
    line(lines.selected, '#ffe08a', 1, 2.4, { cap: true });
    layRoute();
    line(lines.route, '#4a3110', 1, 6, { cap: true });
    line(lines.route, '#ffd766', 1, 3.2, { dash: [11, 7, (time * 26) % 18] });

    begin(programs.sprite);
    gl.uniform1i(programs.sprite.u('art'), 4);
    gl.uniform2f(programs.sprite.u('fade'), 0.07, 0.13);
    if (s > 0.07) instanced(decorMesh);
    layTowns(s);
    instanced(townMesh);

    begin(programs.tag);
    gl.uniform1i(programs.tag.u('atlas'), 3);
    if (s > 0.12) instanced(tagMesh);
    begin(programs.name);
    gl.uniform1i(programs.name.u('atlas'), 3);
    gl.bindVertexArray(nameMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, nameMesh.count);

    layArmies();
    begin(programs.sprite);
    instanced(armyMesh);
    begin(programs.tag);
    instanced(badgeMesh);
    gl.bindVertexArray(null);
  }
  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    time += dt;
    moveCamera(dt);
    march(dt);
    draw();
    const dragging = drag !== null && drag.moved > 4;
    hit = mouse.inside && !dragging ? look(mouse.x, mouse.y) : { province: null, army: null };
    if (!drag) canvas.style.cursor = hit.army ? 'pointer' : 'grab';
    onHover(hit, mouse.x, mouse.y);
  }
  draw();
  gl.finish();
  const loadMs = performance.now() - t0, failed = gl.getError();
  if (failed) console.error('WebGL error', failed);
  raf = requestAnimationFrame(tick);

  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    loadMs,
    renderer: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'okänt grafikkort',
    destroy() {
      cancelAnimationFrame(raf);
      undo.forEach((f) => f());
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/** km from every texel to the nearest texel of another owner (or the coast), two km a step, by a two-pass chamfer */
function borderDistance(ids: Uint8Array, w: number, h: number, kmPerTexel: number): Uint8Array {
  const owner = new Int16Array(w * h);
  for (let i = 0; i < owner.length; i++) {
    const id = ids[i * 4] + ids[i * 4 + 1] * 256;
    owner[i] = id ? owners[id - 1] : -1;
  }
  const d = new Float32Array(w * h).fill(1e6);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = owner[i];
      if ((x + 1 < w && o !== owner[i + 1]) || (y + 1 < h && o !== owner[i + w]) || (x > 0 && o !== owner[i - 1]) || (y > 0 && o !== owner[i - w])) d[i] = 0.5;
    }
  const D = Math.SQRT2;
  for (let y = 1; y < h; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      d[i] = Math.min(d[i], d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + D, d[i - w + 1] + D);
    }
  for (let y = h - 2; y >= 0; y--)
    for (let x = w - 2; x > 0; x--) {
      const i = y * w + x;
      d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + D, d[i + w - 1] + D);
    }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(255, (d[i] * kmPerTexel) / 2);
  return out;
}
