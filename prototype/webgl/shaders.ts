// The shaders. World positions are km; `cam` is centre x, centre y, px per km; `view` is the canvas in css px.
const HEAD = `#version 300 es
precision highp float;
uniform vec3 cam; uniform vec2 view; uniform vec2 worldSize; uniform float time;
`;
const PROJECT = `
vec4 project(vec2 km, vec2 px) { vec2 p = (km - cam.xy) * cam.z + px; return vec4(p.x / view.x * 2.0, -p.y / view.y * 2.0, 0.0, 1.0); }
`;
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// a few turned layers: no grid shows through
float soft(vec2 p) { float h = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { h += vnoise(p) * a; a *= 0.5; p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.07 + 3.1; } return h / 0.9375; }
`;

export const FULLSCREEN_VS = `${HEAD} out vec2 km; out vec2 uv;
void main() { vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(q * 2.0 - 1.0, 0, 1); uv = q;
  km = cam.xy + vec2(q.x - 0.5, 0.5 - q.y) * view / cam.z; }`;

/** the sea: shallow by the coast, deep further out, a few slow rings along the shore and a faint moving glint */
export const SEA_FS = `${HEAD} ${NOISE} in vec2 km; out vec4 color; uniform sampler2D borderTex;
void main() {
  // past the edge of the map the sea goes on: the distance at the edge and the way out to here
  vec2 inside = clamp(km, vec2(0), worldSize);
  float d = min(texture(borderTex, inside / worldSize).r * 510.0 + length(km - inside), 510.0);
  vec3 c = mix(vec3(0.71, 0.84, 0.85), vec3(0.53, 0.70, 0.77), smoothstep(0.0, 150.0, d));
  c = mix(c, vec3(0.44, 0.62, 0.71), smoothstep(120.0, 500.0, d));
  float wobble = vnoise(km / 70.0) * 9.0;
  float ring = sin((d + wobble) * 0.21 - time * 0.55);
  c += 0.05 * smoothstep(0.72, 1.0, ring) * smoothstep(95.0, 8.0, d) * smoothstep(0.03, 0.12, cam.z);
  float a = soft(km / 95.0 + vec2(time * 0.05, time * 0.02)), b = soft(km / 60.0 - vec2(time * 0.04, -time * 0.03));
  c += (a * b - 0.25) * 0.11 * smoothstep(0.05, 0.3, cam.z);
  c *= 1.0 - 0.16 * smoothstep(22.0, 0.0, d);
  color = vec4(c, 1);
}`;

export const LAND_VS = `${HEAD} ${PROJECT} layout(location=0) in vec2 pos; layout(location=1) in float province;
out vec2 km; flat out int id; void main() { km = pos; id = int(province + 0.5); gl_Position = project(pos, vec2(0)); }`;

/** the land: the nation's colour, light and shade of the relief, a deeper rim along its borders */
export const LAND_FS = `${HEAD} ${NOISE} in vec2 km; flat in int id; out vec4 color;
uniform sampler2D borderTex, reliefTex, fillTex; uniform int hover, hoverNation, selected;
void main() {
  vec4 fill = texelFetch(fillTex, ivec2(id, 0), 0);
  int nation = int(fill.a * 255.0 + 0.5);
  vec2 uv = km / worldSize;
  float d = texture(borderTex, uv).r * 510.0;
  float relief = (texture(reliefTex, uv).r - 0.5) * 2.0;
  vec3 c = fill.rgb;
  float reach = clamp(9.0 / cam.z, 14.0, 70.0);
  float rim = 1.0 - smoothstep(0.0, reach, d);
  c = mix(c, c * c * 0.92, rim * 0.75);
  c *= 1.0 + relief * 0.62;
  c = mix(c, vec3(1.0, 0.97, 0.88), max(relief - 0.12, 0.0) * 0.55);
  float grain = soft(km / 24.0) - 0.5;
  c *= 1.0 + grain * 0.13 * smoothstep(0.12, 0.6, cam.z);
  if (nation == hoverNation) c = mix(c, vec3(1.0, 0.93, 0.72), 0.16);
  if (id == hover) c = mix(c, vec3(1.0, 0.95, 0.78), 0.28);
  if (id == selected) c = mix(c, vec3(0.98, 0.83, 0.46), 0.30 + 0.06 * sin(time * 3.0));
  color = vec4(c, 1);
}`;

/** bake 1: the province number of every texel */
export const ID_FS = `${HEAD} in vec2 km; flat in int id; out vec4 color; void main() { int v = id + 1; color = vec4(float(v & 255) / 255.0, float(v >> 8) / 255.0, 0, 1); }`;
/** bake 2: how rough each province's ground is */
export const ROUGH_FS = `${HEAD} in vec2 km; flat in int id; out vec4 color; uniform sampler2D roughTex; void main() { color = vec4(texelFetch(roughTex, ivec2(id, 0), 0).r, 0, 0, 1); }`;
/** bake 3: light from the north-west over ridges that rise with the roughness */
export const RELIEF_FS = `${HEAD} ${NOISE} in vec2 km; out vec4 color; uniform sampler2D roughMap;
float height(vec2 p) {
  float rough = textureLod(roughMap, p / worldSize, 2.5).r;
  float h = 0.0, a = 0.5; vec2 q = p / 210.0 + vec2(vnoise(p / 300.0), vnoise(p / 300.0 + 7.0)) * 0.8;
  for (int i = 0; i < 5; i++) { float r = 1.0 - abs(vnoise(q) * 2.0 - 1.0); h += r * r * a; a *= 0.5; q = q * 2.03 + 11.7; }
  return h * rough * 90.0;
}
void main() { float e = 7.0; float l = height(km - vec2(e, e)) - height(km + vec2(e, e)); color = vec4(clamp(0.5 - l / e * 0.13, 0.0, 1.0), 0, 0, 1); }`;

/** lines of a fixed width on screen, one quad a segment; butt ends unless wide, dashes in px */
export const LINE_VS = `${HEAD} ${PROJECT} layout(location=0) in vec4 ab; layout(location=1) in float run;
uniform float width; uniform vec2 shift; uniform float cap; out vec2 local; out float len; out float along;
void main() {
  vec2 a = ab.xy, b = ab.zw; float l = max(length(b - a) * cam.z, 0.001); vec2 dir = (b - a) * cam.z / l, nor = vec2(-dir.y, dir.x);
  float u = float(gl_VertexID & 1), v = float(gl_VertexID >> 1) * 2.0 - 1.0; float half_ = width * 0.5 + 0.75;
  float ext = cap * half_; float t = mix(-ext, l + ext, u);
  local = vec2(t, v * half_); len = l; along = run * cam.z + t;
  gl_Position = project(a, dir * t + nor * v * half_ + shift);
}`;
export const LINE_FS = `${HEAD} in vec2 local; in float len; in float along; out vec4 color; uniform vec4 ink; uniform float width; uniform vec3 dash; uniform float cap;
void main() {
  float d = cap > 0.5 ? length(local - vec2(clamp(local.x, 0.0, len), 0)) : abs(local.y);
  float a = clamp(width * 0.5 + 0.5 - d, 0.0, 1.0) * min(width, 1.0);
  if (dash.x > 0.0) { float m = mod(along - dash.z, dash.x + dash.y); a *= clamp(min(m, dash.x - m) + 0.5, 0.0, 1.0); }
  if (a <= 0.003) discard;
  color = vec4(ink.rgb, 1) * ink.a * a;
}`;

/** pictures standing on the map: anchor km, offset px, size (km when negative, else px), layer (-1 shadow, -2 ring), opacity */
export const SPRITE_VS = `${HEAD} ${PROJECT} layout(location=0) in vec2 at; layout(location=1) in vec4 box; layout(location=2) in vec2 look;
out vec2 uv; flat out float layer; flat out float alpha; uniform vec2 fade;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec2 size = box.z < 0.0 ? -box.zw * cam.z : box.zw;
  uv = c; layer = look.x; alpha = look.y; if (box.z < 0.0) alpha *= smoothstep(fade.x, fade.y, cam.z);
  vec2 base = layer < -0.5 ? vec2(0, 0) : vec2(0, -size.y * 0.5);
  gl_Position = alpha <= 0.0 ? vec4(2, 2, 2, 1) : project(at, box.xy + base + (c - 0.5) * size);
}`;
export const SPRITE_FS = `${HEAD} precision highp sampler2DArray; in vec2 uv; flat in float layer; flat in float alpha; out vec4 color; uniform sampler2DArray art;
void main() {
  if (layer < -1.5) { float r = length(uv - 0.5) * 2.0; float w = fwidth(r); float a = smoothstep(1.0, 1.0 - w * 1.5, r) * smoothstep(0.72, 0.72 + w * 1.5, r); color = vec4(0.98, 0.80, 0.36, 1) * a * alpha; }
  else if (layer < -0.5) { float r = length(uv - 0.5) * 2.0; color = vec4(0.10, 0.08, 0.05, 1) * smoothstep(1.0, 0.1, r) * 0.42 * alpha; color.rgb *= 1.0; }
  else color = texture(art, vec3(uv, layer), -0.4) * alpha;
}`;

/** nation names: strips bent along an arc, sized in km */
export const NAME_VS = `${HEAD} ${PROJECT} layout(location=0) in vec2 at; layout(location=1) in vec2 tex; layout(location=2) in float size; out vec2 uv; flat out float alpha;
void main() { uv = tex; float px = size * cam.z; alpha = smoothstep(9.0, 12.0, px) * mix(0.92, 0.0, smoothstep(46.0, 105.0, px)); gl_Position = alpha <= 0.0 ? vec4(2, 2, 2, 1) : project(at, vec2(0)); }`;
/** badges and province names: a fixed size on screen; \`from\` is the px per km they appear at */
export const TAG_VS = `${HEAD} ${PROJECT} layout(location=0) in vec2 at; layout(location=1) in vec4 box; layout(location=2) in vec4 rect; layout(location=3) in float from; out vec2 uv; flat out float alpha;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); uv = mix(rect.xy, rect.zw, c); alpha = smoothstep(from, from * 1.15 + 0.0001, cam.z);
  vec4 p = project(at, vec2(0)); vec2 px = (p.xy * vec2(0.5, -0.5) + 0.5) * view + box.xy + (c - 0.5) * box.zw;
  gl_Position = alpha <= 0.0 ? vec4(2, 2, 2, 1) : vec4((px / view * 2.0 - 1.0) * vec2(1, -1), 0, 1); }`;
export const TEXT_FS = `${HEAD} in vec2 uv; flat in float alpha; out vec4 color; uniform sampler2D atlas; void main() { color = texture(atlas, uv, -0.35) * alpha; }`;
