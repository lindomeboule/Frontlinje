import { inTime, rate, rateUnit } from '../realTime';
import { Coins, Handshake, MapPin, Shield, Swords, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  SHORTAGE_MORALE_LOSS, STOCK_KEYS, UPRISING_BELOW_MORALE, USED_BY, RESOURCES,
  project,
  type Prices, type Resource, type StateContext, type Stock, type Trade,
} from '../../sim';
import { PACT_DAYS } from '../../sim/balance';
import { attitude, type ActionChoice, type DiplomacyAction } from '../diplomacy';
import { theNation } from '../../sim/names';
import type { FlagDesign } from '../../sim/looks';
import { Flag } from '../art/flags';
import { Sprite, type SpriteName } from '../art/sprites';
import { RELATION_NAME, STOCK_NAME, unitsText } from '../words';
import type { GoodMade, GoodStatus } from '../goods';
import { GoodsMade, StoresTable } from './Goods';
import { isFresh, JumpContext, type Jump } from './jump';
import { Market, rescue, type OnMarket } from './Market';
import { RegionRow, type RegionProgress } from './Regions';
import { TAB_SPRITE } from './panelArt';
import { Delta, Meter, Section, Stat } from './parts';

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
  context: StateContext;
  /** the average of its provinces */
  morale: number;
  stock: Stock;
  /** per day after production effects; money is what reaches the treasury */
  income: Stock;
  /** money the armies are paid per day */
  pay: number;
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
  /** its place on the flag sheet: its own, or that of its time on a map of another year */
  flag: number;
  /** or a flag of its player's own */
  banner?: FlagDesign;
  color: string;
  isPlayer: boolean;
  alive: boolean;
  /** its team, and whether it leads the game; empty when there is nothing to say */
  standing?: string;
  provinces: number;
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
  /** the player's relation with this nation; null for the player's own */
  relationToPlayer: Relation | null;
  opinionOfMe?: number;
  /** the day until which the two have promised each other peace */
  promisedUntil?: number;
  /** what the player may propose or do */
  actions: ActionChoice[];
  diplomacy: DiplomacyRow[];
  /** the player's spies here (or, at home, the guards), and what a spy has read in the books; drawn by the caller */
  spies?: ReactNode;
  books?: ReactNode;
  /** a way to write to the player who leads it, drawn by the caller */
  letter?: ReactNode;
  /** signs on the map for allies, drawn by the caller */
  signs?: ReactNode;
  /** the player's own secret mission, drawn by the caller */
  mission?: ReactNode;
  /** the name of the selected province */
  place?: string;
  /** the selected province, drawn by the caller */
  province?: ReactNode;
  /** what the player has to give in a trade with this country; missing for the player's own */
  purse?: Stock;
  /** the whole country rather than a place in it: the way to the capital stands last, and the state of the realm first */
  home?: ReactNode;
}

export interface CountryPanelProps {
  info: CountryInfo | null;
  onClose(): void;
  onDiplomacy(action: DiplomacyAction, nation: number, trade?: Trade, days?: number): void;
  /** buy (above 0) or sell on the world market */
  onMarket?: OnMarket;
  onAutoFood?(on: boolean): void;
  /** a counter: when it changes the economy tab is brought up */
  showEconomy?: number;
  /** a part of the overview to bring into view at once */
  jump?: Jump | null;
}

/** a tab the caller adds after the three */
export interface ExtraTab { id: string; label: string; body: ReactNode }

export type Tab = 'overview' | 'economy' | 'diplomacy';
const TABS: { id: Tab; label: string; sprite: SpriteName }[] = [
  { id: 'overview', label: 'Overview', sprite: TAB_SPRITE.overview },
  { id: 'economy', label: 'Economy', sprite: TAB_SPRITE.economy },
  { id: 'diplomacy', label: 'Diplomacy', sprite: TAB_SPRITE.diplomacy },
];

