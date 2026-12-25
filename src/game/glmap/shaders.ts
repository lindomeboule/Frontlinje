// The shaders of the GPU map. Map positions are km; `cam` is centre x, centre y, px per km; `view` is the canvas in css px.
//
// `stateTex` holds what is so of each province right now, three texels each:
//   row 0: the land's colour, and its owner
//   row 1: the colour of its rim (friend or foe), and flags: 1 fog, 2 an order can end here, 4 the rim has a colour of its own
//   row 2: the colour it had before it changed hands, and how far the new one has spread over it (1: all the way)
import { FIELD_KM } from './field';

const FAR = `${(255 * FIELD_KM).toFixed(1)}`;
const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 cam; uniform vec2 view; uniform vec2 worldSize; uniform float time;
vec4 project(vec2 km, vec2 px) { vec2 p = (km - cam.xy) * cam.z + px; return vec4(p.x / view.x * 2.0, -p.y / view.y * 2.0, 0.0, 1.0); }
`;
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
const STATE = `
uniform sampler2D stateTex;
int ownerOf(float id) { return id < 0.0 ? -1 : int(texelFetch(stateTex, ivec2(int(id + 0.5), 0), 0).a * 255.0 + 0.5); }
int flagsOf(float id) { return id < 0.0 ? 0 : int(texelFetch(stateTex, ivec2(int(id + 0.5), 1), 0).a * 255.0 + 0.5); }
`;

export const FULLSCREEN_VS = `${HEAD} out vec2 km;
void main() { vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(q * 2.0 - 1.0, 0, 1); km = cam.xy + vec2(q.x - 0.5, 0.5 - q.y) * view / cam.z; }`;

/** the sea: shallow by the coast, deep further out, a few slow rings along the shore and light moving over it */
export const SEA_FS = `${HEAD} in vec2 km; out vec4 color; uniform sampler2D fieldTex, noiseTex;
void main() {
  // past the edge of the map the sea goes on: the distance at the edge and the way out to here
  vec2 inside = clamp(km, vec2(0), worldSize);
  float d = min(texture(fieldTex, inside / worldSize).r * ${FAR} + length(km - inside), ${FAR});
  vec3 c = mix(vec3(0.71, 0.84, 0.85), vec3(0.53, 0.70, 0.77), smoothstep(0.0, 150.0, d));
  c = mix(c, vec3(0.44, 0.62, 0.71), smoothstep(120.0, 500.0, d));
  float wobble = texture(noiseTex, km / 1100.0).r * 14.0;
  float ring = sin((d + wobble) * 0.21 - time * 0.55);
  c += 0.05 * smoothstep(0.72, 1.0, ring) * smoothstep(95.0, 8.0, d) * smoothstep(0.03, 0.12, cam.z);
  float a = texture(noiseTex, km / 1500.0 + vec2(time * 0.0033, time * 0.0013)).r, b = texture(noiseTex, km.yx / 960.0 - vec2(time * 0.0027, time * -0.002)).r;
  c += (a * b - 0.25) * 0.13 * smoothstep(0.05, 0.3, cam.z);
  c *= 1.0 - 0.16 * smoothstep(22.0, 0.0, d);
  color = vec4(c, 1);
}`;

export const LAND_VS = `${HEAD} layout(location=0) in vec2 pos; layout(location=1) in float province;
out vec2 km; flat out int id; void main() { km = pos; id = int(province + 0.5); gl_Position = project(pos, vec2(0)); }`;

/** the land: the nation's colour, light and shade of the relief, a rim along its borders (deeper, or friend or foe), and what is pointed at */
export const LAND_FS = `${HEAD} in vec2 km; flat in int id; out vec4 color;
uniform sampler2D fieldTex, reliefTex, stateTex, noiseTex, placeTex; uniform int hoverNation, hover, selectedNation;
void main() {
  vec4 land = texelFetch(stateTex, ivec2(id, 0), 0), side = texelFetch(stateTex, ivec2(id, 1), 0);
  int nation = int(land.a * 255.0 + 0.5), flags = int(side.a * 255.0 + 0.5);
  vec2 uv = km / worldSize;
  // a few looks at the grid, or its cells show along a slanting border
  vec2 cell = 0.75 / vec2(textureSize(fieldTex, 0));
  float d = (texture(fieldTex, uv + cell).r + texture(fieldTex, uv - cell).r + texture(fieldTex, uv + vec2(cell.x, -cell.y)).r + texture(fieldTex, uv + vec2(-cell.x, cell.y)).r) * 0.25 * ${FAR};
  float relief = (texture(reliefTex, uv).r - 0.5) * 2.0;
  vec3 c = land.rgb;
  // a conquest: the new colour runs out from the town, with a bright edge
  vec4 old = texelFetch(stateTex, ivec2(id, 2), 0);
  float edge = 0.0;
  if (old.a < 1.0) {
    vec4 place = texelFetch(placeTex, ivec2(id, 0), 0);
    float r = length(km - place.xy) / place.z + (texture(noiseTex, km / 260.0).r - 0.5) * 0.3, front = old.a * 1.3;
    c = mix(old.rgb, c, smoothstep(front, front - 0.1, r));
    edge = exp(-pow((r - front) / 0.075, 2.0)) * (1.0 - old.a * old.a);
  }
  float reach = clamp(9.0 / cam.z, 14.0, 70.0), rim = 1.0 - smoothstep(0.0, reach, d);
  c = (flags & 4) != 0 ? mix(c, side.rgb, rim * 0.72) : mix(c, c * c * 0.92, rim * 0.75);
  c *= 1.0 + relief * 0.34;
  c = mix(c, vec3(1.0, 0.97, 0.88), max(relief - 0.12, 0.0) * 0.3);
  c *= 1.0 + (texture(noiseTex, km / 380.0).r - 0.5) * 0.13 * smoothstep(0.12, 0.6, cam.z);
  c = mix(c, vec3(1.0, 0.90, 0.58), edge * 0.85);
  if ((flags & 1) != 0) c = mix(c, vec3(0.36, 0.42, 0.46), 0.27);
  if (nation == selectedNation) c = mix(c, vec3(0.96, 0.84, 0.55), 0.17);
  if (nation == hoverNation) c = mix(c, vec3(1.0, 0.92, 0.70), 0.15);
  if (id == hover) c = mix(c, vec3(1.0, 0.95, 0.78), 0.22);
  if ((flags & 2) != 0) c = mix(c, vec3(0.99, 0.82, 0.42), 0.46);
  color = vec4(c, 1);
}`;

/** made once: the province number of every texel; how rough its ground is */
export const ID_FS = `${HEAD} in vec2 km; flat in int id; out vec4 color; void main() { int v = id + 1; color = vec4(float(v & 255) / 255.0, float(v >> 8) / 255.0, 0, 1); }`;
export const ROUGH_FS = `${HEAD} in vec2 km; flat in int id; out vec4 color; uniform sampler2D roughTex; void main() { color = vec4(texelFetch(roughTex, ivec2(id, 0), 0).r, 0, 0, 1); }`;
/** made for each match (the terrain is its own): light from the north-west over ridges that rise with the roughness */
export const RELIEF_FS = `${HEAD} ${NOISE} in vec2 km; out vec4 color; uniform sampler2D roughMap;
float height(vec2 p) {
  float rough = textureLod(roughMap, p / worldSize, 2.5).r, h = 0.0, a = 0.5;
  vec2 q = p / 210.0 + vec2(vnoise(p / 300.0), vnoise(p / 300.0 + 7.0)) * 0.8;
  for (int i = 0; i < 5; i++) { float r = 1.0 - abs(vnoise(q) * 2.0 - 1.0); h += r * r * a; a *= 0.5; q = q * 2.03 + 11.7; }
  return h * rough * 90.0;
}
void main() { float e = 7.0; float l = height(km - vec2(e)) - height(km + vec2(e)); color = vec4(clamp(0.5 - l / e * 0.13, 0.0, 1.0), 0, 0, 1); }`;

/**
 * Lines of a fixed width on screen, one quad a segment; round ends when `cap` is 1, dashes in px. Which segments show is up to `only`:
 * 0 all, 1 between two owners, 2 the outline of the nation `nation`, 3 only where neither province is in fog
 */
export const LINE_VS = `${HEAD} ${STATE} layout(location=0) in vec4 ab; layout(location=1) in float run; layout(location=2) in vec2 sides;
uniform float width, cap; uniform vec2 shift; uniform int only, nation; out vec2 local; out float len; out float along;
void main() {
  bool show = true;
  if (only == 1) show = sides.y >= 0.0 && ownerOf(sides.x) != ownerOf(sides.y);
  else if (only == 2) show = (ownerOf(sides.x) == nation) != (ownerOf(sides.y) == nation);
  else if (only == 3) show = ((flagsOf(sides.x) | flagsOf(sides.y)) & 1) == 0;
  vec2 a = ab.xy, b = ab.zw; float l = max(length(b - a) * cam.z, 0.001); vec2 dir = (b - a) * cam.z / l, nor = vec2(-dir.y, dir.x);
  float u = float(gl_VertexID & 1), v = float(gl_VertexID >> 1) * 2.0 - 1.0, side = width * 0.5 + 0.75, ext = cap * side, t = mix(-ext, l + ext, u);
  local = vec2(t, v * side); len = l; along = run * cam.z + t;
  gl_Position = show ? project(a, dir * t + nor * v * side + shift) : vec4(2, 2, 2, 1);
}`;
export const LINE_FS = `${HEAD} in vec2 local; in float len; in float along; out vec4 color; uniform vec4 ink; uniform float width, cap; uniform vec3 dash;
void main() {
  float d = cap > 0.5 ? length(local - vec2(clamp(local.x, 0.0, len), 0)) : abs(local.y);
  float a = clamp(width * 0.5 + 0.5 - d, 0.0, 1.0) * min(width, 1.0);
  if (dash.x > 0.0) { float m = mod(along - dash.z, dash.x + dash.y); a *= clamp(min(m, dash.x - m) + 0.5, 0.0, 1.0); }
  if (a <= 0.003) discard;
  color = vec4(ink.rgb, 1) * ink.a * a;
}`;

/** pictures from the atlas: `at` km, `box` the middle's offset in px and its size (in km when negative), `more` angle, the px per km it comes in at, 1 to snap to px, 2 more to stand back, 4 to slide (as many km as the zoom says, below 0), 8 the first and 16 the last of those, 32 to push forward; `drift` 0-1 is how far they have come */
export const QUAD_VS = `${HEAD} layout(location=0) in vec2 at; layout(location=1) in vec4 box; layout(location=2) in vec4 rect; layout(location=3) in vec3 more;
uniform float dpr, drift; out vec2 uv; flat out float alpha;
void main() {
  int how = int(more.z + 0.5);
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); float k = box.z < 0.0 ? cam.z : 1.0; vec2 size = abs(box.zw) * k, mid = box.xy * k;
  float ca = cos(more.x), sa = sin(more.x); vec2 p = mid + (c - 0.5) * size; p = mat2(ca, sa, -sa, ca) * p;
  uv = mix(rect.xy, rect.zw, c); alpha = more.y > 0.0 ? smoothstep(more.y, more.y * 1.35, cam.z) : 1.0;
  if ((how & 2) != 0) alpha *= 0.34;
  if ((how & 4) != 0) p += vec2(ca, sa) * -more.y * cam.z * drift;
  if ((how & 8) != 0) alpha *= smoothstep(0.0, 0.45, drift);
  if ((how & 16) != 0) alpha *= 1.0 - smoothstep(0.55, 1.0, drift);
  if ((how & 32) != 0) { p += vec2(ca, sa) * (drift * 12.0 - 4.0); alpha *= 0.35 + 0.65 * smoothstep(0.0, 0.25, drift) * (1.0 - smoothstep(0.75, 1.0, drift)); }
  if ((how & 1) != 0) { vec2 o = (at - cam.xy) * cam.z + view * 0.5 + mid - size * 0.5; p += (floor(o * dpr + 0.5) / dpr) - o; }
  gl_Position = alpha <= 0.0 ? vec4(2, 2, 2, 1) : project(at, p);
}`;
/** nation names: strips bent along an arc, sized in km; they fade as they grow past reading size, and before `leave` px per km (0: never). `size`: km, and the zoom its capital leaves room from (0: always, below 0: only once the flags are in) */
export const NAME_VS = `${HEAD} layout(location=0) in vec2 at; layout(location=1) in vec2 tex; layout(location=2) in vec2 size; uniform float leave; out vec2 uv; flat out float alpha;
void main() { uv = tex; float px = size.x * cam.z; alpha = smoothstep(9.0, 12.0, px) * mix(0.92, 0.0, smoothstep(34.0, 72.0, px));
  // the names of the provinces and the armies need the room: by the zoom they come in at, the country's is gone
  if (leave > 0.0) alpha *= 1.0 - smoothstep(leave * 0.78, leave, cam.z);
  // where its capital's flag and name would lie on it, it waits: from the zoom they come in to the one where there is room beside them
  if (size.y < 0.0) alpha *= smoothstep(0.17, 0.2, cam.z);
  else if (size.y > 0.0) alpha *= max(1.0 - smoothstep(0.17, 0.2, cam.z), smoothstep(size.y, size.y * 1.15, cam.z)); gl_Position = alpha <= 0.0 ? vec4(2, 2, 2, 1) : project(at, vec2(0)); }`;
export const PICTURE_FS = `${HEAD} in vec2 uv; flat in float alpha; out vec4 color; uniform sampler2D atlas; void main() { color = texture(atlas, uv, -0.4) * alpha; }`;

/** the smoke and fire of a battle, one quad a puff: `at` km, `off` px, `kind` 0 the glow on the ground, 1 a muzzle flash, 2 smoke; `seed` sets each going at its own time */
export const BATTLE_VS = `${HEAD} layout(location=0) in vec2 at; layout(location=1) in vec2 off; layout(location=2) in vec2 what;
uniform float size; out vec2 uv; flat out float kind, age, seed;
float rnd(float n) { return fract(sin(n * 91.345 + 3.7) * 47453.5453); }
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) - 0.5; kind = what.x; seed = what.y; uv = c * 2.0;
  float life = kind < 0.5 ? 1.0 : kind < 1.5 ? 1.3 : 3.6, turn = time / life + seed; age = fract(turn);
  float n = rnd(floor(turn) + seed * 57.0), m = rnd(floor(turn) * 1.7 + seed * 91.0);
  vec2 p; float w;
  if (kind < 0.5) { p = vec2(0, -size * 0.12); w = size * 2.5; c.y *= 0.62; }
  else if (kind < 1.5) { p = vec2((n - 0.5) * size * 1.15, -size * (0.08 + m * 0.34)); w = size * (0.22 + n * 0.26); }
  else { p = vec2((n - 0.5) * size * 0.7 + age * size * 0.55, -size * (0.2 + age * 1.15)); w = size * (0.42 + age * 0.95); }
  gl_Position = project(at, off + p + c * w);
}`;
export const BATTLE_FS = `${HEAD} in vec2 uv; flat in float kind, age, seed; out vec4 color; uniform sampler2D noiseTex;
void main() {
  float r = length(uv); if (r > 1.0) discard;
  float soft = 1.0 - r * r; soft *= soft;
  if (kind < 0.5) { float f = 0.62 + 0.38 * texture(noiseTex, vec2(time * 0.21 + seed, seed)).r * 1.4; color = vec4(vec3(1.0, 0.52, 0.16) * soft * 0.55 * f, 0.0); }
  else if (kind < 1.5) { float on = smoothstep(0.16, 0.0, age); color = vec4(mix(vec3(1.0, 0.55, 0.15), vec3(1.0, 0.95, 0.75), soft) * soft * on * 1.3, 0.0); }
  else {
    float cloud = texture(noiseTex, uv * 0.11 + vec2(seed * 3.1, seed * 1.7 - age * 0.09)).r;
    float a = soft * smoothstep(0.3, 0.62, cloud + soft * 0.42) * smoothstep(0.0, 0.14, age) * smoothstep(1.0, 0.5, age) * 0.86;
    vec3 c = mix(vec3(0.27, 0.22, 0.19), vec3(0.56, 0.54, 0.52), min(1.0, age * 1.6 + cloud * 0.3));
    color = vec4(c * a, a);
  }
}`;
