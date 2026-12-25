import { marketOrders } from '../../src/ai/marketAi';
import { deserialize, serialize } from '../../src/app/save';
import { goodsMade, goodsStatus } from '../../src/game/goods';
import { rescue } from '../../src/game/ui/Market';
import {
  applyOrder, AUTO_FOOD_TO_DAYS, BUILDING_COST, createGame, MARKET_DAYS, MARKET_HIGHEST, MARKET_LOWEST, MARKET_NORMAL, marketStep, normalPrices, quote, RESOURCES, step, STEPS_PER_DAY, viewFor, type GameState, type Resource,
} from '../../src/sim';

const game = () => createGame({ seed: 3, nations: 4, provincesPerNation: 5, humanNation: 0 });
const trade = (g: GameState, good: Resource, amount: number, nation = 0) => applyOrder(g, { type: 'market', nation, good, amount });

describe('prices', () => {
  test('aLotCostsTheBasePriceAndTheMerchantsShare', () => {
    expect(quote('food', 100, MARKET_NORMAL, 30)).toEqual({ money: 230, level: 1030 });
    expect(quote('iron', -100, MARKET_NORMAL, 30)).toEqual({ money: 225, level: 970 });
  });

  test('eachLotIsDearerThanTheLast', () => {
    const one = quote('oil', 100, MARKET_NORMAL, 30).money;
    expect(quote('oil', 1000, MARKET_NORMAL, 30).money).toBeGreaterThan(one * 10);
    expect(quote('oil', -1000, MARKET_NORMAL, 30).money).toBeLessThan(quote('oil', -100, MARKET_NORMAL, 30).money * 10);
  });

  test('buyingAndSellingAgainAlwaysLoses', () => {
    for (const s of [3, 5, 30])
      for (const level of [MARKET_LOWEST, 700, MARKET_NORMAL, 2000, MARKET_HIGHEST])
        for (const n of [100, 1000, 5000])
          for (const good of RESOURCES) {
            const buy = quote(good, n, level, s), back = quote(good, -n, buy.level, s);
            expect(back.money).toBeLessThan(buy.money);
            const sell = quote(good, -n, level, s), again = quote(good, n, sell.level, s);
            expect(sell.money).toBeLessThan(again.money);
          }
  });

  test('aBiggerWorldHasADeeperMarket', () => {
    expect(marketStep(4)).toBe(30);
    expect(marketStep(175)).toBe(5);
  });

  test('pricesStayWithinTheirLimits', () => {
    expect(quote('coal', 5000, 2900, 30).level).toBe(MARKET_HIGHEST);
    expect(quote('coal', -5000, 420, 30).level).toBe(MARKET_LOWEST);
  });
});

describe('the order', () => {
  test('goodsAndMoneyChangeHandsAndThePriceClimbs', () => {
    const g = game(), n = g.nations[0];
    n.stock = { food: 0, wood: 0, iron: 0, coal: 0, oil: 0, money: 1000 };
    expect(trade(g, 'food', 200).ok).toBe(true);
    expect(n.stock.food).toBe(200);
    expect(n.stock.money).toBe(1000 - quote('food', 200, MARKET_NORMAL, 30).money);
    expect(g.market!.food).toBeGreaterThan(MARKET_NORMAL);
    expect(g.market!.iron).toBe(MARKET_NORMAL);
    expect(trade(g, 'food', -200).ok).toBe(true);
    expect(n.stock.money).toBeLessThan(1000);
  });

  test('aRefusedOrderChangesNothing', () => {
    const g = game();
    g.nations[0].stock.money = 50;
    g.nations[0].stock.oil = 90;
    const before = JSON.stringify(g);
    for (const [good, amount] of [['food', 10], ['oil', -10], ['food', 5], ['food', 0], ['food', 510], ['food', NaN], ['food', 1.5], ['money', 10], ['gold', 10], ['toString', 10]] as [Resource, number][])
      expect(trade(g, good, amount).ok).toBe(false);
    expect(JSON.stringify(g)).toBe(before);
  });

  test('pricesGoBackToNormal', () => {
    const g = game();
    g.market = { ...normalPrices(), food: 2000, oil: 500, iron: 1003 };
    for (let i = 0; i < STEPS_PER_DAY; i++) step(g);
    expect(g.market.food).toBeLessThan(2000);
    expect(g.market.oil).toBeGreaterThan(500);
    for (let i = 0; i < STEPS_PER_DAY * 70; i++) step(g);
    expect(g.market).toEqual(normalPrices());
  });

  test('aSavedGameKeepsItsPricesAndAnOldOneHasNormalOnes', () => {
    const g = game();
    expect(viewFor(g, 0).market).toEqual(normalPrices());
    g.nations[0].stock.money = 5000;
    trade(g, 'coal', 500);
    expect(deserialize(serialize(g)).market).toEqual(g.market);
    const broken = JSON.parse(serialize(g));
    broken.market.coal = -4;
    expect(() => deserialize(JSON.stringify(broken))).toThrow();
  });
});

