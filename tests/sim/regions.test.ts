import { deserialize, serialize } from '../../src/app/save';
import { countryInfo } from '../../src/game/countryInfo';
import { REGION_COLORS } from '../../src/game/map/relations';
import { describeEvent } from '../../src/game/text';
import { createWorldGame, dailyYield, regionBonuses, regionPercent, regionStandings, step, STEPS_PER_DAY, viewFor, type GameState } from '../../src/sim';
import { refreshFromWorld } from '../../src/sim/worldSetup';
import { REGION_OF_PROVINCE, REGION_OF_STATE_PROVINCE, REGIONS } from '../../src/world/regions';
import { STATES, WORLD } from '../../src/world/world';

const id = (name: string) => WORLD.nations.findIndex((n) => n.name === name);
const SWEDEN = id('Sweden'), NORWAY = id('Norway'), FINLAND = id('Finland');
const game = () => createWorldGame(WORLD, { seed: 5, human: SWEDEN });
/** the regions of the world come first, those of the states after them */
const WORLDS = REGIONS.filter((r) => REGION_OF_PROVINCE.includes(r.id)), OF_STATES = REGIONS.filter((r) => REGION_OF_STATE_PROVINCE.includes(r.id));
const give = (g: GameState, from: number, to: number) => g.provinces.forEach((p) => p.owner === from && (p.owner = to));

describe('the regions of the world', () => {
  test('everyCountryIsInExactlyOneAndEachHasTwoOrThree', () => {
    const all = WORLDS.flatMap((r) => r.nations);
    expect([...all].sort((a, b) => a - b)).toEqual(WORLD.nations.map((_, i) => i));
    for (const r of WORLDS) expect([2, 3], r.name).toContain(r.nations.length);
    // every state is in one too, and the land outside in none
    expect(OF_STATES.flatMap((r) => r.nations).sort((a, b) => a - b)).toEqual(STATES.nations.slice(0, 56).map((_, i) => i));
    expect(WORLDS.length + OF_STATES.length).toBe(REGIONS.length);
    expect(REGION_OF_PROVINCE.every((r) => r >= 0)).toBe(true);
    expect(new Set(REGIONS.map((r) => r.name)).size).toBe(REGIONS.length);
  });

  test('theCountriesOfARegionHangTogether', () => {
    const apartOn = (world: typeof WORLD, regions: typeof REGIONS) => regions.filter((r) => {
      const seen = new Set([r.nations[0]]), todo = [r.nations[0]];
      while (todo.length)
        for (const p of world.nations[todo.pop()!].provinces)
          for (const l of world.provinces[p].links) {
            const o = world.provinces[l.to].nation;
            if (r.nations.includes(o) && !seen.has(o)) seen.add(o), todo.push(o);
          }
      return seen.size < r.nations.length;
    }).map((r) => r.name);
    // a strip of other land or open water lies between them
    expect(apartOn(WORLD, WORLDS)).toEqual(['The Himalayas']);
    expect(apartOn(STATES, OF_STATES)).toEqual([]);
  });

  test('neighbouringRegionsDifferInColour', () => {
    for (const [world, of] of [[WORLD, REGION_OF_PROVINCE], [STATES, REGION_OF_STATE_PROVINCE]] as const) for (const p of world.provinces)
      for (const l of p.links) {
        const a = of[p.id], b = of[l.to];
        if (a !== b && !l.sea) expect(REGION_COLORS[a], `${REGIONS[a].name} / ${REGIONS[b].name}`).not.toBe(REGION_COLORS[b]);
      }
  });
});

