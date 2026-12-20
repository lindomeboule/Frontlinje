import { CONQUEST_RULES, START_STOCK, START_UNITS, UNIT_HP } from './balance';
import { pairCount } from './relations';
import { START_STATECRAFT } from './statecraft';
import { generateMap } from './mapgen';
import { noUnits, type GameState, type MatchRules, type Nation, type NationId, type Province, type ProvinceId } from './types';

export interface NewGameOptions {
  seed: number;
  nations: number;
  provincesPerNation?: number;
  humanNation?: NationId | null;
  rules?: MatchRules;
}

const TITLES = ['Kungariket', 'Republiken', 'Hertigdömet', 'Furstendömet', 'Förbundet', 'Kejsardömet'];

function dist2(a: Province, b: Province): number {
  const dx = a.center[0] - b.center[0], dy = a.center[1] - b.center[1];
  return dx * dx + dy * dy;
}

/** Capitals spread out: start nearest the corner, then always the province farthest from those chosen. */
function pickCapitals(provinces: Province[], count: number): ProvinceId[] {
  let first = 0;
  let best = Infinity;
  for (const p of provinces) {
    const d = p.center[0] * p.center[0] + p.center[1] * p.center[1];
    if (d < best) {
      best = d;
      first = p.id;
    }
  }
  const chosen = [first];
  const minDist = provinces.map((p) => dist2(p, provinces[first]));
  while (chosen.length < count) {
    let pick = -1;
    let far = -1;
    for (const p of provinces)
      if (minDist[p.id] > far) {
        far = minDist[p.id];
        pick = p.id;
      }
    chosen.push(pick);
    for (const p of provinces) minDist[p.id] = Math.min(minDist[p.id], dist2(p, provinces[pick]));
  }
  return chosen;
}

/** Nations take turns claiming the free province next to their land that is closest to their capital. */
function growTerritories(provinces: Province[], capitals: ProvinceId[]): void {
  capitals.forEach((c, nation) => (provinces[c].owner = nation));
  const lands: ProvinceId[][] = capitals.map((c) => [c]);
  let claimed = true;
  while (claimed) {
    claimed = false;
    for (let nation = 0; nation < capitals.length; nation++) {
      const capital = provinces[capitals[nation]];
      let pick = -1;
      let best = Infinity;
      for (const id of lands[nation])
        for (const e of provinces[id].neighbors) {
          const cand = provinces[e.to];
          if (cand.owner !== -1) continue;
          const d = dist2(cand, capital);
          if (d < best || (d === best && cand.id < pick)) {
            best = d;
            pick = cand.id;
          }
        }
      if (pick === -1) continue;
      provinces[pick].owner = nation;
      lands[nation].push(pick);
      claimed = true;
    }
  }
}

/** Would the nation's land still hang together without this province? */
function staysWhole(provinces: Province[], owner: number, without: ProvinceId, size: number): boolean {
  const start = provinces.find((p) => p.owner === owner && p.id !== without);
  if (!start) return false;
  const seen = new Set<ProvinceId>([start.id]);
  const queue = [start.id];
  while (queue.length)
    for (const e of provinces[queue.pop()!].neighbors) {
      const p = provinces[e.to];
      if (p.owner !== owner || p.id === without || seen.has(p.id)) continue;
      seen.add(p.id);
      queue.push(p.id);
    }
  return seen.size === size - 1;
}

/**
 * Start areas are evened out: the smallest nation gets a province from the nearest nation that
 * has at least two more, passed along from neighbour to neighbour when they do not share a border.
 */