describe('buying what is lacking along with an order', () => {
  const build = (g: GameState, buyMissing?: boolean) => {
    const p = g.provinces.find((q) => q.owner === 0 && !q.buildings.length)!;
    return { p, result: applyOrder(g, { type: 'build', nation: 0, province: p.id, building: 'factory', ...(buyMissing === undefined ? {} : { buyMissing }) }) };
  };
  const short = (money: number) => ({ food: 0, wood: 400, iron: 410, coal: 300, oil: 0, money });

  test('onlyTheLackingGoodIsBoughtAndTheBuildingStarts', () => {
    const g = game(), n = g.nations[0], price = quote('iron', 100, MARKET_NORMAL, 30).money;
    n.stock = short(BUILDING_COST.factory.money! + price);
    const { p, result } = build(g, true);
    expect(result.ok).toBe(true);
    expect(p.construction?.building).toBe('factory');
    expect(n.stock).toEqual({ food: 0, wood: 0, iron: 10, coal: 0, oil: 0, money: 0 });
    expect(g.market!.iron).toBeGreaterThan(MARKET_NORMAL);
    expect(g.market!.wood).toBe(MARKET_NORMAL);
  });

  test('withoutTheMoneyForBothNothingHappens', () => {
    const g = game();
    g.nations[0].stock = short(BUILDING_COST.factory.money! + quote('iron', 100, MARKET_NORMAL, 30).money - 1);
    const before = JSON.stringify(g);
    expect(build(g, true).result.ok).toBe(false);
    expect(build(g).result.ok).toBe(false);
    expect(JSON.stringify(g)).toBe(before);
  });

  test('nothingIsBoughtUnlessAskedFor', () => {
    const g = game();
    g.nations[0].stock = short(1000);
    expect(build(g).result.ok).toBe(false);
    expect(build(g, 'yes' as never).result.ok).toBe(false);
  });
});

describe('food bought by itself', () => {
  const hungry = (on: boolean, money = 5000) => {
    const g = game();
    for (const p of g.provinces) if (p.owner === 0) p.resource = 'iron';
    g.nations[0].stock = { food: 0, wood: 0, iron: 0, coal: 0, oil: 0, money };
    g.armies.find((a) => a.owner === 0)!.hp.infantry *= 4;
    if (on) expect(applyOrder(g, { type: 'autoFood', nation: 0, on: true }).ok).toBe(true);
    while (g.tick < STEPS_PER_DAY) step(g);
    return g;
  };
  const eaten = (g: GameState) => viewFor(g, 0).upkeep;

  test('keepsTheArmyFedAndAReserve', () => {
    const g = hungry(true);
    expect(g.events.some((e) => e.type === 'starving' && e.nation === 0)).toBe(false);
    expect(g.nations[0].stock.food).toBeGreaterThanOrEqual(eaten(g) * (AUTO_FOOD_TO_DAYS - 1));
    expect(viewFor(g, 0).autoFood).toBe(true);
    expect(deserialize(serialize(g)).nations[0].autoFood).toBe(true);
  });

  test('isOffUntilAskedForAndCanBeTurnedOff', () => {
    expect(hungry(false).events.some((e) => e.type === 'starving' && e.nation === 0)).toBe(true);
    const g = hungry(true);
    applyOrder(g, { type: 'autoFood', nation: 0, on: false });
    expect(viewFor(g, 0).autoFood).toBe(false);
  });

  test('neverSpendsMoneyItDoesNotHave', () => {
    expect(hungry(true, 0).nations[0].stock.money).toBeGreaterThanOrEqual(0);
  });
});

