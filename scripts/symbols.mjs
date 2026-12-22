// The simple symbols for buildings, goods and land: flat colours, one dark outline, few details, so they read when small.
// `symbolPage()` gives a page that draws them all; open it in a browser and call `draw(name, size)` for a PNG data URL.
const D = '#2a1d12', CREAM = '#fff4d6', RED = '#b5402f', GOLD = '#e6ae3c', WOOD = '#a06a3a', STONE = '#bdb6a5', SLATE = '#5f7f94', STEEL = '#9fb0bc', GREEN = '#6b9450', DARK = '#3b4048', SAND = '#d9bd86';

const s = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const rect = (x, y, w, h, fill, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
/** a line with an outline of its own */
const line = (d, colour, w = 5) => `<path d="${d}" fill="none" stroke-width="${w + 6}"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}"/>`;
const flag = (x, y) => s(`M${x} ${y + 14}V${y}`, 'none') + s(`M${x} ${y}l13 4l-13 5z`, GOLD);
const pine = (x, y, k) => rect(x - 3 * k, y - 8 * k, 6 * k, 8 * k, WOOD) + s(`M${x} ${y - 42 * k}L${x + 15 * k} ${y - 8 * k}H${x - 15 * k}Z`, GREEN);
const log = (x, y) => dot(x, y, 10, WOOD) + `<circle cx="${x}" cy="${y}" r="5" fill="${SAND}" stroke="none"/>`;
const ingot = (x, y) => s(`M${x} ${y}l5 -13h18l5 13z`, STEEL) + `<path d="M${x + 8} ${y - 9}h12" stroke="#dfe7ec" stroke-width="3"/>`;
const coin = (y) => `<path d="M12 ${y}v7c0 4 9 7 20 7s20 -3 20 -7v-7" fill="#c78a25"/><ellipse cx="32" cy="${y}" rx="20" ry="7" fill="${GOLD}"/>`;
const ear = (x, lean) => `<g transform="rotate(${lean} 32 58)">${line(`M${x} 56V26`, GOLD, 2.5)}${[0, 1, 2].map((i) => `<ellipse cx="${x - 4.5}" cy="${29 - i * 8}" rx="4" ry="5.5" transform="rotate(-25 ${x - 4.5} ${29 - i * 8})" fill="${GOLD}"/><ellipse cx="${x + 4.5}" cy="${29 - i * 8}" rx="4" ry="5.5" transform="rotate(25 ${x + 4.5} ${29 - i * 8})" fill="${GOLD}"/>`).join('')}</g>`;

const BUILDINGS = {
  barracks: flag(32, 5) + rect(9, 34, 46, 25, CREAM) + s('M4 35L14 19H50L60 35Z', RED) + rect(27, 43, 10, 16, DARK) + rect(14, 41, 7, 7, SLATE) + rect(43, 41, 7, 7, SLATE),
  factory: rect(44, 9, 11, 40, RED) + s('M6 59V34L19 24V34L32 24V34L45 24V34H58V59Z', STONE) + rect(13, 42, 9, 8, GOLD) + rect(28, 42, 9, 8, GOLD) + rect(43, 42, 9, 8, GOLD),
  fortress: s('M9 59V17H19V24H27V17H37V24H45V17H55V59Z', STONE) + s('M25 59V47a7 7 0 0 1 14 0V59Z', DARK) + s('M10 34H54', 'none'),
  railway: rect(12, 18, 8, 14, DARK) + rect(7, 29, 32, 18, SLATE, 6) + rect(35, 14, 20, 33, RED) + rect(40, 20, 10, 9, CREAM) + dot(16, 50, 7.5, GOLD) + dot(32, 50, 7.5, GOLD) + dot(48, 50, 7.5, GOLD) + s('M3 60H61', 'none'),
  harbour: line('M32 18V55M21 26H43M11 39C13 52 23 56 32 56C41 56 51 52 53 39', SLATE, 5) + dot(32, 12, 6.5, SLATE) + `<circle cx="32" cy="12" r="1.6" fill="${D}" stroke="none"/>`,
  works: line('M17 57L45 17', WOOD, 5) + line('M47 57L19 17', WOOD, 5) + s('M6 24C12 9 26 7 34 14L30 20C23 16 15 18 11 27Z', STEEL) + s('M41 8L56 19C57 28 50 31 44 27L38 22C35 16 36 11 41 8Z', STEEL),
  trade: rect(10, 28, 44, 31, WOOD) + rect(16, 34, 32, 11, DARK) + rect(7, 45, 50, 8, CREAM) + [0, 1, 2, 3].map((i) => s(`M${8 + i * 12} 9h12v17a6 6 0 0 1 -12 0z`, i % 2 ? CREAM : RED)).join(''),
  hospital: rect(9, 27, 46, 32, CREAM) + s('M4 28L32 8L60 28Z', SLATE) + s('M28 33h8v6h6v8h-6v6h-8v-6h-6v-8h6z', RED),
};
const scaffold = (inner) => `<g opacity="0.5">${inner}</g>` + line('M8 60V12M56 60V12M8 22H56M8 42H56M8 42L56 22', SAND, 3);

export const SYMBOLS = {
  ...BUILDINGS,
  ...Object.fromEntries(Object.entries(BUILDINGS).map(([k, v]) => [`${k}_build`, scaffold(v)])),
  capital: flag(32, 1) + rect(4, 34, 14, 25, STONE) + rect(46, 34, 14, 25, STONE) + s('M2 35L11 24L20 35ZM44 35L53 24L62 35Z', RED) + s('M18 32a14 15 0 0 1 28 0z', GOLD) + rect(15, 32, 34, 27, CREAM) + rect(28, 45, 8, 14, DARK) + rect(20, 39, 5, 8, SLATE) + rect(39, 39, 5, 8, SLATE),
  town: rect(7, 38, 22, 21, CREAM) + s('M3 39L18 23L33 39Z', RED) + rect(31, 32, 25, 27, CREAM) + s('M27 33L43 14L60 33Z', SLATE) + rect(40, 45, 8, 14, DARK) + rect(14, 45, 8, 7, GOLD),
  quay: rect(6, 34, 52, 10, WOOD) + rect(12, 28, 7, 30, WOOD) + rect(45, 28, 7, 30, WOOD) + line('M4 57q7 -6 14 0t14 0t14 0t14 0', SLATE, 3),
  fieldworks: [[4, 46], [23, 46], [42, 46], [13, 34], [32, 34], [23, 22]].map(([x, y]) => rect(x, y, 19, 12, SAND, 5.5)).join(''),
  food: ear(32, -24) + ear(32, 24) + ear(32, 0) + rect(23, 43, 18, 7, RED, 3),
  wood: log(21, 48) + log(43, 48) + log(32, 29),
  iron: ingot(4, 56) + ingot(32, 56) + ingot(18, 39),
  coal: s('M5 58L10 41L23 36L34 44L36 58Z', DARK) + s('M30 58L34 42L47 38L59 47L60 58Z', DARK) + s('M18 39L23 22L38 18L48 28L45 42L33 46Z', '#4d545e') + `<path d="M27 27L36 24M14 46L20 43M42 46L48 44" stroke="#9aa4b0" stroke-width="3"/>`,
  oil: s('M13 14V52c0 4 8 8 19 8s19 -4 19 -8V14Z', '#4b6b57') + `<ellipse cx="32" cy="14" rx="19" ry="7" fill="#7d9c87"/>` + s('M13 28c4 6 34 6 38 0M13 42c4 6 34 6 38 0', 'none') + s('M32 27C38 35 40 38 40 42a8 8 0 0 1 -16 0C24 38 26 35 32 27Z', GOLD),
  money: coin(47) + coin(35) + coin(23),
  forest: pine(20, 59, 0.95) + pine(45, 59, 0.85) + pine(33, 61, 1.15),
  mountains: s('M24 58L43 18L62 58Z', '#98917f') + s('M2 58L23 10L45 58Z', STONE) + s('M23 10L31 28L25 25L21 30L15 27Z', CREAM),
  hills: s('M22 57C28 30 52 30 62 57Z', '#8aa564') + s('M2 57C8 24 36 24 44 57Z', '#a3ba78'),
};

export const symbolSvg = (name) => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 64 64"><g stroke="${D}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${SYMBOLS[name]}</g></svg>`;

export const drawScript = () => `window.SVGS=${JSON.stringify(Object.fromEntries(Object.keys(SYMBOLS).map((n) => [n, symbolSvg(n)])))};
window.draw=async(n,size)=>{const i=new Image();i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(SVGS[n]);await i.decode();const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(i,0,0,size,size);return c.toDataURL('image/png')};1`;
