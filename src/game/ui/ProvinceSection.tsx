import { inTime, rate, rateUnit, rateWord } from '../realTime';
import { X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import {
  BUILDINGS, buildCost, dayPercent, canRecruit, levelOf, levelAhead, waitingIn, type PlanItem, opensOn, type MatchRules, queuePlaces, MAX_LEVEL, recruitCost, recruitSteps, STEPS_PER_HOUR, SEA_UNIT_TYPES, RECRUIT_TYPES, PLANE_TYPES, dailyYield, workSteps,
  normalPrices, purchasesFor, type Building, type Perks, type Prices, type ProvinceView, type Purchase, type Recruit, type Stock, type UnitType,
} from '../../sim';
import { buildingSprite, goodsSprite, Sprite, unitSprite, type SpriteName } from '../art/sprites';
import { missingFor, missingText, unlockText } from '../costText';
import { TERRAIN_NAME } from '../text';
import { buildingHelp, buildingName, STOCK_NAME, strengthText, UNIT_HELP, UNIT_NAME } from '../words';
import { Section } from './parts';
import { Bar, GoodsCost } from './panelArt';
import { useIsPhone } from '../mobile/useIsPhone';
import { DailyKeep, StrongAgainst, UnitCard, UnitLine } from './UnitCards';
import { PlanesHere, SendPlanes, type AirBase, type PlanePick } from './AirPanel';
import { useJump } from './jump';
import { MOOD_USUAL } from '../../sim/economy';
import { WORKS_PERCENT } from '../../sim/buildings';
import { extrasOf } from '../extras';
import type { PlanRow } from '../plan';
import { PlaceRow } from './PlaceRow';
import { hasBuilding, hasUnit } from '../../world/eras';
import { eraNow } from '../era';
import { InfoDot } from './InfoDot';
import type { InfoKey } from './infoTexts';
import { RegionRow, type RegionProgress } from './Regions';

export interface ProvinceSectionProps {
  province: ProvinceView;
  ownerName: string;
  isCapital: boolean;
  /** the player's stock when the province is the player's, otherwise null */
  stock: Stock | null;
  tick: number;
  /** the rules of the game: when each level of a building opens */
  rules?: MatchRules;
  /** the world market, for buying what is lacking along with the order */
  prices?: Prices;
  /** what the player's membership gives in this game */
  perks?: Perks;
  /** the region it lies in, as the owner stands there */
  region?: RegionProgress;
  marketStep?: number;
  onBuild(b: Building, buyMissing: boolean): void;
  onRecruit(u: Recruit, buyMissing: boolean): void;
  /** percent more goods the country's factories give */
  factoryBonus?: number;
  /** how the whole country feels (see countryMood) */
  mood?: number;
  /** drones that can be sent at this enemy province: how many are ready in reach, and the hours from the nearest */
  drones?: { ready: number; hours: number } | null;
  onDrone?(): void;
  /** own airfields whose planes can be sent here, the nearest first */
  airBases?: AirBase[];
  /** the country's production list, its lines here, and how one is added or struck */
  plan?: { items: PlanItem[] | undefined; rows: PlanRow[]; add(what: { building: Building } | { unit: Recruit }): void; strike(id: number): void };
  /** takes something that waits off its list */
  onUnqueue?(list: 'build' | 'recruit', index: number): void;
  /** the hero here, or the choice of one */
  hero?: ReactNode;
  /** where new troops go: the places to choose from, the one chosen, and how it is set (`all`: for every province) */
  rally?: { places: { id: number; name: string }[]; to: number | undefined; onChange(to: number | null, all: boolean): void };
  onFly?(from: number, planes: PlanePick): void;
  /** the fighters here go on patrol, or rest */
  onAirPatrol?(on: boolean): void;
}

const BUILD = 'Build';
const UPGRADE = 'Upgrade';
const RECRUIT = 'Recruit';
const QUEUE = 'Queue';
const queueFull = (n: number): string => `${n} are waiting already. Let one be finished first, or take one off the list.`;
const ALL_BUILT = 'Everything is built here. Upgrade what stands here instead.';
const NO_UPGRADES = 'Nothing to upgrade here. A finished building can be raised to level 4.';
const NOTHING_YET = 'Nothing you can order right now.';
const notYet = (n: number): string => `Not yet (${n})`;
const doneIn = (hours: number): string => `done in ${inTime(hours)}`;

/** "Buys 10 iron and 20 coal for 105 money" */
const purchaseText = (deals: Purchase[]): string => `Buys ${deals.map((d) => `${d.amount} ${STOCK_NAME[d.good]}`).join(' and ')} for ${deals.reduce((s, d) => s + d.money, 0)} money`;
const SEND_DRONE = 'Send a drone here';
const dronesReady = (n: number): string => `${n} ${n === 1 ? 'drone' : 'drones'} ready. Choose a province of a country you are at war with to send one.`;
const droneNote = (ready: number, hours: number): string => `${ready} ready in reach · arrives in ${inTime(hours)}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const hoursFor = (steps: number): number => steps / STEPS_PER_HOUR;

/** something the province can be told to make */
interface Choice {
  key: string;
  sprite: SpriteName;
  name: string;
  /** the level an upgrade leads to */
  level?: number;
  help: string;
  cost: Partial<Stock>;
  hours: number;
  /** what stands in the way: something to build first, or goods that are lacking */
  first?: string;
  lack: ReturnType<typeof missingFor>;
  /** what would be bought to make up for it, when the money is enough */
  buy: Purchase[] | null;
  order(): void;
  /** puts it on the production list, to be paid when it starts */
  save?(): void;
}

/** Three facts at a glance: what it makes, how content it is, what the land is like. */
function Fact({ picture, value, label }: { picture: ReactNode; value: ReactNode; label: string }) {
  return (
    <div className="flex min-w-0 flex-auto items-center gap-1.5 px-2 py-1">
      {picture}
      <div className="min-w-0 leading-tight">
        <div className="text-[17px] font-bold">{value}</div>
        <div className="truncate text-[13px] text-ink/65">{label}</div>
      </div>
    </div>
  );
}

/** four pips, one filled for each level */
function Level({ level }: { level: number }) {
  return (
    <span role="img" aria-label={`level ${level} of ${MAX_LEVEL}`} className="inline-flex shrink-0 gap-[3px]">
      {Array.from({ length: MAX_LEVEL }, (_, i) => <span key={i} className={`h-2 w-2 rounded-full border border-brass ${i < level ? 'bg-amber-500' : ''}`} />)}
    </span>
  );
}

/** What is being made now, and how far it has come. */
function UnderWay({ sprite, name, hours, share }: { sprite: SpriteName; name: string; hours: number; share: number }) {
  return (
    <div className="flex items-center gap-2.5 rounded-sm border border-amber-600/60 bg-lit px-2 py-1.5 font-body">
      <Sprite name={sprite} size={36} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex justify-between text-[15px] leading-tight">
          <span className="font-semibold">{cap(name)}</span>
          <span className="text-ink/75">{doneIn(hours)}</span>
        </div>
        <Bar value={share} />
      </div>
    </div>
  );
}

/** What waits its turn, in order; taken off, what is paid for is paid back. */
function Waiting({ list, onOff, off = 'Take off the list and get the price back' }: { list: { sprite: SpriteName; name: string; note?: string }[]; onOff?(index: number): void; off?: string }) {
  return (
    <ol aria-label="Waiting" className="divide-y divide-ink/10 rounded-sm border border-ink/20 bg-parchment-light/60 font-body">
      {list.map((w, i) => (
        <li key={i} className="flex items-center gap-2.5 pl-2">
          <Sprite name={w.sprite} size={30} />
          <span className="min-w-0 flex-1 text-[15px] leading-tight">{cap(w.name)} <span className="text-[13px] text-ink/65">{w.note ?? (i === 0 ? 'next' : i === 1 ? 'after that' : '')}</span></span>
          {onOff && (
            <button type="button" onClick={() => onOff(i)} aria-label={`Take off the list: ${w.name}`} title={off} className="flex h-11 w-11 shrink-0 items-center justify-center hover:bg-ink/10">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}

const orderClass = (c: Choice): string => `${c.lack.length ? 'seal-gold text-wood-dark' : 'seal-green text-amber-50'} min-h-8 shrink-0 rounded-sm px-1 text-[13px] font-semibold leading-tight`;
const orderLabel = (c: Choice, verb: string): string => `${c.lack.length ? `Buy and ${verb.toLowerCase()}` : verb}: ${c.name}`;

/** The phone's list: a short row each. A tap on it tells more, the button orders. */
function ShortRows({ list, verb, line, more }: { list: Choice[]; verb: string; /** what stands beside the name */ line?(c: Choice): ReactNode; more(c: Choice): ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="divide-y divide-ink/10 rounded-sm border border-ink/20 bg-parchment-light/60">
      {list.map((c) => (
        <li key={c.key} className="px-2 py-0.5">
          <div className="flex items-center gap-2">
            <button type="button" aria-expanded={open === c.key} onClick={() => setOpen(open === c.key ? null : c.key)} className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left">
              <Sprite name={c.sprite} size={30} />
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="flex flex-wrap items-center gap-x-2 text-[16px] font-semibold leading-tight">{c.name}{c.level && <Level level={c.level} />}{line?.(c)}</span>
                <span className="flex flex-wrap items-center gap-x-2 text-[14px] leading-tight">
                  <GoodsCost cost={c.cost} lacking={c.lack.map((m) => m.good)} size={16} />
                  <span className="text-ink/70">{inTime(c.hours)}</span>
                </span>
              </span>
            </button>
            <button type="button" data-guide={`order-${c.key}`} onClick={c.order} aria-label={orderLabel(c, verb)} className={`${orderClass(c)} w-[58px]`}>{c.lack.length ? `Buy & ${verb.toLowerCase()}` : verb}</button>
          </div>
          {open === c.key && <div className="copy space-y-1 pb-1 pl-11 text-[15px] leading-snug text-ink/80">{more(c)}</div>}
          {open === c.key && c.lack.length > 0 && c.buy && <div className="copy pb-1 pl-11 text-[14px] font-semibold text-brass">{purchaseText(c.buy)}</div>}
          {open === c.key && c.lack.length > 0 && <div className="pl-11"><SaveFor c={c} /></div>}
        </li>
      ))}
    </ul>
  );
}

/** instead of buying what is lacking: the production list, where the country saves for it */
function SaveFor({ c }: { c: Choice }) {
  if (!c.save) return null;
  return <button type="button" onClick={c.save} aria-label={`Save for it: ${c.name}`} title="Put it on the production list. It is paid for when it starts." className="min-h-9 text-left text-[14px] font-semibold text-ink underline underline-offset-2">Save for it on the list</button>;
}

/** what cannot be ordered yet, folded away with what it waits for */
function NotYet({ list, open }: { list: Choice[]; open: boolean }) {
  if (!list.length) return null;
  return (
    <details open={open} className="rounded-sm border border-ink/15">
      <summary className="flex min-h-9 cursor-pointer items-center px-3 text-[14px] font-semibold text-ink/75 hover:bg-ink/5">{notYet(list.length)}</summary>
      <ul className="divide-y divide-ink/10 border-t border-ink/10">
        {list.map((c) => (
          <li key={c.key} title={c.help} className="flex items-center gap-2.5 px-2 py-1.5">
            <span className="opacity-50 grayscale"><Sprite name={c.sprite} size={32} /></span>
            <span className="min-w-0 flex-1 text-[15px] leading-tight text-ink/80">
              {c.name}
              <span className="block text-[13px] text-bad">{c.first ?? cap(missingText(c.lack))}</span>
              {!c.first && <SaveFor c={c} />}
            </span>
            <span className="text-[13px] text-ink/75"><GoodsCost cost={c.cost} lacking={c.lack.map((m) => m.good)} size={14} /></span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** One list of choices: what can be ordered now with a button each, and the rest folded away with what they wait for. */
function Choices({ list, verb, busy, done }: { list: Choice[]; verb: string; busy?: string; done: string }) {
  const phone = useIsPhone();
  if (!list.length) return <p className="copy font-body text-[14px] italic text-ink/70">{done}</p>;
  if (busy) return <p className="copy font-body text-[14px] italic text-ink/70">{busy}</p>;
  const can = (c: Choice) => !c.first && (!c.lack.length || c.buy !== null);
  // what the stores are enough for comes before what has to be bought for
  const ready = list.filter(can).sort((a, b) => Number(a.lack.length > 0) - Number(b.lack.length > 0)), waiting = list.filter((c) => !can(c));
  return (
    <div className="space-y-2 font-body">
      {ready.length > 0 && phone ? <ShortRows list={ready} verb={verb} more={(c) => c.help} /> : ready.length > 0 ? (
        <ul className="divide-y divide-ink/10 rounded-sm border border-ink/20 bg-parchment-light/60">
          {ready.map((c) => (
            <li key={c.key} className="flex items-center gap-2.5 px-2 py-1.5">
              <Sprite name={c.sprite} size={36} />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2 text-[16px] font-semibold leading-tight">{c.name}{c.level && <Level level={c.level} />}</div>
                <div className="copy text-[13px] leading-snug text-ink/70">{c.help}</div>
                <div className="flex flex-wrap items-center gap-x-3 text-[14px]">
                  <GoodsCost cost={c.cost} lacking={c.lack.map((m) => m.good)} size={18} />
                  <span className="text-ink/60">{inTime(c.hours)}</span>
                </div>
                {c.lack.length > 0 && c.buy && <div className="copy text-[13px] font-semibold text-brass">{purchaseText(c.buy)}</div>}
                {c.lack.length > 0 && <SaveFor c={c} />}
              </div>
              <button type="button" data-guide={`order-${c.key}`} onClick={c.order} aria-label={orderLabel(c, verb)} className={`${orderClass(c)} w-[66px]`}>
                {c.lack.length ? `Buy & ${verb.toLowerCase()}` : verb}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="copy text-[14px] italic text-ink/70">{NOTHING_YET}</p>
      )}
      <NotYet list={waiting} open={ready.length === 0} />
    </div>
  );
}

/** The units that can be recruited: a card each, those that can be had now first. */
function Units({ list, verb, busy, free }: { /** what costs nothing to keep in this game */ free(u: Recruit): boolean; list: Choice[]; verb: string; busy?: string }) {
  const can = (c: Choice) => !c.first && (!c.lack.length || c.buy !== null);
  const rank = (c: Choice) => (can(c) ? (c.lack.length ? 1 : 0) : c.first ? 3 : 2);
  const phone = useIsPhone();
  if (phone) {
    const sorted = [...list].sort((a, b) => rank(a) - rank(b)), ready = sorted.filter(can);
    if (busy) return <p className="copy font-body text-[14px] italic text-ink/70">{busy}</p>;
    return (
      <div className="space-y-2 font-body">
        {ready.length > 0 ? (
          <ShortRows
            list={ready} verb={verb} line={(c) => <UnitLine unit={c.key as Recruit} />}
            more={(c) => <>{c.help}<StrongAgainst unit={c.key as Recruit} />{free(c.key as Recruit) ? <span className="block text-[14px]">Costs nothing to keep.</span> : c.key !== 'drone' && <DailyKeep unit={c.key as UnitType} />}</>}
          />
        ) : <p className="copy text-[14px] italic text-ink/70">{NOTHING_YET}</p>}
        <NotYet list={sorted.filter((c) => !can(c))} open={ready.length === 0} />
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {busy && <p className="copy font-body text-[14px] italic text-ink/70">{busy}</p>}
      <ul className="space-y-2">
        {[...list].sort((a, b) => rank(a) - rank(b)).map((c) => (
          <UnitCard
            key={c.key}
            unit={c.key as Recruit}
            free={free(c.key as Recruit)}
            locked={can(c) ? undefined : (c.first ?? cap(missingText(c.lack)))}
            action={can(c) && !busy && (
              <button type="button" onClick={c.order} aria-label={orderLabel(c, verb)} title={c.lack.length && c.buy ? purchaseText(c.buy) : undefined} className={`${orderClass(c)} w-[66px]`}>
                {c.lack.length ? `Buy & ${verb.toLowerCase()}` : verb}
              </button>
            )}
            foot={
              <span className="ml-auto flex flex-wrap items-center gap-x-2 text-[14px]">
                <GoodsCost cost={c.cost} lacking={c.lack.map((m) => m.good)} size={18} />
                <span className="text-ink/60">{inTime(c.hours)}</span>
                {can(c) && c.lack.length > 0 && c.buy && <span className="copy w-full text-[13px] font-semibold text-brass">{purchaseText(c.buy)}</span>}
                {!c.first && !busy && c.lack.length > 0 && <SaveFor c={c} />}
              </span>
            }
          />
        ))}
      </ul>
    </div>
  );
}

/** on a phone the name stands in the sheet's title already */
const Plain = ({ children }: { title: string; info?: InfoKey; children: ReactNode }) => <section className="space-y-2">{children}</section>;

/** A province: what it gives and has, what is under way, and for the player's own one list at a time of what it can build or recruit. */
export function ProvinceSection({ rules, province: p, ownerName, isCapital, stock, tick, perks, region, prices = normalPrices(), marketStep = 5, factoryBonus = 0, mood = MOOD_USUAL, drones = null, airBases = [], hero, rally, plan, onUnqueue, onFly, onAirPatrol, onBuild, onRecruit, onDrone }: ProvinceSectionProps) {
  const buyFor = (cost: Partial<Stock>) => (stock ? purchasesFor(cost, stock, prices, marketStep) : null);
  const [shown, setShown] = useState<'build' | 'upgrade' | 'recruit'>('build');
  const mine = stock !== null;
  const orders = useRef<HTMLDivElement>(null);
  useJump(orders, (to) => mine && to !== 'mission', (to) => setShown(to === 'recruit' ? 'recruit' : 'build'));
  const hours = (done: number) => (done - tick) / STEPS_PER_HOUR;
  // a harbour is for the coast, and ships (like the harbour) only where a fleet has water to sail: not inland, not on a closed coast
  const sails = p.terrain === 'coast' && (p.sails?.length ?? 0) > 0;
  const whole = region && region.owned === region.size ? region.percent : 0, today = dayPercent(region?.today && { kind: region.today, region: region.region }, p);
  const yieldNow = p.morale === null ? null : dailyYield({ ...p, morale: p.morale }, whole, mine ? factoryBonus : 0, today, mine ? mood : undefined);
  const extras = mine ? extrasOf(p, whole, factoryBonus, today, mood) : [];
  const good = cap(STOCK_NAME[p.resource]);

  // something is made here, or waits for it: what is ordered now goes to the end of the list, and is paid for when it starts
  const waits = { build: waitingIn(p, plan?.items, 'build'), recruit: waitingIn(p, plan?.items, 'recruit') };
  const later = { build: plan !== undefined && (p.construction !== null || waits.build > 0), recruit: plan !== undefined && (p.recruiting !== null || waits.recruit > 0) };
  const queued = (c: Choice, kind: 'build' | 'recruit', what: { building: Building } | { unit: Recruit }): Choice => {
    if (!plan) return c;
    const save = () => plan.add(what);
    return later[kind] ? { ...c, lack: [], order: save } : { ...c, save };
  };
  const work = (b: Building): Choice => {
    const level = levelAhead(p, plan?.items, b) + 1, opens = rules ? opensOn({ tick, rules }, level) : null, cost = buildCost(b, level), lack = missingFor(cost, stock!);
    return queued({
      key: b, sprite: buildingSprite(b, false, p.resource), name: cap(buildingName(b, p.resource)), level: level > 1 ? level : undefined, help: buildingHelp(b, level), cost, first: opens === null ? undefined : `Opens on day ${opens}`, hours: hoursFor(workSteps(p, b, level, perks?.faster)),
      lack, buy: buyFor(cost), order: () => onBuild(b, lack.length > 0),
    }, 'build', { building: b });
  };
  const places = queuePlaces({ perks });
  const buildFull = waits.build >= places ? queueFull(places) : undefined;
  const buildings = !mine ? [] : BUILDINGS.filter((b) => hasBuilding(eraNow(), b) && (b !== 'harbour' || sails) && levelAhead(p, plan?.items, b) === 0).map(work);
  const upgrades = !mine ? [] : BUILDINGS.filter((b) => hasBuilding(eraNow(), b) && levelAhead(p, plan?.items, b) > 0 && levelAhead(p, plan?.items, b) < MAX_LEVEL).map(work);
  const units = !mine ? [] : ([...RECRUIT_TYPES, 'drone', ...PLANE_TYPES] as Recruit[]).filter((u) => hasUnit(eraNow(), u)).filter((u) => sails || !(SEA_UNIT_TYPES as Recruit[]).includes(u)).map((u): Choice => queued({
    key: u, sprite: unitSprite(u), name: cap(UNIT_NAME[u]), help: `${UNIT_HELP[u]} ${strengthText(u)}.`, cost: recruitCost(u), hours: hoursFor(recruitSteps(p, u)),
    first: canRecruit(p, u) ? undefined : unlockText(u), lack: missingFor(recruitCost(u), stock), buy: buyFor(recruitCost(u)), order: () => onRecruit(u, missingFor(recruitCost(u), stock).length > 0),
  }, 'recruit', { unit: u }));

  const listed = (kind: 'build' | 'recruit') => {
    const rows = plan?.rows.filter((r) => (r.building !== undefined) === (kind === 'build')) ?? [];
    return rows.length > 0 && <Waiting off="Take off the production list" list={rows.map((r) => ({ sprite: r.building ? buildingSprite(r.building, false, p.resource) : unitSprite(r.unit!), name: r.name, note: r.note }))} onOff={(i) => plan!.strike(rows[i].id)} />;
  };
  const phone = useIsPhone(), Frame = phone ? Plain : Section;

  return (
    <Frame title={p.name} info="province">
      {phone ? (
        <div className="flex min-h-8 items-center gap-2 font-body text-[15px] leading-none">
          <Sprite name={goodsSprite(p.resource)} size={26} />
          <span className="shrink-0 font-bold">{yieldNow ? `+${rate(yieldNow[0])}${rateUnit()} ${STOCK_NAME[p.resource]}` : good}</span>
          <span className="min-w-0 flex-1 truncate leading-tight text-ink/70">{TERRAIN_NAME[p.terrain]}{isCapital ? ', capital' : ''}</span>
          {p.morale !== null && <span className={`shrink-0 font-semibold ${p.morale < 35 ? 'text-bad' : ''}`}>{p.morale}% <span className="font-normal text-ink/70">morale</span></span>}
        </div>
      ) : <div className="flex divide-x divide-ink/15 rounded-sm border border-ink/20 bg-parchment-light/60 font-body">
        <Fact picture={<Sprite name={goodsSprite(p.resource)} size={30} />} value={yieldNow ? `+${rate(yieldNow[0])} ${STOCK_NAME[p.resource]}` : good} label={yieldNow ? rateWord() : 'Makes'} />
        <Fact picture={<Sprite name={isCapital ? 'capital' : 'town'} size={30} />} value={TERRAIN_NAME[p.terrain]} label={isCapital ? 'Capital' : mine ? 'Your land' : ownerName} />
        {p.morale !== null && (
          <div className="min-w-[72px] flex-1 space-y-1 px-2.5 py-1 leading-tight">
            <div className="text-[17px] font-bold">{p.morale}%</div>
            <Bar value={p.morale / 100} tone={p.morale < 35 ? 'red' : 'ink'} />
            <div className="text-[13px] text-ink/65">Morale</div>
          </div>
        )}
      </div>}

      {p.place && <PlaceRow kind={p.place} />}
      {/* what can be done here comes before what there is to know */}
      {mine && p.construction && (
        <UnderWay sprite={buildingSprite(p.construction.building, true, p.resource)} name={`${buildingName(p.construction.building, p.resource)}${levelOf(p, p.construction.building) ? `, level ${levelOf(p, p.construction.building) + 1}` : ''}`} hours={hours(p.construction.done)} share={1 - (p.construction.done - tick) / workSteps(p, p.construction.building, undefined, perks?.faster)} />
      )}
      {mine && p.buildQueue && <Waiting list={p.buildQueue.map((q) => ({ sprite: buildingSprite(q.building, false, p.resource), name: `${buildingName(q.building, p.resource)}${q.level > 1 ? `, level ${q.level}` : ''}` }))} onOff={onUnqueue && ((i) => onUnqueue('build', i))} />}
      {mine && listed('build')}
      {mine && p.recruiting && (
        <UnderWay sprite={unitSprite(p.recruiting.unit)} name={UNIT_NAME[p.recruiting.unit]} hours={hours(p.recruiting.done)} share={1 - (p.recruiting.done - tick) / recruitSteps(p, p.recruiting.unit)} />
      )}

      {mine && p.recruitQueue && <Waiting list={p.recruitQueue.map((u) => ({ sprite: unitSprite(u), name: UNIT_NAME[u] }))} onOff={onUnqueue && ((i) => onUnqueue('recruit', i))} />}
      {mine && listed('recruit')}
      {mine && (
        <div ref={orders} className="space-y-2">
          <div className="flex items-center">
          <div role="tablist" aria-label="Orders" className="flex min-w-0 flex-1 overflow-hidden rounded-sm border border-ink/35 font-display text-[15px] font-semibold">
            {([['build', BUILD], ['upgrade', UPGRADE], ['recruit', RECRUIT]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" data-guide={`tab-${id}`} aria-selected={shown === id} onClick={() => setShown(id)} className={`flex h-9 min-w-0 flex-1 items-center justify-center text-[14px] leading-none ${shown === id ? 'chosen' : 'hover:bg-ink/10'}`}>
                {label}
              </button>
            ))}
          </div>
          <InfoDot about={shown} />
          </div>
          <div role="tabpanel" hidden={shown !== 'build'}>
            <Choices list={buildings} verb={later.build || p.construction ? QUEUE : BUILD} busy={buildFull} done={ALL_BUILT} />
          </div>
          <div role="tabpanel" hidden={shown !== 'upgrade'}>
            <Choices list={upgrades} verb={later.build || p.construction ? QUEUE : UPGRADE} busy={buildFull} done={NO_UPGRADES} />
          </div>
          <div role="tabpanel" hidden={shown !== 'recruit'}>
            {rally && rally.places.length > 0 && (
              <div className="mb-2 rounded-sm border border-ink/20 bg-parchment-light/60 px-2.5 py-1.5 font-body">
                <label className="flex flex-wrap items-center gap-x-2 text-[15px]">
                  <span className="font-semibold">New troops go to<InfoDot about="rally" /></span>
                  <select value={rally.to ?? ''} onChange={(k) => rally.onChange(k.target.value === '' ? null : Number(k.target.value), false)} className="h-9 min-w-0 flex-1 rounded-sm border border-ink/30 bg-parchment-light px-2 text-[16px]">
                    <option value="">They stay here</option>
                    {rally.places.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </label>
                {rally.to !== undefined && <button type="button" onClick={() => rally.onChange(rally.to!, true)} className="h-9 text-[15px] font-semibold underline underline-offset-2">Send all new troops in the country there</button>}
                {rally.to === undefined && <button type="button" onClick={() => rally.onChange(p.id, true)} className="h-9 text-[15px] font-semibold underline underline-offset-2">Gather all new troops here</button>}
              </div>
            )}
            <Units free={(u) => rules?.levy === true && u === 'infantry'} list={units} verb={later.recruit || p.recruiting ? QUEUE : RECRUIT} busy={waits.recruit >= places ? queueFull(places) : undefined} />
          </div>
        </div>
      )}
      {mine && (
        <div className="rounded-sm border border-ink/20 bg-parchment-light/60 px-2.5 py-1.5 font-body">
          <p className="text-[15px] font-semibold leading-tight">{extras.length ? 'What it gives extra' : 'Nothing extra yet'}<InfoDot about="extra" /></p>
          {extras.length ? (
            <ul className="text-[15px] leading-snug">
              {extras.map((x) => <li key={x.from + x.of} className="flex justify-between gap-2"><span>{x.from}</span><span className={`shrink-0 font-semibold ${x.percent > 0 ? 'text-good' : 'text-bad'}`}>{x.percent > 0 ? '+' : '−'}{Math.abs(x.percent)}% {x.of}</span></li>)}
            </ul>
          ) : <p className="copy text-[14px] text-ink/75">Build a {buildingName('works', p.resource)} here for {WORKS_PERCENT[0]}% more {STOCK_NAME[p.resource]}.</p>}
        </div>
      )}

      {region && <RegionRow r={region} mine={mine} info />}

      {p.visible && p.buildings.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 font-body text-[14px]">
          {p.buildings.map((b) => (
            <li key={b} title={buildingHelp(b, levelOf(p, b))} className="flex items-center gap-1.5">
              <Sprite name={buildingSprite(b, false, p.resource)} size={30} /> {cap(buildingName(b, p.resource))} <Level level={levelOf(p, b)} />
            </li>
          ))}
        </ul>
      )}

      {mine && (p.drones ?? 0) > 0 && (
        <p className="copy flex items-center gap-2 rounded-sm border border-ink/20 bg-parchment-light/60 px-2 py-1.5 font-body text-[15px]">
          <Sprite name="drone" size={36} /> <span>{dronesReady(p.drones!)}<InfoDot about="drones" /></span>
        </p>
      )}
      {hero}
      {p.planes && <PlanesHere planes={p.planes} patrol={p.airPatrol} onPatrol={mine ? onAirPatrol : undefined} />}
      {onFly && <SendPlanes key={p.id} bases={airBases} target={p} own={mine} onSend={onFly} />}
      {drones && (
        <button type="button" onClick={onDrone} className="seal flex min-h-10 w-full items-center gap-3 rounded-sm px-3 py-1.5 text-left font-display text-[15px] font-semibold tracking-wide text-amber-50">
          <Sprite name="drone" size={36} />
          <span className="flex-1">{SEND_DRONE}<span className="block font-body text-[13px] font-normal opacity-90">{droneNote(drones.ready, drones.hours)}</span></span>
        </button>
      )}

    </Frame>
  );
}