test('theLastDaysPricesAreKept', () => {
  const g = game();
  for (let i = 0; i < STEPS_PER_DAY; i++) step(g);
  expect(viewFor(g, 0).marketDays).toBeNull();
  g.nations[0].stock.money = 5000;
  trade(g, 'iron', 500);
  const peak = g.market!.iron;
  for (let i = 0; i < STEPS_PER_DAY * (MARKET_DAYS + 3); i++) step(g);
  expect(g.marketDays!.iron.length).toBe(MARKET_DAYS);
  expect(Math.max(...g.marketDays!.iron)).toBeLessThan(peak);
  expect(deserialize(serialize(g)).marketDays).toEqual(g.marketDays);
});

describe('the computer', () => {
  test('buysFoodBeforeItsArmyStarvesAndSellsWhatPilesUp', () => {
    const g = game(), v = viewFor(g, 1);
    const hungry = { ...v, upkeep: 200, needs: { food: 200, wood: 0, iron: 0, coal: 0, oil: 0 }, income: { ...v.income, food: 80 }, stock: { ...v.stock, food: 100, wood: 600, coal: 600, oil: 600, iron: 3200, money: 4000 } };
    const orders = marketOrders(hungry, { ...hungry.stock });
    expect(orders).toEqual([
      { type: 'market', nation: 1, good: 'food', amount: 900 },
      { type: 'market', nation: 1, good: 'iron', amount: -500 },
    ]);
    const poor = { ...hungry, stock: { ...hungry.stock, iron: 0, money: 450 } };
    expect(marketOrders(poor, { ...poor.stock })).toEqual([{ type: 'market', nation: 1, good: 'food', amount: 100 }]);
    // not when the price has fallen, and never out of the stores of a person who is away
    const cheap = { ...hungry, market: { ...hungry.market, iron: 800 } };
    expect(marketOrders(cheap, { ...cheap.stock }).map((o) => o.type === 'market' && o.good)).toEqual(['food']);
    const away = { ...hungry, nations: hungry.nations.map((n) => ({ ...n, isHuman: true })) };
    expect(marketOrders(away, { ...away.stock }).map((o) => o.type === 'market' && o.good)).toEqual(['food']);
    expect(marketOrders({ ...hungry, needs: { ...hungry.needs, food: 0 }, upkeep: 0, stock: { ...v.stock } }, { ...v.stock })).toEqual([]);
  });
});

describe('how the player stands with each good', () => {
  const v = viewFor(game(), 0);
  const of = (good: Resource, over: object) => goodsStatus({ ...v, ...over }).find((s) => s.good === good)!;

  test('foodIsJudgedByHowLongItLasts', () => {
    const at = (food: number, income: number, upkeep: number) => of('food', { needs: { ...v.needs, food: upkeep }, stock: { ...v.stock, food }, income: { ...v.income, food: income } });
    expect(at(1000, 200, 100)).toMatchObject({ tone: 'good', net: 100 });
    expect(at(50, 200, 100)).toMatchObject({ tone: 'tight' });
    expect(at(1000, 100, 200)).toMatchObject({ tone: 'tight', note: 'Lasts 10 days' });
    expect(at(300, 100, 200)).toMatchObject({ tone: 'short', note: 'Lasts 3 days' });
    expect(at(50, 100, 200)).toMatchObject({ tone: 'short', note: 'Runs out within a day' });
  });

  test('theOthersByWhatTheyAreEnoughFor', () => {
    const iron = (stock: number, perDay: number) => of('iron', { stock: { ...v.stock, iron: stock }, income: { ...v.income, iron: perDay } });
    expect(iron(900, 0).tone).toBe('good');
    expect(iron(200, 80)).toMatchObject({ tone: 'tight', note: 'Enough for some orders, everything in 9 days' });
    expect(iron(50, 0)).toMatchObject({ tone: 'short', note: 'Too little to order with, you make none' });
  });

  test('everyCountrysGoodsAreKnown', () => {
    const made = goodsMade(v, 2);
    expect(made.reduce((s, m) => s + m.provinces, 0)).toBe(v.provinces.filter((p) => p.owner === 2).length);
  });

  test('theQuickPurchaseIsWhatTheMoneyIsEnoughFor', () => {
    expect(rescue('food', { ...v.stock, money: 10000 }, normalPrices(), 5)?.amount).toBe(500);
    expect(rescue('food', { ...v.stock, money: 500 }, normalPrices(), 5)?.amount).toBe(200);
    expect(rescue('food', { ...v.stock, money: 50 }, normalPrices(), 5)).toBeNull();
  });
});