/** what the wars leave of morale, in plain words */
function moraleNote(p: ReturnType<typeof project>): string {
  return `Morale can rise to ${p.moraleLimit}% at most${p.warMorale ? ` (−${p.warMorale} war)` : ''}.${p.moraleLimit < UPRISING_BELOW_MORALE + 10 ? ` Below ${UPRISING_BELOW_MORALE}% there are uprisings.` : ''}`;
}

/** the nearest to whole are what the player can do something about */
const REGIONS_SHOWN = 3;
const TAB_LABEL = 'Tabs';
const PROVINCES = 'Provinces';
const secretBooks = (name: string): string => `The accounts of ${theNation(name)} are secret. Send a spy to read them: see Diplomacy.`;
const CLOSE = 'Close';
const ELIMINATED = 'Eliminated';
const YOUR_NATION = 'Your nation';
const countryFile = (name: string): string => `Country file: ${name}`;
const withYou = (relation: string): string => `${relation} with you`;

const RELATION_STYLE: Record<Relation, string> = {
  war: 'bg-[#7a231d] text-amber-50',
  peace: 'bg-ink/10 text-ink',
  passage: 'bg-[#536a7e]/25 text-ink',
  alliance: 'bg-[#55602f] text-amber-50',
};
const ACTION_ICON: Record<DiplomacyAction, ReactNode> = {
  peace: <Handshake className="h-4 w-4" aria-hidden />,
  passage: <MapPin className="h-4 w-4" aria-hidden />,
  pact: <Handshake className="h-4 w-4" aria-hidden />,
  alliance: <Shield className="h-4 w-4" aria-hidden />,
  trade: <Coins className="h-4 w-4" aria-hidden />,
  declareWar: <Swords className="h-4 w-4" aria-hidden />,
  cancelTreaty: <X className="h-4 w-4" aria-hidden />,
};

