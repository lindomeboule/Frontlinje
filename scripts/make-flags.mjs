// Lays every country's flag on one sheet, public/art/flags.png: 14 across, in the order of the nations in worldData.json.
// node scripts/make-flags.mjs <folder with se.png, no.png, …> prints a script; run it in a browser page and save what it returns
// (a PNG data URL). The flags are from svg-country-flags 1.2.10 (public domain); the two countries it lacks are drawn here.
import fs from 'node:fs';
import path from 'node:path';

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
    const code = n.name in OWN_CODE ? OWN_CODE[n.name] : byName.get(n.name.toLowerCase());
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
  const items = codes(nations).map((code, i) => ({ name: nations[i].name, png: code && `data:image/png;base64,${fs.readFileSync(path.join(process.argv[2], `${code}.png`)).toString('base64')}` }));
  process.stdout.write(`(${draw})(${JSON.stringify(items)},${COLS},${W},${H})`);
}
