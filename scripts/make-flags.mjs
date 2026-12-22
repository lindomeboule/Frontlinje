// Lays every country's flag on one sheet, public/art/flags.png: 14 across, in the order of the nations in worldData.json.
// node scripts/make-flags.mjs <folder with se.png, no.png, …> prints a script; run it in a browser page and save what it returns
// (a PNG data URL). The flags are from svg-country-flags 1.2.10 (public domain); the two countries it lacks and those made up for the game are drawn here.
import fs from 'node:fs';
import path from 'node:path';
import { INVENTED } from './world-names.mjs';

export const COLS = 14, W = 120, H = 80;
const OWN_CODE = {
  USA: 'us', 'DR Congo': 'cd', 'Ivory Coast': 'ci', Congo: 'cg', Palestine: 'ps', Myanmar: 'mm', Turkey: 'tr', 'Bosnia and Herzegovina': 'ba', 'Trinidad and Tobago': 'tt',
  'Northern Cyprus': null, Somaliland: null,
};

/** two-letter code by nation, null for the two that are drawn */
export function codes(nations) {
  const names = new Intl.DisplayNames(['en'], { type: 'region' }), byName = new Map();
  for (let a = 65; a < 91; a++)
    for (let b = 65; b < 91; b++) {
      const c = String.fromCharCode(a, b), n = names.of(c);
      // a retired code (Rhodesia's) stands for the country's present one
      if (Intl.getCanonicalLocales(`und-${c}`)[0] !== `und-${c}`) continue;
      if (n !== c && !byName.has(n.toLowerCase())) byName.set(n.toLowerCase(), c.toLowerCase());
    }
  return nations.map((n) => {
    const code = INVENTED.includes(n.name) ? null : n.name in OWN_CODE ? OWN_CODE[n.name] : byName.get(n.name.toLowerCase());
    if (code === undefined) throw new Error(`No flag known for ${n.name}`);
    return code;
  });
}

