// What the country panel shows for a clicked province, and the order a diplomacy button gives.
// Shared by the single-player game and a match on the server.
import { leadersOf } from '../sim/bounty';
import { sameTeam } from '../sim/relations';
import { PLANE_TYPES, PLANES, planeCount, flightKm, flightSteps, inDroneRange, regionStandings, STEPS_PER_HOUR, type NationView, type ProvinceView, type Order, type Trade } from '../sim';
import { layoutOf } from '../world/scenarios';
import { worldOf } from '../world/scenarios';
import { actionsFor, dayOf, type DiplomacyAction } from './diplomacy';
import { goodsMade, goodsStatus } from './goods';
import { planRows } from './plan';
import { sizesText } from './screenText';
import { averageMorale, stateContext } from './text';
import type { CountryInfo, DiplomacyRow, Relation } from './ui/CountryPanel';
import type { AirBase } from './ui/AirPanel';
import { HeroHere, HeroSpot } from './ui/Heroes';
import type { SavedReport } from '../match/history';
import { BooksReport, OldReports, SpiesAbroad, SpiesHome } from './ui/Spies';
import { MissionCard } from './ui/MissionCard';
import { ProvinceSection } from './ui/ProvinceSection';
import type { RegionProgress } from './ui/Regions';

/** the airfields listed on a province, the nearest ones */
const AIR_BASES_SHOWN = 3;

/** Own airfields with planes that may go to a province and reach it: to another own airfield, or over foreign land (at peace only scouts). */
export function airBasesFor(view: NationView, to: ProvinceView): AirBase[] {
  const goes = to.owner === view.me ? (to.buildings.includes('airfield') ? PLANE_TYPES : []) : view.nations[to.owner]?.relation === 'war' ? PLANE_TYPES : (['scout'] as const);
  if (!goes.length) return [];
  return view.provinces
    .filter((p) => p.owner === view.me && p.id !== to.id && p.planes && p.buildings.includes('airfield'))
    .map((p): AirBase => ({ province: p, ready: Object.fromEntries(goes.filter((t) => p.planes![t] && flightKm(p, to) <= PLANES[t].km).map((t) => [t, planeCount(p.planes, t)])) }))
    .filter((b) => Object.keys(b.ready).length > 0)
    .sort((a, b) => flightKm(a.province, to) - flightKm(b.province, to))
    .slice(0, AIR_BASES_SHOWN);
}

