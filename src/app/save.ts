import type { GameState } from '../sim';

export const SAVE_KEY = 'frontlinje.save.v1';

export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

const TERRAINS = ['plain', 'forest', 'mountain', 'coast'];
const EVENT_TYPES = ['arrived', 'battle', 'armyDestroyed', 'conquered', 'eliminated', 'victory'];

function check(ok: boolean, what: string): asserts ok {
  if (!ok) throw new Error(`saved game is damaged: ${what}`);
}
const isObj = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNat = (v: unknown): v is number => isInt(v) && v >= 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPoint = (v: unknown) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);

/**
 * Throws when the text is not a saved game this version can read. Everything the game later
 * relies on is checked here, so a damaged save is refused at the door instead of crashing mid-game.
 */
export function deserialize(json: string): GameState {
  const s: unknown = JSON.parse(json);
  check(isObj(s), 'not a saved game');
  check(s.version === 1, 'unknown version');
  check(Array.isArray(s.provinces) && Array.isArray(s.nations) && Array.isArray(s.armies) && Array.isArray(s.events), 'lists');
  check(isNat(s.tick) && isNat(s.rng) && isNat(s.seed) && isNat(s.nextArmyId), 'counters');
  check(isNum(s.width) && isNum(s.height) && s.width > 0 && s.height > 0, 'map size');
  const provinces = s.provinces.length, nations = s.nations.length;
  check(provinces > 0 && nations >= 2, 'empty');
  const isProvince = (v: unknown) => isNat(v) && v < provinces;
  const isNation = (v: unknown) => isNat(v) && v < nations;
  check(s.winner === null || isNation(s.winner), 'winner');

  s.provinces.forEach((p: unknown, i: number) => {
    check(isObj(p) && p.id === i && typeof p.name === 'string', 'province');
    check(isPoint(p.center) && Array.isArray(p.polygon) && p.polygon.length >= 3 && p.polygon.every(isPoint), 'province shape');
    check(Array.isArray(p.neighbors) && p.neighbors.every((e: unknown) => isObj(e) && isProvince(e.to) && isInt(e.km) && e.km > 0), 'roads');
    check(TERRAINS.includes(p.terrain) && isNation(p.owner) && isNum(p.morale), 'province state');
  });
  s.nations.forEach((n: unknown, i: number) => {
    check(isObj(n) && n.id === i && typeof n.name === 'string' && typeof n.color === 'string', 'nation');
    check(isProvince(n.capital) && typeof n.isHuman === 'boolean' && typeof n.alive === 'boolean', 'nation state');
  });
  const ids = new Set<number>();
  for (const a of s.armies as unknown[]) {
    check(isObj(a) && isNat(a.id) && a.id < s.nextArmyId && !ids.has(a.id), 'army id');
    ids.add(a.id);
    check(isNation(a.owner) && isObj(a.hp) && isNat(a.hp.infantry) && a.hp.infantry > 0, 'army strength');
    check(isProvince(a.at) && Array.isArray(a.path) && a.path.every(isProvince), 'army position');
    check(isNum(a.progressM) && a.progressM >= 0 && typeof a.inBattle === 'boolean', 'army state');
  }
  for (const e of s.events as unknown[]) {
    check(isObj(e) && isNat(e.tick) && EVENT_TYPES.includes(e.type), 'event');
    if (e.type === 'battle') check(Array.isArray(e.nations) && e.nations.every(isNation), 'battle event');
  }
  return s as unknown as GameState;
}

/** Saving is best effort: a full or blocked browser store must never stop the game. */
export function saveToBrowser(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
  } catch {
    // nothing to do: the game goes on unsaved
  }
}

/** The saved game, or null when there is none. A damaged save is thrown away. */
export function loadFromBrowser(): GameState | null {
  let text: string | null;
  try {
    text = localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (text === null) return null;
  try {
    return deserialize(text);
  } catch {
    clearSave();
    return null;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