function draw(items, COLS, W, H) {
  const star = (c, x, y, r) => {
    c.beginPath();
    for (let i = 0; i < 10; i++) c.lineTo(x + Math.sin((i * Math.PI) / 5) * (i % 2 ? r * 0.4 : r), y - Math.cos((i * Math.PI) / 5) * (i % 2 ? r * 0.4 : r));
    c.fill();
  };
  const own = {
    'Northern Cyprus': (c) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#e30a17'; c.fillRect(0, H * 0.1, W, H * 0.1); c.fillRect(0, H * 0.8, W, H * 0.1);
      c.beginPath(); c.arc(W * 0.4, H / 2, H * 0.2, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(W * 0.435, H / 2, H * 0.16, 0, 7); c.fill();
      c.fillStyle = '#e30a17'; star(c, W * 0.55, H / 2, H * 0.1);
    },
    Somaliland: (c) => {
      ['#006c35', '#fff', '#d21034'].forEach((k, i) => { c.fillStyle = k; c.fillRect(0, (H * i) / 3, W, H / 3 + 1); });
      c.fillStyle = '#000'; star(c, W / 2, H / 2, H * 0.14);
      c.fillStyle = '#fff'; c.fillRect(W * 0.28, H * 0.15, W * 0.44, 3); c.fillRect(W * 0.28, H * 0.22, W * 0.3, 2);
    },
  };
  // the countries made up for the game: plain signs of their own
  const stripes = (c, up, ...k) => k.forEach((x, i) => { c.fillStyle = x; up ? c.fillRect((W * i) / k.length, 0, W / k.length + 1, H) : c.fillRect(0, (H * i) / k.length, W, H / k.length + 1); });
  const poly = (c, k, ...p) => { c.fillStyle = k; c.beginPath(); p.forEach(([x, y]) => c.lineTo(x * W, y * H)); c.fill(); };
  const disc = (c, k, x, y, r) => { c.fillStyle = k; c.beginPath(); c.arc(x * W, y * H, r * H, 0, 7); c.fill(); };
  const starAt = (c, k, x, y, r) => { c.fillStyle = k; star(c, x * W, y * H, r * H); };
  Object.assign(own, {
    Sibiria: (c) => { stripes(c, false, '#f4f7f8', '#2f6b4f'); starAt(c, '#2f6b4f', 0.5, 0.27, 0.19); },
    Amuria: (c) => { stripes(c, true, '#1f3f6e', '#e8b23a'); disc(c, '#fff', 0.5, 0.5, 0.22); disc(c, '#b5402f', 0.5, 0.5, 0.14); },
    Rupertia: (c) => { stripes(c, false, '#7a2f2a', '#f2e6c8', '#7a2f2a'); poly(c, '#2a1d12', [0.42, 0.62], [0.5, 0.38], [0.58, 0.62]); },
    Cascadia: (c) => { stripes(c, false, '#2f5f8a', '#fff', '#2f6b4f'); poly(c, '#1d3b2a', [0.5, 0.2], [0.61, 0.72], [0.39, 0.72]); },
    Amazonia: (c) => { stripes(c, false, '#2b7a3d'); poly(c, '#4fa3c7', [0, 0.72], [1, 0.12], [1, 0.32], [0, 0.92]); disc(c, '#f3c93f', 0.24, 0.28, 0.16); },
    Turania: (c) => { stripes(c, false, '#3b9aa3'); disc(c, '#f3c93f', 0.5, 0.5, 0.3); disc(c, '#3b9aa3', 0.56, 0.5, 0.24); starAt(c, '#f3c93f', 0.62, 0.5, 0.11); },
    Deccania: (c) => { stripes(c, true, '#c65a24', '#f7e7bd', '#c65a24'); disc(c, '#5a2a68', 0.5, 0.5, 0.2); disc(c, '#f7e7bd', 0.5, 0.5, 0.09); },
    Westralia: (c) => { stripes(c, false, '#e0a63a', '#23262b'); poly(c, '#b5402f', [0, 0], [0.42, 0.5], [0, 1]); },
    Patagonia: (c) => { stripes(c, false, '#1f4f7f', '#fff', '#8a6a3f'); starAt(c, '#1f4f7f', 0.5, 0.5, 0.15); },
    Saharia: (c) => { stripes(c, false, '#dcb25c'); poly(c, '#b0702f', [0, 1], [0.35, 0.5], [0.62, 1]); poly(c, '#8a4f22', [0.4, 1], [0.7, 0.42], [1, 1]); disc(c, '#fff3cf', 0.78, 0.22, 0.12); },
    Kasavia: (c) => { stripes(c, true, '#2f6b4f', '#e8b23a', '#7a2f2a'); starAt(c, '#23262b', 0.5, 0.5, 0.2); },
    Lapponia: (c) => { stripes(c, false, '#27508c'); c.fillStyle = '#e8b23a'; c.fillRect(W * 0.32, 0, H * 0.2, H); c.fillStyle = '#b5402f'; c.fillRect(0, H * 0.4, W, H * 0.2); disc(c, '#fff', 0.4, 0.5, 0.17); },
  });
  // the flags of other times, much simplified, for the maps of another year (OLD_FLAGS in src/world/scenarios.ts, in that order)
  const moon = (c, k, bg, x, y, r) => { disc(c, k, x, y, r); disc(c, bg, x + r * 0.22, y, r * 0.8); };
  Object.assign(own, {
    'German Empire': (c) => stripes(c, false, '#1d1a18', '#fff', '#c8322b'),
    'Austria-Hungary': (c) => { stripes(c, false, '#c8322b', '#fff', '#c8322b'); c.fillStyle = '#2f7a45'; c.fillRect(W / 2, (H * 2) / 3, W / 2, H / 3); for (const [x, a] of [[0.33, '#c8322b'], [0.67, '#2f7a45']]) { disc(c, '#e0b040', x, 0.5, 0.2); disc(c, a, x, 0.5, 0.15); } },
    'Ottoman Empire': (c) => { stripes(c, false, '#d02a2a'); moon(c, '#fff', '#d02a2a', 0.42, 0.5, 0.28); starAt(c, '#fff', 0.64, 0.5, 0.13); },
    'Russian Empire': (c) => stripes(c, false, '#fff', '#2b4f9e', '#c8322b'),
    'Kingdom of Italy': (c) => { stripes(c, true, '#2f8a4a', '#fff', '#c8322b'); poly(c, '#2b4f9e', [0.38, 0.24], [0.62, 0.24], [0.62, 0.58], [0.5, 0.8], [0.38, 0.58]); poly(c, '#c8322b', [0.41, 0.29], [0.59, 0.29], [0.59, 0.57], [0.5, 0.73], [0.41, 0.57]); c.fillStyle = '#fff'; c.fillRect(W * 0.475, H * 0.29, W * 0.05, H * 0.42); c.fillRect(W * 0.41, H * 0.42, W * 0.18, H * 0.08); },
    'Kingdom of Serbia': (c) => stripes(c, false, '#c8322b', '#2b4f9e', '#fff'),
    'Soviet Russia': (c) => { stripes(c, false, '#c4261d'); starAt(c, '#f3c93f', 0.2, 0.32, 0.2); },
    'Volunteer Army': (c) => { stripes(c, false, '#fff', '#2b4f9e', '#c8322b'); poly(c, '#fff', [0, 0], [0.4, 0.5], [0, 1]); poly(c, '#2b4f9e', [0, 0.14], [0.29, 0.5], [0, 0.86]); },
    'Siberian Government': (c) => stripes(c, false, '#fff', '#2f7a45'),
    'Far Eastern Host': (c) => { stripes(c, false, '#e8b23a', '#1d1a18'); disc(c, '#fff', 0.5, 0.5, 0.24); starAt(c, '#c8322b', 0.5, 0.5, 0.19); },
    Alash: (c) => { stripes(c, false, '#2f7a45', '#fff', '#c8322b'); moon(c, '#2f7a45', '#fff', 0.5, 0.5, 0.14); },
    Turkestan: (c) => { stripes(c, false, '#c8322b', '#4fa3c7'); moon(c, '#fff', '#c8322b', 0.22, 0.26, 0.16); starAt(c, '#fff', 0.36, 0.26, 0.09); },
    Yugoslavia: (c) => stripes(c, false, '#2b4f9e', '#fff', '#c8322b'),
    'Kingdom of Romania': (c) => stripes(c, true, '#2b4f9e', '#f3c93f', '#c8322b'),
    'Kingdom of Bulgaria': (c) => stripes(c, false, '#fff', '#2f8a4a', '#c8322b'),
    'Kingdom of Greece': (c) => { stripes(c, false, '#3b78b5'); c.fillStyle = '#fff'; c.fillRect(0, H * 0.4, W, H * 0.2); c.fillRect(W / 2 - H * 0.1, 0, H * 0.2, H); },
    'Kingdom of Egypt': (c) => { stripes(c, false, '#2f7a45'); moon(c, '#fff', '#2f7a45', 0.42, 0.5, 0.32); for (const y of [0.36, 0.5, 0.64]) starAt(c, '#fff', y === 0.5 ? 0.58 : 0.52, y, 0.065); },
    'Kingdom of Hungary': (c) => stripes(c, false, '#c8322b', '#fff', '#2f8a4a'),
  });
  const cv = document.createElement('canvas');
  cv.width = COLS * W; cv.height = Math.ceil(items.length / COLS) * H;
  const c = cv.getContext('2d');
  c.imageSmoothingQuality = 'high';
  return Promise.all(items.map(async ({ name, png }, i) => {
    let img = null;
    if (png) { img = new Image(); img.src = png; await img.decode(); }
    c.save();
    c.translate((i % COLS) * W, Math.floor(i / COLS) * H);
    c.beginPath(); c.rect(0, 0, W, H); c.clip();
    if (!img) own[name](c);
    else {
      const wide = img.width / img.height;
      c.fillStyle = '#f7f0dc'; c.fillRect(0, 0, W, H);
      // Nepal's is not a rectangle and is shown whole; a square one is cut top and bottom; the rest are drawn a little wider or narrower
      if (wide < 0.95) c.drawImage(img, 6, 2, (H - 4) * wide, H - 4);
      else if (wide < 1.2) c.drawImage(img, 0, (H - W / wide) / 2, W, W / wide);
      else c.drawImage(img, 0, 0, W, H);
    }
    c.restore();
  })).then(() => cv.toDataURL('image/png'));
}

if (process.argv[2]) {
  const { nations } = JSON.parse(fs.readFileSync(new URL('../src/world/worldData.json', import.meta.url), 'utf8'));
  const src = fs.readFileSync(new URL('../src/world/scenarios.ts', import.meta.url), 'utf8');
  const old = [...src.match(/OLD_FLAGS = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => ({ name: m[1], png: null }));
  const items = codes(nations).map((code, i) => ({ name: nations[i].name, png: code && `data:image/png;base64,${fs.readFileSync(path.join(process.argv[2], `${code}.png`)).toString('base64')}` })).concat(old);
  process.stdout.write(`(${draw})(${JSON.stringify(items)},${COLS},${W},${H})`);
}