describe('holding a region', () => {
  test('givesMoreTheLargerItIs', () => {
    expect([12, 16, 20, 24, 36].map(regionPercent)).toEqual([15, 20, 25, 30, 30]);
    expect(dailyYield({ morale: 100, buildings: [] })).toEqual([100, 100]);
    expect(dailyYield({ morale: 100, buildings: [] }, 60)).toEqual([160, 160]);
    expect(dailyYield({ morale: 80, buildings: ['factory'] }, 40)).toEqual([152, 112]);
  });

  test('countsOnlyWhenEveryProvinceIsTheNationsOwn', () => {
    const g = game(), here = REGIONS[0].nations.flatMap((n) => WORLD.nations[n].provinces);
    expect(regionBonuses(g.provinces).every((b) => b === 0)).toBe(true);
    give(g, NORWAY, SWEDEN);
    expect(regionBonuses(g.provinces).map((b, i) => (b ? i : -1)).filter((i) => i >= 0)).toEqual([...here].sort((a, b) => a - b));
    expect(regionStandings(g.provinces).get(0)).toMatchObject({ holder: SWEDEN, percent: 27, size: 22 });
    g.provinces[here[3]].owner = id('Russia');
    expect(regionBonuses(g.provinces).every((b) => b === 0)).toBe(true);
  });

  test('theViewTheDayAndTheStateBudgetAgree', () => {
    const before = viewFor(game(), SWEDEN), g = game();
    give(g, NORWAY, SWEDEN);
    give(g, FINLAND, SWEDEN);
    const v = viewFor(g, SWEDEN);
    expect(v.income.money).toBeGreaterThan(before.income.money * 3);
    g.nations[SWEDEN].stock = { food: 10000, wood: 1000, iron: 1000, coal: 1000, oil: 1000, money: 0 };
    for (const p of g.provinces) p.morale = 80;
    const { income, needs } = viewFor(g, SWEDEN);
    while (g.tick < STEPS_PER_DAY) step(g);
    for (const good of ['wood', 'iron', 'coal', 'oil'] as const) expect(g.nations[SWEDEN].stock[good]).toBe(1000 + income[good] - needs[good]);
  });

  test('theLastConquestIsNewsAndSoIsALoss', () => {
    const g = game(), russia = id('Russia');
    const last = WORLD.nations[NORWAY].provinces[0];
    for (const p of g.provinces) if (p.owner === NORWAY && p.id !== last) p.owner = SWEDEN;
    const pair = (a: number, b: number) => { const n = g.nations.length, [x, y] = a < b ? [a, b] : [b, a]; return (x * (2 * n - x - 1)) / 2 + (y - x - 1); };
    g.relations[pair(SWEDEN, NORWAY)] = 'war';
    g.armies = [{ ...g.armies[SWEDEN], id: 1, owner: SWEDEN, at: last }];
    step(g);
    const news = g.events.filter((e) => e.type === 'region');
    expect(news).toEqual([{ tick: 0, type: 'region', nation: SWEDEN, region: 0, held: true }]);
    expect(describeEvent(viewFor(g, SWEDEN), news[0])).toBe('You hold all of Scandinavia! Every province there yields more.');
    g.relations[pair(SWEDEN, russia)] = 'war';
    g.armies = [{ ...g.armies[0], id: 2, owner: russia, at: last }];
    step(g);
    expect(g.events.filter((e) => e.type === 'region').at(-1)).toMatchObject({ nation: SWEDEN, held: false });
    expect(deserialize(serialize(g)).events).toEqual(g.events);
  });

  test('gamesFromBeforeTheRegionsGetThem', () => {
    const g = game();
    for (const p of g.provinces) delete p.region;
    expect(regionStandings(g.provinces).size).toBe(0);
    refreshFromWorld(g);
    expect(g.provinces.map((p) => p.region)).toEqual(REGION_OF_PROVINCE);
  });

  test('theCountryFileShowsHowFarItHasCome', () => {
    const g = game(), taken = WORLD.nations[NORWAY].provinces.slice(0, 5);
    for (const p of taken) g.provinces[p].owner = SWEDEN;
    const info = countryInfo(viewFor(g, SWEDEN), g.nations[SWEDEN].capital, true, () => undefined)!;
    expect(info.regions[0]).toEqual({ region: 0, size: 22, owned: 15, percent: 27, holder: null });
  });
});