function evenOut(provinces: Province[], capitals: ProvinceId[]): void {
  const count = capitals.length;
  const sizes = capitals.map(() => 0);
  for (const p of provinces) sizes[p.owner]++;
  const isCapital = new Set(capitals);

  /** A province `from` can hand to `to` without losing its capital or falling apart; -1 if none. */
  const gift = (from: number, to: number): ProvinceId => {
    for (const p of provinces) {
      if (p.owner !== from || isCapital.has(p.id)) continue;
      if (!p.neighbors.some((e) => provinces[e.to].owner === to)) continue;
      if (staysWhole(provinces, from, p.id, sizes[from])) return p.id;
    }
    return -1;
  };

  for (let round = 0; round < provinces.length * 2; round++) {
    const order = sizes.map((_, id) => id).sort((x, y) => sizes[x] - sizes[y] || x - y);
    let moved = false;
    for (const small of order) {
      // breadth-first over nations: who can pass a province towards `small`?
      const next = new Array<number>(count).fill(-1); // next[n] = the nation n gives to
      const seen = new Array<boolean>(count).fill(false);
      seen[small] = true;
      const queue = [small];
      let donor = -1;
      for (let i = 0; i < queue.length && donor === -1; i++) {
        const receiver = queue[i];
        const around = new Set<number>();
        for (const p of provinces)
          if (p.owner === receiver) for (const e of p.neighbors) around.add(provinces[e.to].owner);
        for (const n of [...around].sort((x, y) => x - y)) {
          if (seen[n] || gift(n, receiver) === -1) continue;
          seen[n] = true;
          next[n] = receiver;
          if (sizes[n] >= sizes[small] + 2) {
            donor = n;
            break;
          }
          queue.push(n);
        }
      }
      if (donor === -1) continue;
      // pass one province along the chain, starting at the big nation: a nation that has just
      // received one can always still give the one it was going to
      const chain: number[] = [];
      for (let n = donor; n !== small; n = next[n]) chain.push(n);
      let ok = true;
      for (let i = 0; i < chain.length && ok; i++) {
        const from = chain[i], to = next[from];
        const id = gift(from, to);
        if (id === -1) ok = false;
        else {
          provinces[id].owner = to;
          sizes[from]--;
          sizes[to]++;
        }
      }
      moved = true;
      break;
    }
    if (!moved) return;
  }
}

export function createGame(opts: NewGameOptions): GameState {
  const count = opts.nations;
  const perNation = opts.provincesPerNation ?? 7;
  if (!Number.isInteger(count) || count < 2 || count > 100) throw new Error('nations must be an integer from 2 to 100');
  if (!Number.isInteger(perNation) || perNation < 2) throw new Error('provincesPerNation must be an integer of at least 2');
  const human = opts.humanNation === undefined ? 0 : opts.humanNation;

  const seed = opts.seed >>> 0;
  const rngState = { rng: seed };
  const map = generateMap(rngState, count * perNation);
  const capitals = pickCapitals(map.provinces, count);
  growTerritories(map.provinces, capitals);
  evenOut(map.provinces, capitals);
  // nobody starts unable to feed an army: a start area without food grows it in the capital
  capitals.forEach((capital, nation) => {
    if (!map.provinces.some((p) => p.owner === nation && p.resource === 'food')) map.provinces[capital].resource = 'food';
  });

  const nations: Nation[] = capitals.map((capital, id) => ({
    id,
    name: `${TITLES[id % TITLES.length]} ${map.provinces[capital].name}`,
    color: `hsl(${Math.round((id * 360) / count)} 55% ${id % 2 ? 45 : 60}%)`,
    capital,
    isHuman: id === human,
    alive: true,
    stock: { ...START_STOCK },
    statecraft: { ...START_STATECRAFT, budget: { ...START_STATECRAFT.budget } },
  }));
  for (const capital of capitals) map.provinces[capital].buildings = ['barracks'];

  return {
    version: 6,
    seed,
    rng: rngState.rng,
    tick: 0,
    width: map.width,
    height: map.height,
    provinces: map.provinces,
    nations,
    armies: capitals.map((capital, id) => ({
      id,
      owner: id,
      hp: { ...noUnits(), infantry: START_UNITS * UNIT_HP },
      at: capital,
      path: [],
      progressM: 0,
      inBattle: false,
    })),
    nextArmyId: count,
    events: [],
    winner: null,
    relations: new Array(pairCount(count)).fill('peace'),
    peaceMade: new Array(pairCount(count)).fill(-1),
    proposals: [],
    nextProposalId: 0,
    opinion: nations.map(() => new Array<number>(count).fill(0)),
    rules: { ...(opts.rules ?? CONQUEST_RULES) },
    scores: [],
  };
}
