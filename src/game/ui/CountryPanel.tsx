import { Coins, Handshake, MapPin, Shield, Swords, Users, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  BUDGET_AREAS, GOVERNMENTS, REFORM_INFLUENCE, REFORM_STABILITY_COST, SPENDING_MAX, SPENDING_MIN, STOCK_KEYS, TAX_MAX,
  checkReform, project, setBudgetShare,
  type BudgetArea, type Government, type Policy, type Prices, type Resource, type StateContext, type Statecraft, type Stock, type Trade,
} from '../../sim';
import { attitude, type ActionChoice, type DiplomacyAction } from '../diplomacy';
import { theNation } from '../../sim/names';
import { Sprite, type SpriteName } from '../art/sprites';
import { RELATION_NAME, STOCK_NAME, unitsText } from '../words';
import type { GoodMade, GoodStatus } from '../goods';
import { GoodsMade, StoresTable } from './Goods';
import { Market, rescue, type OnMarket } from './Market';
import { RegionRow, type RegionProgress } from './Regions';
import { TAB_SPRITE } from './panelArt';
import { Delta, Meter, Section, Slider, Stat } from './parts';

/** a nation colour as a soft translucent band; anything but #rrggbb is used as it is */
const bandColour = (c: string): string => (/^#[0-9a-f]{6}$/i.test(c) ? `${c}3d` : c);

export type Relation = 'war' | 'peace' | 'passage' | 'alliance';

export interface DiplomacyRow {
  nation: number;
  name: string;
  color: string;
  relation: Relation;
  /** what that nation thinks of the player, −100..100 */
  opinion?: number;
  /** shares a land border */
  neighbour: boolean;
}

/** What only a nation's own ruler knows about it. */
export interface OwnBooks {
  statecraft: Statecraft;
  context: StateContext;
  stock: Stock;
  /** per day after tax and production effects; money is what reaches the treasury */
  income: Stock;
  /** food the armies eat per day */
  upkeep: number;
  /** how the stores stand, good by good */
  stores: GoodStatus[];
  prices: Prices;
  marketStep: number;
  marketDays: Record<Resource, number[]> | null;
  /** food is bought by itself when it runs low */
  autoFood: boolean;
}

export interface CountryInfo {
  id: number;
  name: string;
  color: string;
  isPlayer: boolean;
  alive: boolean;
  provinces: number;
  /** public: how the nation is run and its mood */
  government: Government;
  stability: number;
  discontent: number;
  /** the player's own books; null for other nations */
  own: OwnBooks | null;
  /** what its land makes */
  goods: GoodMade[];
  /** the regions it has land in, the nearest to whole first */
  regions: RegionProgress[];
  /** armies the player can see */
  armies: number;
  /** exact units of the visible armies; null when some are far off and only their size is known */
  units: number | null;
  /** "2 small, 1 large": the visible armies by size, used when `units` is null */
  sizes: string;
  /** today's day number, for reform waiting time */
  day: number;
  /** the player's relation with this nation; null for the player's own */
  relationToPlayer: Relation | null;
  opinionOfMe?: number;
  /** what the player may propose or do */
  actions: ActionChoice[];
  diplomacy: DiplomacyRow[];
  /** the selected province, drawn by the caller */
  province?: ReactNode;
}

export interface CountryPanelProps {
  info: CountryInfo | null;
  onClose(): void;
  onPolicy(p: Policy): void;
  onReform(g: Government): void;
  onDiplomacy(action: DiplomacyAction, nation: number, trade?: Trade): void;
  /** buy (above 0) or sell on the world market */
  onMarket?: OnMarket;
  onAutoFood?(on: boolean): void;
  /** a counter: when it changes the economy tab is brought up */
  showEconomy?: number;
}

export type Tab = 'overview' | 'economy' | 'politics' | 'diplomacy';
const TABS: { id: Tab; label: string; sprite: SpriteName }[] = [
  { id: 'overview', label: 'Overview', sprite: TAB_SPRITE.overview },
  { id: 'economy', label: 'Economy', sprite: TAB_SPRITE.economy },
  { id: 'politics', label: 'Politics', sprite: TAB_SPRITE.politics },
  { id: 'diplomacy', label: 'Diplomacy', sprite: TAB_SPRITE.diplomacy },
];

/** the nearest to whole are what the player can do something about */
const REGIONS_SHOWN = 4;
const TAB_LABEL = 'Tabs';
const PROVINCES = 'Provinces';
const SPENDING_HELP = 'How much of the tax the state spends on the budget items below. A higher level gives stronger effects but less for the treasury.';
const REFORM_WARNING = `A reform shakes the realm: stability drops by ${REFORM_STABILITY_COST}.`;
const secretBooks = (name: string): string => `The accounts of ${theNation(name)} are secret. You can only see the economy of your own nation.`;
const baseNote = (base: number, efficiency: number): string => `Per day. The provinces bring in ${base} money as a base; tax efficiency ${efficiency}%.`;
const upkeepNote = (food: number): string => `Per day. The armies eat ${food} food a day.`;
const CLOSE = 'Close';
const ELIMINATED = 'Eliminated';
const YOUR_NATION = ' · your nation';
const countryFile = (name: string): string => `Country file: ${name}`;
const withYou = (relation: string): string => ` · ${relation.toLowerCase()} with you`;

const AREA_NAME: Record<BudgetArea, string> = {
  military: 'Military',
  administration: 'Administration',
  infrastructure: 'Infrastructure',
  welfare: 'Welfare',
};
const AREA_HELP: Record<BudgetArea, string> = {
  military: 'Stronger armies in battle.',
  administration: 'Better tax collection and higher stability.',
  infrastructure: 'The provinces produce more.',
  welfare: 'Less discontent.',
};
const RELATION_STYLE: Record<Relation, string> = {
  war: 'bg-[#7a231d] text-amber-50',
  peace: 'bg-ink/10 text-ink',
  passage: 'bg-[#536a7e]/25 text-ink',
  alliance: 'bg-[#55602f] text-amber-50',
};
const ACTION_ICON: Record<DiplomacyAction, ReactNode> = {
  peace: <Handshake className="h-4 w-4" aria-hidden />,
  passage: <MapPin className="h-4 w-4" aria-hidden />,
  alliance: <Shield className="h-4 w-4" aria-hidden />,
  trade: <Coins className="h-4 w-4" aria-hidden />,
  declareWar: <Swords className="h-4 w-4" aria-hidden />,
  cancelTreaty: <X className="h-4 w-4" aria-hidden />,
};

/** The panel's content without a frame: the four tabs and what each shows. */
export function CountryPanelBody({ info, onPolicy, onReform, onDiplomacy, onMarket, onAutoFood, tab: controlled, onTab }: Omit<CountryPanelProps, 'onClose'> & {
  /** Pass both to keep the chosen tab outside the body (the desktop frame does); otherwise the body keeps it. */
  tab?: Tab;
  onTab?(tab: Tab): void;
}) {
  const [own, setOwn] = useState<Tab>('overview');
  const tab = controlled ?? own;
  const setTab = onTab ?? setOwn;
  if (!info) return null;
  return (
    <>
      {/* the nation's colour is a soft band behind the little pictures */}
      <nav className="flex border-b border-ink/25 px-2" role="tablist" aria-label={TAB_LABEL} style={{ background: `linear-gradient(${bandColour(info.color)}, transparent)` }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px flex min-h-11 min-w-0 flex-1 flex-col items-center justify-end gap-0 border-b-2 pt-0.5 font-display text-[13px] font-semibold transition-colors ${tab === t.id ? 'border-[#7a231d] text-ink' : 'border-transparent text-ink/55 hover:text-ink'}`}
          >
            <span className={tab === t.id ? '' : 'opacity-70'}>
              <Sprite name={t.sprite} size={26} />
            </span>
            {t.label}
          </button>
        ))}
      </nav>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {tab === 'overview' && <Overview info={info} onMarket={onMarket} />}
        {tab === 'economy' && <Economy info={info} onPolicy={onPolicy} onMarket={onMarket} onAutoFood={onAutoFood} />}
        {tab === 'politics' && <Politics info={info} onReform={onReform} />}
        {tab === 'diplomacy' && <Diplomacy info={info} onDiplomacy={onDiplomacy} />}
      </div>
    </>
  );
}

/** The line under the country's name: its government, and what it is to the player. */
export function countrySubtitle(info: CountryInfo): string {
  const gov = info.alive ? GOVERNMENTS[info.government].name : ELIMINATED;
  return gov + (info.isPlayer ? YOUR_NATION : info.relationToPlayer ? withYou(RELATION_NAME[info.relationToPlayer]) : '');
}

/** The country's flag: a shield in its colour. */
export function CountryFlag({ color, className = '' }: { color: string; className?: string }) {
  return <span className={`shrink-0 rounded-b-full border-2 border-ink/60 shadow-inner ${className}`} style={{ background: color }} aria-hidden />;
}

export function CountryPanel({ info, onClose, onPolicy, onReform, onDiplomacy, onMarket, onAutoFood, showEconomy }: CountryPanelProps) {
  const [tab, setTab] = useState<Tab>('overview');
  useEffect(() => {
    if (showEconomy) setTab('economy');
  }, [showEconomy]);
  const open = info !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside
      aria-hidden={!open}
      aria-label={info ? countryFile(info.name) : undefined}
      className={`absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] transform flex-col p-2 transition-transform duration-300 ease-out sm:p-3 ${open ? 'translate-x-0' : 'pointer-events-none translate-x-full'}`}
    >
      {info && (
        <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
          <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
            <header className="flex items-start gap-3 border-b border-ink/20 px-4 pb-3 pt-4">
              <CountryFlag color={info.color} className="mt-1 h-9 w-7" />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[26px] font-bold leading-[1.05] tracking-wide">{info.name}</h2>
                <p className="font-body text-[15px] italic text-ink/75">{countrySubtitle(info)}</p>
              </div>
              <button type="button" onClick={onClose} aria-label={CLOSE} className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </header>

            <CountryPanelBody info={info} onPolicy={onPolicy} onReform={onReform} onDiplomacy={onDiplomacy} onMarket={onMarket} onAutoFood={onAutoFood} tab={tab} onTab={setTab} />
          </div>
        </div>
      )}
    </aside>
  );
}

function Overview({ info, onMarket }: { info: CountryInfo; onMarket?: OnMarket }) {
  const p = info.own ? project(info.own.statecraft, info.own.context) : null;
  return (
    <>
      {!info.own && (
        <Section title="What the country makes">
          <GoodsMade goods={info.goods} />
        </Section>
      )}
      {info.province}
      {info.own && (
        <Section title="Your stores">
          <StoresTable goods={info.own.stores} extra={(g) => <Rescue good={g} own={info.own!} onMarket={onMarket} />} />
        </Section>
      )}
      {info.regions.length > (info.own ? 0 : 1) && (
        <Section title="Regions">
          <div className="space-y-1.5">
            {info.regions.slice(0, REGIONS_SHOWN).map((r) => <RegionRow key={r.region} r={r} mine={info.own !== null} />)}
          </div>
        </Section>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Stat icon={<Sprite name="town" size={28} />} label={PROVINCES}>{info.provinces}</Stat>
        <Stat icon={<Sprite name={info.units === null ? 'unknown' : 'soldier'} size={28} />} label={info.isPlayer ? 'Armies' : 'Visible armies'}>
          {info.units === null ? `${info.armies} (sizes: ${info.sizes})` : `${info.armies} (${unitsText(info.units)})`}
        </Stat>
        {info.own && p && (
          <>
            <Stat icon={<Coins className="h-5 w-5" />} label="Treasury">{info.own.stock.money.toLocaleString('en-GB')}</Stat>
            <Stat icon={<Coins className="h-5 w-5" />} label="Net per day"><Delta value={p.net} /></Stat>
          </>
        )}
      </div>
      <Section title="State of the realm">
        <Meter label="Stability" value={info.stability} target={p?.stabilityTarget} tone="good" />
        <Meter label="Discontent" value={info.discontent} target={p?.discontentTarget} tone="bad" hint={info.discontent > 75 ? 'Above 75: risk of uprisings in the provinces.' : undefined} />
      </Section>
    </>
  );
}

/** a good the player is short of: some more at one press */
function Rescue({ good, own, onMarket }: { good: GoodStatus; own: OwnBooks; onMarket?: OnMarket }) {
  if (!onMarket || good.tone === 'good') return null;
  const deal = rescue(good.good, own.stock, own.prices, own.marketStep);
  if (!deal) return null;
  return (
    <button type="button" onClick={() => onMarket(good.good, deal.amount)} className="seal-green flex min-h-11 shrink-0 flex-col items-center justify-center rounded-sm px-2.5 text-[13px] font-semibold leading-tight text-amber-50">
      Buy {deal.amount}
      <span className="font-normal">−{deal.money} money</span>
    </button>
  );
}

function Economy({ info, onPolicy, onMarket, onAutoFood }: { info: CountryInfo; onPolicy(p: Policy): void; onMarket?: OnMarket; onAutoFood?(on: boolean): void }) {
  if (!info.own) return <p className="rounded-sm bg-ink/10 px-3 py-2 font-body text-[15px]">{secretBooks(info.name)}</p>;
  const { statecraft: sc, context, stock, income, upkeep } = info.own;
  const now = project(sc, context);
  const send = (change: Partial<Policy>) => onPolicy({ tax: sc.tax, spending: sc.spending, budget: sc.budget, ...change });
  return (
    <>
      <div className="grid grid-cols-3 gap-2 text-center font-body">
        {[
          ['Tax income', now.income],
          ['State spending', -now.expenses],
          ['To the treasury', now.net],
        ].map(([label, v]) => (
          <div key={label as string} className="rounded-sm border border-ink/15 bg-parchment-light/60 px-2 py-2">
            <div className="text-[13px] text-ink/65">{label}</div>
            <div className="text-[18px]"><Delta value={v as number} /></div>
          </div>
        ))}
      </div>
      <p className="copy font-body text-[13px] italic text-ink/70">{baseNote(context.baseMoney, now.efficiency)}</p>

      <Section title="Stores">
        <StoresTable goods={info.own.stores} />
        <p className="copy font-body text-[13px] italic text-ink/70">{upkeepNote(upkeep)}</p>
      </Section>

      {onMarket && (
        <Section title="World market">
          <Market goods={info.own.stores} stock={stock} prices={info.own.prices} step={info.own.marketStep} days={info.own.marketDays} autoFood={info.own.autoFood} onMarket={onMarket} onAutoFood={onAutoFood} />
        </Section>
      )}

      <Section title="Taxes">
        <Slider id="tax" label="Tax rate" value={sc.tax} min={0} max={TAX_MAX} onChange={(tax) => send({ tax })} effect={<Effect now={now} />} />
        <Slider
          id="spending"
          label="Spending level"
          value={sc.spending}
          min={SPENDING_MIN}
          max={SPENDING_MAX}
          onChange={(spending) => send({ spending })}
          effect={SPENDING_HELP}
        />
      </Section>

      <Section title="Budget">
        {BUDGET_AREAS.map((a) => (
          <Slider
            key={a}
            id={`budget-${a}`}
            label={AREA_NAME[a]}
            value={sc.budget[a]}
            min={0}
            max={100}
            onChange={(v) => send({ budget: setBudgetShare(sc.budget, a, v) })}
            effect={AREA_HELP[a]}
          />
        ))}
        <div className="copy grid grid-cols-2 gap-2 font-body text-[14px]">
          <div>Production: <span className="font-semibold">{now.production} %</span></div>
          <div>Fighting strength: <span className="font-semibold">{now.combat} %</span></div>
          <div>Discontent heading for: <span className="font-semibold">{now.discontentTarget}</span></div>
          <div>Stability heading for: <span className="font-semibold">{now.stabilityTarget}</span></div>
        </div>
      </Section>
    </>
  );
}

/** what the current settings lead to */
function Effect({ now }: { now: ReturnType<typeof project> }) {
  return (
    <span>
      Brings in <Delta value={now.income} suffix=" money/day" /> in tax · discontent heading for <span className="font-semibold">{now.discontentTarget}</span>
    </span>
  );
}

function Politics({ info, onReform }: { info: CountryInfo; onReform(g: Government): void }) {
  const sc = info.own?.statecraft ?? null;
  const p = info.own ? project(info.own.statecraft, info.own.context) : null;
  const [choice, setChoice] = useState<Government>(info.government);
  useEffect(() => setChoice(info.government), [info.government]);
  const refusal = sc ? checkReform(sc, choice, info.day) : null;
  return (
    <>
      <Section title="The people and the state">
        <Meter label="Stability" value={info.stability} target={p?.stabilityTarget} tone="good" hint="Raised by administration and the right form of government; lowered by discontent, war and famine." />
        <Meter label="Discontent" value={info.discontent} target={p?.discontentTarget} tone="bad" hint="Raised by high taxes, war and famine; lowered by welfare." />
        {sc && p && (
          <div className="flex items-center gap-2 font-body text-[15px]">
            <Users className="h-4 w-4" aria-hidden /> Influence: <span className="font-semibold">{sc.influence}</span> <Delta value={p.influence} suffix="/day" />
          </div>
        )}
      </Section>
      <Section title="Form of government">
        <div className="space-y-2" role="radiogroup" aria-label="Form of government">
          {(Object.keys(GOVERNMENTS) as Government[]).map((g) => (
            <label
              key={g}
              className={`flex gap-3 rounded-sm border px-3 py-2 font-body ${choice === g ? 'border-[#7a231d] bg-parchment-light' : 'border-ink/15 hover:bg-parchment-light/60'} ${sc ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <input type="radio" name="government" className="mt-1 accent-[#7a231d]" checked={choice === g} disabled={!sc} onChange={() => setChoice(g)} />
              <span>
                <span className="block text-[15px] font-semibold">
                  {GOVERNMENTS[g].name}
                  {g === info.government && <span className="ml-2 text-[13px] font-normal italic text-ink/65">current</span>}
                </span>
                <span className="copy block text-[13px] leading-snug text-ink/75">{GOVERNMENTS[g].help}</span>
              </span>
            </label>
          ))}
        </div>
        {sc && choice !== info.government && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={refusal !== null}
              onClick={() => onReform(choice)}
              className="h-11 w-full rounded-sm seal font-display text-[14px] font-semibold tracking-wide text-amber-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Carry out reform ({REFORM_INFLUENCE} influence)
            </button>
            <p className="copy font-body text-[13px] italic text-ink/70">{refusal ?? REFORM_WARNING}</p>
          </div>
        )}
      </Section>
    </>
  );
}

