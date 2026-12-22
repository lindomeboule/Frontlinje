// A page for trying and timing the map by itself: every kind of mark on it at once, and today's scene for both ways of drawing it.
// Not part of the game or its build. `?map=svg` shows the SVG map; `measure()` in the console runs ten seconds of wheel steps and drags.
import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ArmyMarker } from '../../src/game/mapModel';
import type { ProvinceMark } from '../../src/game/map/marks';
import type { MapMode, Side } from '../../src/game/map/relations';
import { SvgWorldMap } from '../../src/game/SvgWorldMap';
import { WorldMap } from '../../src/game/WorldMap';
import '../../src/game/styles.css';
import { createWorldGame } from '../../src/sim/worldSetup';
import type { UnitType } from '../../src/sim/types';
import { WORLD as world } from '../../src/world/world';

const query = new URLSearchParams(window.location.search);
const nation = (name: string) => world.nations.findIndex((n) => n.name === name);
const PLAYER = nation('Sweden');
const game = createWorldGame(world, { seed: 7, human: PLAYER });
const sides: Side[] = world.nations.map((n, i) => (i === PLAYER ? 'self' : ['Russia', 'Germany'].includes(n.name) ? 'enemy' : ['Norway', 'Finland'].includes(n.name) ? 'ally' : 'neutral'));
const LEADS: UnitType[] = ['infantry', 'cavalry', 'artillery', 'engineer', 'mountain', 'armored'];
const center = (p: number) => world.provinces[p].center as [number, number];

const armies: ArmyMarker[] = world.nations.flatMap((n, i) =>
  [0, 1].map((k): ArmyMarker => {
    const at = k ? n.provinces[(i * 5) % 8] : game.nations[i].capital, [x, y] = center(at);
    const m: ArmyMarker = { id: i * 2 + k, x, y, color: game.nations[i].color, units: 3 + ((i * 7 + k * 11) % 36), side: sides[i], inBattle: false, anchor: at, lead: LEADS[(i + k) % 6], far: false, boat: false, title: `Army of ${n.name}` };
    if (i !== PLAYER && sides[i] !== 'ally') return m;
    m.split = { infantry: 5, cavalry: 2, artillery: 1, armored: 0, engineer: 1, mountain: 0, ship: 0 };
    if (k === 1) {
      const link = world.provinces[at].links.find((l) => !l.sea && l.track) ?? world.provinces[at].links[0];
      m.marching = m.goal = center(link.to);
      m.eta = '5 h';
      m.legs = [{ a: center(at), b: center(link.to), track: link.track === true, sail: false, from: 0 }];
      if (i === PLAYER) m.pontoon = [(x + center(link.to)[0]) / 2, (y + center(link.to)[1]) / 2];
    } else if (i === PLAYER) (m.digging = 0.6), (m.orderFrom = at);
    else m.inBattle = true;
    return m;
  }),
);
armies.push({ ...armies[0], id: 9001, owner: 0, anchor: undefined, x: center(world.nations[PLAYER].provinces[0])[0] - 500, y: center(world.nations[PLAYER].provinces[0])[1], side: 'enemy', far: true, boat: true, units: undefined, size: 'large', title: 'A fleet' } as ArmyMarker);

const marks: ProvinceMark[] = game.provinces.map((p) => ({
  id: p.id, x: p.center[0], y: p.center[1], resource: p.resource, factory: p.owner === PLAYER && p.id % 3 === 0, fieldworks: p.id % 5 === 0,
  buildings: p.id % 4 === 0 ? ['barracks', 'fortress'] : p.id % 4 === 1 ? ['factory', 'railway', 'harbour'] : [],
  construction: p.id % 4 === 2 ? { building: 'fortress', progress: 0.4 } : undefined,
}));
const harbours = new Set(marks.filter((m) => m.buildings.includes('harbour')).map((m) => m.id));
const near = new Set(game.provinces.filter((p) => sides[p.owner] !== 'neutral' || p.neighbors.some((n) => sides[game.provinces[n.to].owner] === 'self')).map((p) => p.id));
const fogged = new Set(game.provinces.filter((p) => !near.has(p.id)).map((p) => p.id));
const Map = query.get('map') === 'svg' ? SvgWorldMap : WorldMap;

