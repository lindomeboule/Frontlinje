// Adds the flags of the 48 states on their map to the sheet public/art/flags.png, after the countries and the flags of other times (run make-flags.mjs first).
// node scripts/add-state-flags.mjs <folder with us-al.png, us-ak.png, …> prints a script; run it in a browser page and save what it returns
// (a PNG data URL). The flags are from flagcdn.com, drawn from Wikimedia Commons; every one is in the public domain or free to use.
import fs from 'node:fs';
import path from 'node:path';

const CODES = 'al az ar ca co ct de fl ga id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy'.split(' ');
const read = (file) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
const src = fs.readFileSync(new URL('../src/world/scenarios.ts', import.meta.url), 'utf8');
const first = JSON.parse(fs.readFileSync(new URL('../src/world/worldData.json', import.meta.url), 'utf8')).nations.length + src.match(/OLD_FLAGS = \[([^\]]*)\]/)[1].match(/'[^']+'/g).length;

async function draw(sheet, flags, first, COLS, W, H) {
  const load = async (s) => { const i = new Image(); i.src = s; await i.decode(); return i; };
  const cv = document.createElement('canvas'), old = await load(sheet);
  cv.width = COLS * W; cv.height = Math.ceil((first + flags.length) / COLS) * H;
  const c = cv.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(old, 0, 0);
  for (let i = 0; i < flags.length; i++) {
    const img = await load(flags[i]), at = first + i, x = (at % COLS) * W, y = Math.floor(at / COLS) * H;
    c.fillStyle = '#f7f0dc'; c.fillRect(x, y, W, H);
    c.drawImage(img, x, y, W, H);
  }
  return cv.toDataURL('image/png');
}
process.stdout.write(`(${draw})(${JSON.stringify(read(new URL('../public/art/flags.png', import.meta.url)))},${JSON.stringify(CODES.map((k) => read(path.join(process.argv[2], `us-${k}.png`))))},${first},14,120,80)`);