function Diplomacy({ info, onDiplomacy }: { info: CountryInfo; onDiplomacy: CountryPanelProps['onDiplomacy'] }) {
  const [trading, setTrading] = useState(false);
  if (!info.isPlayer && info.relationToPlayer) {
    const r = info.relationToPlayer;
    return (
      <>
        <Section title={`You and ${theNation(info.name)}`}>
          <p className="font-body text-[15px]">
            Relation: <span className={`rounded-sm px-2 py-0.5 text-[14px] font-semibold ${RELATION_STYLE[r]}`}>{RELATION_NAME[r]}</span>
            {info.opinionOfMe !== undefined && (
              <span className="ml-3 text-ink/75">
                They are <span className="font-semibold">{attitude(info.opinionOfMe)}</span> ({info.opinionOfMe > 0 ? '+' : ''}
                {info.opinionOfMe})
              </span>
            )}
          </p>
          {!info.actions.length && <p className="copy font-body text-[14px] italic text-ink/70">Nothing to do just now.</p>}
          <div className="grid gap-2">
            {info.actions.map((a) => (
              <div key={a.action}>
                <button
                  type="button"
                  disabled={a.disabled !== null}
                  title={a.help}
                  onClick={() => (a.action === 'trade' ? setTrading((t) => !t) : onDiplomacy(a.action, info.id))}
                  className={`flex h-11 w-full items-center justify-center gap-2 rounded-sm font-display text-[14px] font-semibold tracking-wide disabled:cursor-not-allowed disabled:opacity-50 ${a.action === 'declareWar' || a.action === 'cancelTreaty' ? 'seal text-amber-50' : 'border border-ink/40 hover:bg-ink/10'}`}
                >
                  {ACTION_ICON[a.action]}
                  {a.label}
                </button>
                <p className="copy mt-0.5 font-body text-[13px] italic text-ink/65">{a.disabled ?? a.help}</p>
                {a.action === 'trade' && trading && a.disabled === null && info.own && (
                  <TradeForm
                    stock={info.own.stock}
                    onSend={(t) => {
                      onDiplomacy('trade', info.id, t);
                      setTrading(false);
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        </Section>
        <RelationList rows={info.diplomacy} title={`Neighbours of ${theNation(info.name)}`} />
      </>
    );
  }
  return <RelationList rows={info.diplomacy} title={info.isPlayer ? 'Your neighbours and ties' : 'Neighbours'} />;
}

function TradeForm({ stock, onSend }: { stock: Stock; onSend(t: Trade): void }) {
  const [give, setGive] = useState<keyof Stock>('money');
  const [get, setGet] = useState<keyof Stock>('food');
  const [giveAmount, setGiveAmount] = useState(20);
  const [getAmount, setGetAmount] = useState(20);
  const field = 'h-11 rounded-sm border border-ink/30 bg-parchment-light px-2 font-body text-[16px]';
  const ok = give !== get && giveAmount > 0 && getAmount > 0 && giveAmount <= stock[give];
  return (
    <form
      className="mt-2 space-y-2 rounded-sm border border-ink/20 bg-parchment-light/60 p-3 font-body text-[15px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSend({ give, giveAmount, get, getAmount });
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span>Give</span>
        <input aria-label="Amount to give" className={`${field} w-20`} type="number" min={1} value={giveAmount} onChange={(e) => setGiveAmount(Math.floor(Number(e.target.value)))} />
        <select aria-label="Goods to give" className={field} value={give} onChange={(e) => setGive(e.target.value as keyof Stock)}>
          {STOCK_KEYS.map((k) => <option key={k} value={k}>{STOCK_NAME[k]}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span>for</span>
        <input aria-label="Amount to get" className={`${field} w-20`} type="number" min={1} value={getAmount} onChange={(e) => setGetAmount(Math.floor(Number(e.target.value)))} />
        <select aria-label="Goods to get" className={field} value={get} onChange={(e) => setGet(e.target.value as keyof Stock)}>
          {STOCK_KEYS.map((k) => <option key={k} value={k}>{STOCK_NAME[k]}</option>)}
        </select>
      </div>
      {giveAmount > stock[give] && <p className="copy text-[13px] italic text-[#7a231d]">You only have {stock[give]} {STOCK_NAME[give]}.</p>}
      <button type="submit" disabled={!ok} className="h-11 w-full rounded-sm border border-ink/40 font-display text-[14px] font-semibold hover:bg-ink/10 disabled:opacity-50">
        Send the proposal
      </button>
    </form>
  );
}

function RelationList({ rows, title }: { rows: DiplomacyRow[]; title: string }) {
  return (
    <Section title={title}>
      {!rows.length && <p className="copy font-body text-[14px] italic text-ink/70">No neighbours.</p>}
      <ul className="divide-y divide-ink/10">
        {rows.map((r) => (
          <li key={r.nation} className="flex items-center gap-3 py-2 font-body">
            <span className="h-4 w-3 rounded-b-full border border-ink/50" style={{ background: r.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-[15px]">
              {r.name}
              {!r.neighbour && <span className="ml-1 text-[13px] italic text-ink/60">(across the sea)</span>}
            </span>
            {r.opinion !== undefined && (
              <span className="text-[13px] text-ink/70" title="What they think of you">
                {r.opinion > 0 ? '+' : ''}
                {r.opinion}
              </span>
            )}
            <span className={`rounded-sm px-2 py-0.5 text-[13px] font-semibold ${RELATION_STYLE[r.relation]}`}>{RELATION_NAME[r.relation]}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