/** The panel's contents for the nation owning `province`, or null. Orders go through `order`. */
export function countryInfo(view: NationView, province: number, canOrder: boolean, order: (o: Order) => unknown, reports: readonly SavedReport[] = []): CountryInfo | null {
  const pv = view.provinces[province];
  const n = view.nations[pv.owner];
  if (!n || pv.out) return null;
  const isPlayer = n.id === view.me;
  const around = new Map<number, boolean>(), world = worldOf(view.map);
  for (const p of view.provinces)
    if (p.owner === n.id)
      for (const l of world.provinces[p.id].links) {
        if (view.provinces[l.to].out) continue;
        const o = view.provinces[l.to].owner;
        if (o !== n.id) around.set(o, (around.get(o) ?? false) || !l.sea);
      }
  const rows: DiplomacyRow[] = [...around].map(([o, land]) => {
    const other = view.nations[o];
    const relation: Relation = isPlayer
      ? (other.relation ?? 'peace')
      : o === view.me
        ? (n.relation ?? 'peace')
        : n.atWarWith.includes(o) ? 'war' : n.alliedWith.includes(o) ? 'alliance' : 'peace';
    return { nation: o, name: other.name, color: other.color, relation, neighbour: land, opinion: isPlayer ? other.opinionOfMe : undefined };
  });
  rows.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const standings = regionStandings(view.provinces);
  const progress = (region: number | undefined): RegionProgress | undefined => {
    const r = region === undefined ? undefined : standings.get(region);
    return r && { region: r.region, size: r.size, percent: r.percent, owned: r.owned.get(n.id) ?? 0, holder: r.holder === null ? null : r.holder === view.me ? 'You' : view.nations[r.holder].name, ...(view.today?.region === r.region ? { today: view.today.kind } : {}) };
  };
  // the regions it has land in, the nearest to whole first
  const regions = [...standings.keys()].map((k) => progress(k)!).filter((r) => r.owned > 0).sort((a, b) => b.owned / b.size - a.owned / a.size || b.size - a.size);
  const theirs = view.armies.filter((a) => a.owner === n.id);
  // the drones that reach this province when it is an enemy's, the nearest first
  const bases = n.relation === 'war' && !isPlayer ? view.provinces.filter((p) => p.owner === view.me && (p.drones ?? 0) > 0 && inDroneRange(p, pv)).sort((a, b) => flightKm(a, pv) - flightKm(b, pv)) : [], base = bases[0];
  return {
    id: n.id,
    name: n.name,
    flag: layoutOf(view.map).flags[n.id],
    banner: n.flag,
    color: n.color,
    isPlayer,
    alive: n.alive,
    standing: [sameTeam(view, view.me, n.id) ? 'your team' : n.team && !isPlayer ? `team ${n.team}` : '', leadersOf(view).includes(n.id) ? (view.rules.teams ? 'leading team' : 'leads the game') : ''].filter(Boolean).join(' · '),
    provinces: n.provinces,
    own:
      isPlayer && view.projection
        ? { context: stateContext(view), morale: averageMorale(view), stock: view.stock, income: view.income, pay: view.pay, upkeep: view.upkeep, stores: goodsStatus(view), prices: view.market, marketStep: view.marketStep, marketDays: view.marketDays, autoFood: view.autoFood }
        : null,
    purse: isPlayer ? undefined : view.stock,
    goods: goodsMade(view, n.id),
    regions,
    armies: theirs.length,
    units: theirs.every((a) => a.units !== undefined) ? theirs.reduce((s, a) => s + (a.units ?? 0), 0) : null,
    sizes: sizesText(theirs.map((a) => a.units), theirs.map((a) => a.size)),
    relationToPlayer: isPlayer ? null : n.relation,
    promisedUntil: isPlayer || n.pactUntil === undefined ? undefined : dayOf(n.pactUntil),
    opinionOfMe: isPlayer ? undefined : n.opinionOfMe,
    spies: !canOrder ? undefined : isPlayer ? <SpiesHome view={view} order={order} /> : n.alive ? <SpiesAbroad key={n.id} view={view} nation={n.id} order={order} /> : undefined,
    books: view.books.some((b) => b.nation === n.id) || reports.some((r) => r.nation === n.id) ? <><BooksReport view={view} nation={n.id} /><OldReports reports={reports.filter((r) => r.nation === n.id)} /></> : undefined,
    actions: canOrder ? actionsFor(view, n.id) : [],
    diplomacy: rows,
    mission: isPlayer ? <MissionCard view={view} /> : undefined,
    place: pv.name,
    province: (
      <ProvinceSection
        province={pv}
        ownerName={n.name}
        isCapital={n.capital === pv.id}
        stock={isPlayer && canOrder ? view.stock : null}
        prices={view.market}
        region={progress(pv.region)}
        marketStep={view.marketStep}
        tick={view.tick}
        rules={view.rules}
        perks={isPlayer ? view.perks : undefined}
        factoryBonus={view.factoryBonus}
        mood={view.mood}
        drones={canOrder && base ? { ready: bases.reduce((n, p) => n + p.drones!, 0), hours: flightSteps(base, pv) / STEPS_PER_HOUR } : null}
        onDrone={() => base && void order({ type: 'launchDrone', nation: view.me, province: base.id, target: pv.id })}
        hero={isPlayer && canOrder ? <HeroSpot key={`hero${pv.id}`} view={view} target={{ province: pv.id }} order={order} /> : pv.hero ? <HeroHere hero={pv.hero} /> : undefined}
        rally={isPlayer && canOrder ? { places: view.provinces.filter((q) => q.owner === view.me && q.id !== pv.id).sort((a, b) => Number(b.id === n.capital) - Number(a.id === n.capital) || a.name.localeCompare(b.name, 'en')), to: pv.rally, onChange: (to, all) => void order({ type: 'rally', nation: view.me, province: pv.id, to, ...(all ? { all: true as const } : {}) }) } : undefined}
        airBases={canOrder ? airBasesFor(view, pv) : []}
        onFly={(from, planes) => void order({ type: 'fly', nation: view.me, province: from, target: pv.id, planes })}
        onAirPatrol={(on) => void order({ type: 'airPatrol', nation: view.me, province: pv.id, on })}
        plan={isPlayer && canOrder ? { items: view.plan, rows: planRows(view).filter((r) => r.province === pv.id), add: (what) => void order({ type: 'plan', nation: view.me, province: pv.id, ...what }), strike: (id) => void order({ type: 'planChange', nation: view.me, id, to: null }) } : undefined}
        onUnqueue={(list, index) => void order({ type: 'unqueue', nation: view.me, province: pv.id, list, index })}
        onBuild={(building, buyMissing) => void order({ type: 'build', nation: view.me, province: pv.id, building, ...(buyMissing ? { buyMissing } : {}) })}
        onRecruit={(unit, buyMissing) => void order({ type: 'recruit', nation: view.me, province: pv.id, unit, ...(buyMissing ? { buyMissing } : {}) })}
      />
    ),
  };
}

/** The order a diplomacy button in the panel stands for, or null (a trade without terms). */
export function diplomacyOrder(view: NationView, action: DiplomacyAction, target: number, trade?: Trade, days?: number): Order | null {
  const nation = view.me;
  if (action === 'declareWar') return { type: 'declareWar', nation, target };
  if (action === 'cancelTreaty') return { type: 'cancelTreaty', nation, target };
  if (action === 'trade') return trade ? { type: 'propose', nation, target, kind: 'trade', trade } : null;
  if (action === 'pact') return days ? { type: 'propose', nation, target, kind: 'pact', days } : null;
  return { type: 'propose', nation, target, kind: action };
}
