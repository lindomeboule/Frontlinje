import './style.css';
import { GameLoop, type Speed } from '../app/loop';
import { clearSave, loadFromBrowser, saveToBrowser } from '../app/save';
import { createGame, viewFor, type GameState, type NationView, type Order } from '../sim';
import { armyClicked } from './input';
import { createMapView, type Selection } from './mapView';
import { createPanels } from './panels';

const app = document.getElementById('app')!;
app.innerHTML = `
  <div class="layout">
    <div class="map-wrap"><svg class="map" role="img" aria-label="Karta"></svg></div>
  </div>
  <div class="overlay" hidden></div>`;
const layout = app.querySelector<HTMLElement>('.layout')!;
const overlay = app.querySelector<HTMLElement>('.overlay')!;
const svg = app.querySelector<SVGSVGElement>('svg.map')!;

let loop: GameLoop | null = null;
let me = 0;
let view: NationView | null = null;
let selection: Selection = { army: null, province: null };
let lastSpeed: Speed = 600;
let dirty = true;
let announcedWinner = false;

const canOrder = () => !!loop && !!view && view.winner === null && !!view.nations[me]?.alive;

function order(o: Order): void {
  if (!loop || !canOrder()) return;
  loop.submit(o);
  dirty = true;
}

const map = createMapView(svg, {
  armyClick(id) {
    if (!view) return;
    const result = armyClicked(view, selection, id, canOrder());
    selection = result.selection;
    if (result.order) order(result.order);
    dirty = true;
  },
  provinceClick(id) {
    const chosen = selection.army === null ? undefined : view?.armies.find((a) => a.id === selection.army);
    if (chosen && chosen.owner === me && canOrder()) order({ type: 'move', nation: me, army: chosen.id, to: id });
    else selection = { army: null, province: id };
    dirty = true;
  },
});

const panels = createPanels(layout, {
  speed: setSpeed,
  newGame: () => showNewGame(true),
  selectArmy(army) {
    selection = { army, province: null };
    dirty = true;
  },
  split: (army, units) => order({ type: 'split', nation: me, army, units }),
  build(province, building) {
    order({ type: 'build', nation: me, province, building });
  },
  recruit(province, unit) {
    order({ type: 'recruit', nation: me, province, unit });
  },
  merge(army, into) {
    order({ type: 'merge', nation: me, army, into });
    selection = { army: into, province: null };
  },
  halt: (army) => order({ type: 'halt', nation: me, army }),
  declareWar: (target) => order({ type: 'declareWar', nation: me, target }),
  propose: (target, kind, trade) =>
    order(trade ? { type: 'propose', nation: me, target, kind, trade } : { type: 'propose', nation: me, target, kind }),
  respond: (proposal, accept) => order({ type: 'respond', nation: me, proposal, accept }),
  cancelTreaty: (target) => order({ type: 'cancelTreaty', nation: me, target }),
});

function setSpeed(speed: Speed): void {
  if (!loop) return;
  if (speed !== 0) lastSpeed = speed;
  loop.speed = speed;
  if (speed === 0) saveToBrowser(loop.state);
  dirty = true;
}

function start(state: GameState, isNew: boolean): void {
  loop = new GameLoop(state, {
    onRejected: (_o, reason) => panels.notice(reason),
    onDay: (s) => saveToBrowser(s),
  });
  me = state.nations.find((n) => n.isHuman)?.id ?? 0;
  selection = { army: null, province: null };
  announcedWinner = false;
  overlay.hidden = true;
  view = viewFor(state, me);
  map.render(view, selection);
  if (view.provinces.length > 60) map.focus(view.nations[me].capital);
  else map.fit();
  if (isNew) saveToBrowser(state);
  dirty = true;
}

