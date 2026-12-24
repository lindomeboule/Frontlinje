import { loadFromBrowser, saveToBrowser, serialize, deserialize } from '../../src/app/save';
import { ALLIANCE_WIN, STEPS_PER_DAY, SCORE_RULES, SOLO_RULES, SOLO_WIN } from '../../src/sim/balance';
import { scoreDay } from '../../src/sim/score';
import { createWorldGame } from '../../src/sim/worldSetup';
import { step } from '../../src/sim/step';
import { HOW_TO_WIN, endBody, endTitle } from '../../src/game/screenText';
import { WORLD } from '../../src/world/world';
import type { GameState } from '../../src/sim/types';

function fakeStorage(initial: Record<string, string> = {}) {
  const store = { ...initial };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  });
  return store;
}
afterEach(() => vi.unstubAllGlobals());

/** a single-player world game, the player is nation 0 */
function soloGame(rules = SOLO_RULES): GameState {
  return createWorldGame(WORLD, { seed: 3, human: 0, rules });
}

/** give a nation half the world, fully built and in good heart, so its real score passes the line */
function boost(g: GameState, nation: number): void {
  // owning many provinces and buildings is what real play does; here we take provinces from the others
  const mine = g.provinces.filter((p) => p.owner !== nation).slice(0, Math.ceil(g.provinces.length / 2));
  for (const p of mine) {
    p.owner = nation;
    p.buildings = ['barracks', 'factory', 'fortress', 'railway'];
    p.morale = 100;
  }
}

test('newSoloGameUsesPoints', () => {
  expect(SOLO_RULES).toEqual({ victory: 'score', lastDay: null, maxAllies: 3, cards: true, levelDays: [5, 12, 22], retreat: true, levy: true, places: true });
  expect(SCORE_RULES.aiCanWin).toBeUndefined();
});

test('a computer nation can win only where the rules say so, and new games do not', () => {
  const now = soloGame();
  boost(now, 1);
  scoreDay(now);
  expect(now.winner).toBeNull();
  const solo = soloGame({ ...SOLO_RULES, aiCanWin: true });
  boost(solo, 1);
  scoreDay(solo);
  expect(solo.scores[1].total).toBeGreaterThanOrEqual(SOLO_WIN);
  expect(solo.winner).toBe(1);
  expect(solo.events.some((e) => e.type === 'victory' && e.nation === 1)).toBe(true);

  const match = soloGame(SCORE_RULES);
  boost(match, 1);
  scoreDay(match);
  expect(match.winner).toBeNull();
});

test('a computer winner with allies is the member with most points', () => {
  const g = soloGame({ ...SOLO_RULES, aiCanWin: true });
  boost(g, 2);
  scoreDay(g);
  expect(g.winner).toBe(2);
});

test('holding60PercentNoLongerWinsSolo', () => {
  const g = soloGame();
  const need = Math.ceil(g.provinces.length * 0.6) + 2;
  for (const p of g.provinces.slice(0, need)) p.owner = 0;
  // the old rule would end the game on the next step; now nothing happens until a score day
  for (let i = 0; i < STEPS_PER_DAY - 2; i++) step(g);
  expect(g.winner).toBeNull();
  expect(g.scores).toEqual([]);
  // the score day runs: the win now comes from points, not from the share of provinces
  for (let i = 0; i < 4; i++) step(g);
  expect(g.scores.length).toBeGreaterThan(0);
  expect(g.scores[0].total).toBeGreaterThanOrEqual(SOLO_WIN);
  expect(g.winner).toBe(0);
});

test('oldConquestSaveLoadsAsPoints', () => {
  const g = createWorldGame(WORLD, { seed: 5, human: 0 }); // default rules are conquest
  expect(g.rules.victory).toBe('conquest');
  const store = fakeStorage();
  saveToBrowser(g);
  const loaded = loadFromBrowser();
  expect(loaded).not.toBeNull();
  expect(loaded!.rules).toEqual(SOLO_RULES);
  expect(Object.keys(store)).toHaveLength(1);
  // a points save is left alone
  const m = soloGame(SCORE_RULES);
  fakeStorage({ 'frontlinje.save.v7': serialize(m) });
  expect(loadFromBrowser()!.rules).toEqual(SCORE_RULES);
  expect(deserialize(serialize(m)).rules).toEqual(SCORE_RULES);
});

test('a save with aiCanWin round-trips and a bad aiCanWin is refused', () => {
  const g = soloGame();
  expect(deserialize(serialize(g)).rules).toEqual(SOLO_RULES);
  const bad = JSON.parse(serialize(g));
  bad.rules.aiCanWin = 'yes';
  expect(() => deserialize(JSON.stringify(bad))).toThrow(/rules/);
});

test('howToWinText', () => {
  expect(HOW_TO_WIN).toBe(`Win by reaching ${SOLO_WIN} points alone, or ${ALLIANCE_WIN} together with allies.`);
  expect(HOW_TO_WIN).toBe('Win by reaching 650 points alone, or 1250 together with allies.');
});

test('the end screen text names a computer winner', () => {
  expect(endTitle('lost', 'Germany')).toMatch(/Germany has won/);
  expect(endBody({ name: 'Germany' }, [], 900)).toMatch(/Germany has reached 900/);
});