function Bench() {
  const [province, setProvince] = useState<number | null>(null);
  const [army, setArmy] = useState<number | null>(null);
  const [owners, setOwners] = useState(() => game.provinces.map((p) => p.owner));
  const [mode, setMode] = useState<MapMode>('nations');
  const [aim, setAim] = useState(false);
  const shown = useMemo(() => armies.map((a) => (a.id === army && a.legs ? { ...a, route: [[a.x, a.y], a.goal!] as [number, number][] } : a)), [army]);
  const candidates = useMemo(() => (aim ? new Set(world.provinces[world.nations[PLAYER].provinces.find((p) => world.provinces[p].sails)!].sails) : undefined), [aim]);
  // for a script that drives the page
  Object.assign(window, {
    bench: { setAim, setMode, setArmy, setProvince, player: PLAYER, armies, world, owners, conquer: (p: number, by = PLAYER) => setOwners((o) => o.map((v, i) => (i === p ? by : v))) },
    measure,
  });
  return (
    <Map
      world={world} owners={owners} colors={game.nations.map((n) => n.color)} player={PLAYER} sides={sides} marks={marks} harbours={harbours} fogged={query.has('clear') ? undefined : fogged}
      terrain={game.provinces.map((p) => p.terrain)} nationCapitals={game.nations.map((n) => n.capital)} armies={shown} selectedArmy={army} selectedProvince={province}
      selectedNation={province === null ? null : owners[province]} candidates={candidates} mapMode={mode} onMapMode={setMode} focusPlayer={query.has('home') ? 1 : undefined} touch={query.has('touch')}
      onSelect={(p) => (setProvince(p), setArmy(null))} onArmyClick={setArmy} onTrackClick={(to) => console.log('track to', to)} describe={(p) => `${game.provinces[p].terrain}, ${game.provinces[p].resource}`}
    />
  );
}

/** Ten seconds of the same wheel steps and drags for either map, every frame timed. At most one event a frame, as a browser joins real ones. */
async function measure() {
  const w = window.innerWidth, h = window.innerHeight, x = w * 0.53, y = h * 0.3, el = document.elementFromPoint(x, y)!;
  const base = { bubbles: true, cancelable: true, view: window, button: 0, pointerId: 1, pointerType: 'mouse' };
  const press = (kind: 'down' | 'move' | 'up', cx: number, cy: number) => {
    const o = { ...base, clientX: cx, clientY: cy, buttons: kind === 'up' ? 0 : 1 };
    el.dispatchEvent(new PointerEvent('pointer' + kind, o));
    (kind === 'down' ? el : window).dispatchEvent(new MouseEvent('mouse' + kind, o));
  };
  const frames: number[] = [];
  let start = 0, last = 0, step = 0, held = false;
  await new Promise<void>((done) => {
    const tick = (now: number) => {
      if (start) frames.push(now - last);
      else start = now;
      last = now;
      const t = (now - start) / 1000;
      let turn = 0, moved: number | null = null;
      for (const due = Math.floor(t * 30); step < due; step++) {
        const s = step / 30;
        if (s < 2.5) turn -= 32;
        else if (s < 6) moved = (s - 2.5) * 1.8;
        else turn += s < 8 ? 38 : -38;
      }
      if (moved !== null) {
        if (!held) (held = true), press('down', x, y);
        press('move', x + Math.sin(moved) * w * 0.3, y + (1 - Math.cos(moved)) * h * 0.25);
      } else if (held) (held = false), press('up', x, y);
      if (turn) el.dispatchEvent(new WheelEvent('wheel', { ...base, clientX: x, clientY: y, deltaY: turn }));
      if (t < 10) requestAnimationFrame(tick);
      else done();
    };
    requestAnimationFrame(tick);
  });
  const total = frames.reduce((a, b) => a + b, 0), sorted = [...frames].sort((a, b) => b - a);
  return { fps: Math.round((frames.length / total) * 1000), slowest5percent: Math.round(sorted[Math.floor(frames.length * 0.05)]), worst: Math.round(sorted[0]) };
}

createRoot(document.getElementById('root')!).render(<Bench />);