function seedFromText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return Date.now() >>> 0;
  if (/^\d+$/.test(trimmed)) return Number(trimmed) >>> 0;
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) hash = Math.imul(hash ^ trimmed.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function showNewGame(canCancel: boolean): void {
  if (loop) loop.speed = 0;
  overlay.hidden = false;
  overlay.innerHTML = `
    <form class="dialog">
      <h1>Nytt spel</h1>
      <p>Du leder en nation mot datorstyrda grannar. Erövra 60 % av provinserna för att vinna.</p>
      <label>Antal nationer (2–100)
        <input name="nations" type="number" min="2" max="100" value="6" required>
      </label>
      <label>Frö för kartan (valfritt – samma frö ger samma karta)
        <input name="seed" type="text" autocomplete="off">
      </label>
      <p class="error" hidden></p>
      <div class="buttons">
        ${canCancel ? '<button type="button" class="cancel">Avbryt</button>' : ''}
        <button type="submit">Starta</button>
      </div>
    </form>`;
  const form = overlay.querySelector('form')!;
  const error = form.querySelector<HTMLElement>('.error')!;
  form.querySelector('.cancel')?.addEventListener('click', () => {
    overlay.hidden = true;
    dirty = true;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const nations = Number(data.get('nations'));
    if (!Number.isInteger(nations) || nations < 2 || nations > 100) {
      error.textContent = 'Ange ett helt antal nationer mellan 2 och 100.';
      error.hidden = false;
      return;
    }
    start(
      createGame({ seed: seedFromText(String(data.get('seed') ?? '')), nations, provincesPerNation: nations > 20 ? 6 : 7 }),
      true,
    );
  });
  form.querySelector<HTMLInputElement>('input[name=nations]')!.focus();
}

function showWinner(v: NationView): void {
  const winner = v.nations[v.winner!];
  overlay.hidden = false;
  overlay.innerHTML = `
    <div class="dialog">
      <h1></h1>
      <p></p>
      <div class="buttons"><button type="button" class="look">Titta på kartan</button><button type="button" class="again">Nytt spel</button></div>
    </div>`;
  overlay.querySelector('h1')!.textContent = v.winner === me ? 'Du har vunnit!' : `${winner.name} har vunnit`;
  overlay.querySelector('p')!.textContent = `${winner.name} äger ${winner.provinces} av ${v.provinces.length} provinser.`;
  overlay.querySelector('.look')!.addEventListener('click', () => (overlay.hidden = true));
  overlay.querySelector('.again')!.addEventListener('click', () => showNewGame(true));
  clearSave();
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || !overlay.hidden) return;
  if (e.code === 'Space') {
    e.preventDefault();
    // a focused button would otherwise also be pressed by the space bar
    if (e.target instanceof HTMLButtonElement) e.target.blur();
    setSpeed(loop && loop.speed !== 0 ? 0 : lastSpeed);
  } else if (e.code === 'Escape') {
    selection = { army: null, province: null };
    dirty = true;
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && loop && loop.state.winner === null) saveToBrowser(loop.state);
});

let previous = performance.now();
function frame(now: number): void {
  const elapsed = now - previous;
  previous = now;
  try {
    tick(elapsed);
  } catch (error) {
    console.error(error);
    abandonGame();
  } finally {
    requestAnimationFrame(frame);
  }
}

function tick(elapsed: number): void {
  if (!loop) return;
  const ran = loop.advance(elapsed);
  if (ran === 0 && !dirty) return;
  dirty = false;
  view = viewFor(loop.state, me);
  if (selection.army !== null && !view.armies.some((a) => a.id === selection.army)) selection = { army: null, province: null };
  map.render(view, selection);
  panels.render(view, selection, loop.speed);
  if (view.winner !== null && !announcedWinner) {
    announcedWinner = true;
    showWinner(view);
  }
}

/** The game on screen cannot be run or shown: drop it and its save, and offer a new one. */
function abandonGame(): void {
  loop = null;
  view = null;
  clearSave();
  showNewGame(false);
  overlay.querySelector('p')!.textContent = 'Det sparade spelet gick inte att läsa. Starta ett nytt.';
}

const saved = loadFromBrowser();
if (!saved) showNewGame(false);
else
  try {
    start(saved, false);
  } catch (error) {
    console.error(error);
    abandonGame();
  }
requestAnimationFrame(frame);