/** The panel's content without a frame: the three tabs and what each shows. */
export function CountryPanelBody({ info, onDiplomacy, onMarket, onAutoFood, jump = null, tab: controlled, onTab, compact = false, glance = false, extra = [] }: Omit<CountryPanelProps, 'onClose'> & {
  /** Pass both to keep the chosen tab outside the body (the desktop frame does); otherwise the body keeps it. */
  tab?: string;
  onTab?(tab: string): void;
  /** the phone: tabs without pictures, and no headline that repeats the title */
  compact?: boolean;
  /** the first page only, without the row of tabs */
  glance?: boolean;
  extra?: ExtraTab[];
}) {
  const [own, setOwn] = useState<string>('overview');
  const tab: string = glance ? 'overview' : controlled ?? own;
  const setTab = (t: string) => (onTab ? onTab(t) : setOwn(t));
  const tabs: { id: string; label: string; sprite?: SpriteName }[] = [...TABS, ...extra];
  useEffect(() => {
    if (isFresh(jump)) setTab('overview');
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!info) return null;
  return (
    <JumpContext.Provider value={jump}>
      {/* the nation's colour is a soft band behind the little pictures */}
      <nav hidden={glance} className={`border-b border-ink/25 px-2 ${glance ? 'hidden' : 'flex'}`} role="tablist" aria-label={TAB_LABEL} style={{ background: `linear-gradient(${bandColour(info.color)}, transparent)` }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px flex min-h-9 min-w-0 flex-col items-center gap-0 border-b-2 font-semibold transition-colors ${compact ? 'flex-auto justify-center px-1 font-body text-[15px]' : 'flex-1 justify-end pt-0.5 font-display text-[13px]'} ${tab === t.id ? 'border-mark text-ink' : 'border-transparent text-ink/55 hover:text-ink'}`}
          >
            {!compact && t.sprite && (
              <span className={tab === t.id ? '' : 'opacity-70'}>
                <Sprite name={t.sprite} size={26} />
              </span>
            )}
            {t.label}
          </button>
        ))}
      </nav>

      <div className={`min-h-0 flex-1 overflow-y-auto ${compact ? 'space-y-2.5 px-3 py-2' : 'space-y-3.5 px-3.5 py-3'}`}>
        {tab === 'overview' && <Overview info={info} />}
        {tab === 'economy' && <Economy info={info} onMarket={onMarket} onAutoFood={onAutoFood} />}
        {tab === 'diplomacy' && <Diplomacy info={info} onDiplomacy={onDiplomacy} />}
        {tab === 'diplomacy' && info.spies}
        {extra.find((t) => t.id === tab)?.body}
      </div>
    </JumpContext.Provider>
  );
}

/** The line under the country's name: what it is to the player. */
export function countrySubtitle(info: CountryInfo): string {
  if (!info.alive) return ELIMINATED;
  return [info.isPlayer ? YOUR_NATION : info.relationToPlayer ? withYou(RELATION_NAME[info.relationToPlayer]) : '', info.standing, info.place].filter(Boolean).join(' · ');
}

export function CountryPanel({ info, onClose, onDiplomacy, onMarket, onAutoFood, showEconomy, jump }: CountryPanelProps) {
  const [tab, setTab] = useState<Tab>('overview');
  useEffect(() => {
    if (showEconomy) setTab('economy');
  }, [showEconomy]);
  const open = info !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside
      aria-hidden={!open}
      aria-label={info ? countryFile(info.name) : undefined}
      className={`sized absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] transform flex-col p-2 transition-transform duration-300 ease-out sm:p-3 ${open ? 'translate-x-0' : 'pointer-events-none translate-x-full'}`}
    >
      {info && (
        <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
          <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
            <header className="flex items-start gap-3 border-b border-ink/20 px-4 pb-3 pt-4">
              <span className="mt-1 flex shrink-0 flex-col items-center gap-1">
                <Flag nation={info.flag} own={info.banner} width={54} />
                {/* and its colour on the map */}
                <span className="h-1.5 w-full rounded-full border border-ink/50" style={{ background: info.color }} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[26px] font-bold leading-[1.05] tracking-wide">{info.name}</h2>
                <p className="font-body text-[15px] italic text-ink/75">{countrySubtitle(info)}</p>
              </div>
              <button type="button" onClick={onClose} aria-label={CLOSE} className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </header>

            <CountryPanelBody info={info} onDiplomacy={onDiplomacy} onMarket={onMarket} onAutoFood={onAutoFood} jump={jump} tab={tab} onTab={(t) => setTab(t as Tab)} />
          </div>
        </div>
      )}
    </aside>
  );
}

function Overview({ info }: { info: CountryInfo }) {
  const p = info.own ? project(info.own.context) : null;
  const realm = info.own && p && <Section title="State of the realm" info="morale">
    <Meter label="Morale" value={info.own.morale} target={p.moraleLimit} tone="good" hint={moraleNote(p)} />
  </Section>;
  return (
    <>
      {!info.own && (
        <Section title="What the country makes" info="production">
          <GoodsMade goods={info.goods} />
        </Section>
      )}
      {info.home && realm}
      {/* what was clicked comes first */}
      {info.signs}
      {info.province}
      {info.mission}
      {info.regions.length > 1 && (
        <Section title="Regions" info="regions">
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
      </div>
      {info.home ?? realm}
    </>
  );
}

/** a good the player is short of: some more at one press */
function Rescue({ good, own, onMarket }: { good: GoodStatus; own: OwnBooks; onMarket?: OnMarket }) {
  if (!onMarket || good.tone === 'good') return null;
  const deal = rescue(good.good, own.stock, own.prices, own.marketStep);
  if (!deal) return null;
  return (
    <button type="button" onClick={() => onMarket(good.good, deal.amount)} className="seal-green flex min-h-9 shrink-0 flex-col items-center justify-center rounded-sm px-2.5 text-[13px] font-semibold leading-tight text-amber-50">
      Buy {deal.amount}
      <span className="font-normal">−{deal.money} money</span>
    </button>
  );
}

const STORES_ID = 'stores';
/** Brings the stores to the top of the list they are in; nothing around that list moves. */
export function scrollToStores(): void {
  const el = document.getElementById(STORES_ID);
  for (let box = el?.parentElement; el && box; box = box.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY) || box.scrollHeight <= box.clientHeight) continue;
    box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
    return;
  }
}

function Economy({ info, onMarket, onAutoFood }: { info: CountryInfo; onMarket?: OnMarket; onAutoFood?(on: boolean): void }) {
  if (!info.own && info.books) return <>{info.books}</>;
  if (!info.own) return <p className="rounded-sm bg-ink/10 px-3 py-2 font-body text-[15px]">{secretBooks(info.name)}</p>;
  const { context, stock } = info.own;
  const now = project(context);
  return (
    <>
      <Section title="Money coming in" info="pay">
        <dl className="space-y-1 rounded-sm border border-ink/20 bg-parchment-light/60 px-3 py-2 font-body text-[16px]">
          <div className="flex justify-between"><dt>From your provinces</dt><dd className="font-semibold">+{rate(now.net).toLocaleString('en-GB')}{rateUnit()}</dd></div>
          <div className="flex justify-between"><dt>Pay to armies and spies</dt><dd className="font-semibold">−{rate(info.own.pay).toLocaleString('en-GB')}{rateUnit()}</dd></div>
          <div className="flex justify-between border-t border-ink/20 pt-1 font-bold"><dt>Left</dt><dd><Delta value={rate(now.net - info.own.pay)} suffix={rateUnit()} /></dd></div>
        </dl>
        {now.net < info.own.pay && <p className="copy font-body text-[14px] font-semibold text-bad">{stock.money > 0 ? `The treasury is empty in ${inTime((24 * stock.money) / (info.own.pay - now.net))}.` : 'The armies cannot be paid.'} Unpaid armies cost morale.</p>}
      </Section>

      <div id={STORES_ID}><Section title="Stores" info="stores">
        <StoresTable goods={info.own.stores} extra={(g) => <Rescue good={g} own={info.own!} onMarket={onMarket} />} />
        <details className="copy font-body text-[13px] text-ink/75">
          <summary className="cursor-pointer font-semibold">What the goods are used for</summary>
          <ul className="list-disc space-y-0.5 pl-5 pt-1">
            {RESOURCES.map((g) => <li key={g}><span className="font-semibold">{STOCK_NAME[g][0].toUpperCase() + STOCK_NAME[g].slice(1)}</span>: {USED_BY[g]}</li>)}
          </ul>
          <p className="pt-1">For every good that runs out, and when the armies cannot be paid, morale falls by {SHORTAGE_MORALE_LOSS} a day in the whole country. Without food, units desert too.</p>
        </details>
      </Section></div>

      {onMarket && (
        <Section title="World market" info="market">
          <Market goods={info.own.stores} stock={stock} prices={info.own.prices} step={info.own.marketStep} days={info.own.marketDays} autoFood={info.own.autoFood} onMarket={onMarket} onAutoFood={onAutoFood} />
        </Section>
      )}

    </>
  );
}

/** a question that opens at the lower edge is brought into sight */
const showWhole = (el: HTMLElement | null) => void el?.scrollIntoView({ block: 'nearest' });

/** what cannot be taken back is asked about once more */
export const needsYes = (a: DiplomacyAction): boolean => a === 'declareWar' || a === 'cancelTreaty';

function Diplomacy({ info, onDiplomacy }: { info: CountryInfo; onDiplomacy: CountryPanelProps['onDiplomacy'] }) {
  const [trading, setTrading] = useState(false), [promising, setPromising] = useState(false), [sure, setSure] = useState<DiplomacyAction | null>(null);
  if (!info.isPlayer && info.relationToPlayer) {
    const r = info.relationToPlayer;
    return (
      <>
        <Section title={`You and ${theNation(info.name)}`} info="relations">
          <p className="font-body text-[15px]">
            Relation: <span className={`rounded-sm px-2 py-0.5 text-[14px] font-semibold ${RELATION_STYLE[r]}`}>{RELATION_NAME[r]}</span>
            {info.opinionOfMe !== undefined && (
              <span className="ml-3 text-ink/75">
                They are <span className="font-semibold">{attitude(info.opinionOfMe)}</span> ({info.opinionOfMe > 0 ? '+' : ''}
                {info.opinionOfMe})
              </span>
            )}
          </p>
          {info.promisedUntil !== undefined && <p className="rounded-sm bg-good/15 px-2.5 py-1.5 font-body text-[15px]">You have promised each other peace until day {info.promisedUntil}.</p>}
          {info.letter}
          {!info.actions.length && <p className="copy font-body text-[14px] italic text-ink/70">Nothing to do just now.</p>}
          <div className="grid gap-2">
            {info.actions.map((a) => (
              <div key={a.action}>
                <button
                  type="button"
                  disabled={a.disabled !== null}
                  title={a.help}
                  onClick={() => (a.action === 'trade' ? setTrading((t) => !t) : a.action === 'pact' ? setPromising((t) => !t) : needsYes(a.action) ? setSure((s) => (s === a.action ? null : a.action)) : onDiplomacy(a.action, info.id))}
                  className={`flex h-9 w-full items-center justify-center gap-2 rounded-sm font-display text-[14px] font-semibold tracking-wide disabled:cursor-not-allowed disabled:opacity-50 ${a.action === 'declareWar' || a.action === 'cancelTreaty' ? 'seal text-amber-50' : 'border border-ink/40 hover:bg-ink/10'}`}
                >
                  {ACTION_ICON[a.action]}
                  {a.label}
                </button>
                <p className="copy mt-0.5 font-body text-[13px] italic text-ink/65">{a.disabled ?? a.help}</p>
                {sure === a.action && a.disabled === null && (
                  <div ref={showWhole} role="alertdialog" aria-label={`${a.label}?`} className="mt-1 rounded-sm border border-bad/60 bg-bad/10 p-2 font-body text-[15px]">
                    <p className="font-semibold">{a.action === 'declareWar' ? `Go to war with ${theNation(info.name)}?` : `End the treaty with ${theNation(info.name)}?`}</p>
                    <div className="mt-1.5 flex gap-2">
                      <button type="button" onClick={() => setSure(null)} className="h-9 flex-1 rounded-sm border border-ink/40 font-display text-[14px] font-semibold hover:bg-ink/10">No</button>
                      <button type="button" onClick={() => { setSure(null); onDiplomacy(a.action, info.id); }} className="seal h-9 flex-1 rounded-sm font-display text-[14px] font-semibold text-amber-50">{a.action === 'declareWar' ? 'Yes, war' : 'Yes, end it'}</button>
                    </div>
                  </div>
                )}
                {a.action === 'pact' && promising && a.disabled === null && (
                  <div className="mt-1 flex gap-2" role="group" aria-label="For how long">
                    {PACT_DAYS.map((d) => <button key={d} type="button" onClick={() => { onDiplomacy('pact', info.id, undefined, d); setPromising(false); }} className="h-9 flex-1 rounded-sm seal font-display text-[14px] font-semibold text-amber-50">{d} days</button>)}
                  </div>
                )}
                {a.action === 'trade' && trading && a.disabled === null && info.purse && (
                  <TradeForm
                    stock={info.purse}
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
  const [giveAmount, setGiveAmount] = useState(200);
  const [getAmount, setGetAmount] = useState(200);
  const field = 'h-9 rounded-sm border border-ink/30 bg-parchment-light px-2 font-body text-[16px]';
  const ok = give !== get && giveAmount > 0 && getAmount > 0 && giveAmount <= stock[give];
  return (
    <form
      ref={showWhole} aria-label="Trade"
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
      {giveAmount > stock[give] && <p className="copy text-[13px] italic text-bad">You only have {stock[give].toLocaleString('en-GB')} {STOCK_NAME[give]}.</p>}
      <button type="submit" disabled={!ok} className="h-9 w-full rounded-sm border border-ink/40 font-display text-[14px] font-semibold hover:bg-ink/10 disabled:opacity-50">
        Send the proposal
      </button>
    </form>
  );
}

function RelationList({ rows, title }: { rows: DiplomacyRow[]; title: string }) {
  return (
    <Section title={title} info="ties">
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
