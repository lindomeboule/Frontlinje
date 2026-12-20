import { Coins, Crown, Handshake, Landmark, MapPin, ScrollText, Shield, Swords, Users, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  BUDGET_AREAS, GOVERNMENTS, REFORM_INFLUENCE, SPENDING_MAX, SPENDING_MIN, TAX_MAX,
  checkReform, project, setBudgetShare,
  type BudgetArea, type Government, type Policy, type StateContext, type Statecraft,
} from '../../sim/statecraft';
import { Delta, Meter, Section, Slider, Stat } from './parts';

export type Relation = 'war' | 'peace' | 'passage' | 'alliance';

export interface DiplomacyRow {
  nation: number;
  name: string;
  color: string;
  relation: Relation;
  /** what the other side thinks of us, −100..100, if known */
  opinion?: number;
  /** shares a land border */
  neighbour: boolean;
}

export interface CountryInfo {
  id: number;
  name: string;
  color: string;
  isPlayer: boolean;
  provinces: number;
  provinceName: string | null;
  treasury: number;
  armies: number;
  units: number;
  statecraft: Statecraft;
  context: StateContext;
  /** today's day number, for reform waiting time */
  day: number;
  /** the player's relation with this nation (for foreign nations) */
  relationToPlayer?: Relation;
  diplomacy: DiplomacyRow[];
}

export interface CountryPanelProps {
  info: CountryInfo | null;
  onClose(): void;
  onPolicy(p: Policy): void;
  onReform(g: Government): void;
  onDiplomacy(action: 'war' | 'peace' | 'passage' | 'alliance', nation: number): void;
  onBecome?(nation: number): void;
}

type Tab = 'overview' | 'economy' | 'politics' | 'diplomacy';
const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'overview', label: 'Översikt', icon: <ScrollText className="h-4 w-4" aria-hidden /> },
  { id: 'economy', label: 'Ekonomi', icon: <Coins className="h-4 w-4" aria-hidden /> },
  { id: 'politics', label: 'Politik', icon: <Landmark className="h-4 w-4" aria-hidden /> },
  { id: 'diplomacy', label: 'Diplomati', icon: <Handshake className="h-4 w-4" aria-hidden /> },
];

const AREA_NAME: Record<BudgetArea, string> = {
  military: 'Militär',
  administration: 'Förvaltning',
  infrastructure: 'Infrastruktur',
  welfare: 'Välfärd',
};
const AREA_HELP: Record<BudgetArea, string> = {
  military: 'Starkare arméer i strid.',
  administration: 'Effektivare skatteuppbörd och högre stabilitet.',
  infrastructure: 'Provinserna producerar mer.',
  welfare: 'Lägre missnöje.',
};
export const RELATION_NAME: Record<Relation, string> = { war: 'Krig', peace: 'Fred', passage: 'Genomfartsrätt', alliance: 'Allians' };
const RELATION_STYLE: Record<Relation, string> = {
  war: 'bg-[#7a231d] text-amber-50',
  peace: 'bg-ink/10 text-ink',
  passage: 'bg-[#536a7e]/25 text-ink',
  alliance: 'bg-[#55602f] text-amber-50',
};

export function CountryPanel({ info, onClose, onPolicy, onReform, onDiplomacy, onBecome }: CountryPanelProps) {
  const [tab, setTab] = useState<Tab>('overview');
  const open = info !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside
      aria-hidden={!open}
      aria-label={info ? `Akt över ${info.name}` : undefined}
      className={`absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] transform flex-col p-2 transition-transform duration-300 ease-out sm:p-3 ${open ? 'translate-x-0' : 'pointer-events-none translate-x-full'}`}
    >
      {info && (
        <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
          <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
            <header className="flex items-start gap-3 border-b border-ink/20 px-4 pb-3 pt-4">
              <span className="mt-1 h-9 w-7 shrink-0 rounded-b-full border-2 border-ink/60 shadow-inner" style={{ background: info.color }} aria-hidden />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[26px] font-bold leading-[1.05] tracking-wide">{info.name}</h2>
                <p className="font-body text-[15px] italic text-ink/75">
                  {GOVERNMENTS[info.statecraft.government].name}
                  {info.isPlayer ? ' · ditt rike' : info.relationToPlayer ? ` · ${RELATION_NAME[info.relationToPlayer].toLowerCase()} med dig` : ''}
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="Stäng" className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </header>

            <nav className="flex border-b border-ink/25 px-2" role="tablist" aria-label="Flikar">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`-mb-px flex h-11 min-w-0 flex-1 items-center justify-center gap-1 border-b-2 font-display text-[13px] font-semibold transition-colors ${tab === t.id ? 'border-[#7a231d] text-ink' : 'border-transparent text-ink/55 hover:text-ink'}`}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
            </nav>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
              {tab === 'overview' && <Overview info={info} onBecome={onBecome} />}
              {tab === 'economy' && <Economy info={info} onPolicy={onPolicy} />}
              {tab === 'politics' && <Politics info={info} onReform={onReform} />}
              {tab === 'diplomacy' && <Diplomacy info={info} onDiplomacy={onDiplomacy} />}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

function Overview({ info, onBecome }: { info: CountryInfo; onBecome?(n: number): void }) {
  const p = project(info.statecraft, info.context);
  return (
    <>
      {info.provinceName && (
        <p className="flex items-center gap-2 font-body text-[15px] text-ink/80">
          <MapPin className="h-4 w-4" aria-hidden /> Vald provins: <span className="font-semibold">{info.provinceName}</span>
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Stat icon={<Crown className="h-5 w-5" />} label="Provinser">{info.provinces}</Stat>
        <Stat icon={<Coins className="h-5 w-5" />} label="Statskassa">{info.treasury.toLocaleString('sv-SE')}</Stat>
        <Stat icon={<Coins className="h-5 w-5" />} label="Netto per dygn"><Delta value={p.net} /></Stat>
        <Stat icon={<Shield className="h-5 w-5" />} label="Arméer">{info.armies} ({info.units} enheter)</Stat>
      </div>
      <Section title="Rikets tillstånd">
        <Meter label="Stabilitet" value={info.statecraft.stability} target={p.stabilityTarget} tone="good" />
        <Meter label="Missnöje" value={info.statecraft.discontent} target={p.discontentTarget} tone="bad" hint={info.statecraft.discontent > 75 ? 'Över 75: risk för uppror i provinserna.' : undefined} />
      </Section>
      {!info.isPlayer && onBecome && (
        <button type="button" onClick={() => onBecome(info.id)} className="h-11 w-full rounded-sm border border-ink/40 font-display text-[14px] font-semibold tracking-wide hover:bg-ink/10">
          Spela som {info.name}
        </button>
      )}
    </>
  );
}

function Economy({ info, onPolicy }: { info: CountryInfo; onPolicy(p: Policy): void }) {
  const sc = info.statecraft;
  const now = project(sc, info.context);
  const edit = info.isPlayer;
  const send = (change: Partial<Policy>) => onPolicy({ tax: sc.tax, spending: sc.spending, budget: sc.budget, ...change });
  return (
    <>
      <div className="grid grid-cols-3 gap-2 text-center font-body">
        {[
          ['Skatteintäkt', now.income],
          ['Statens utgifter', -now.expenses],
          ['Till kassan', now.net],
        ].map(([label, v]) => (
          <div key={label as string} className="rounded-sm border border-ink/15 bg-parchment-light/60 px-2 py-2">
            <div className="text-[13px] text-ink/65">{label}</div>
            <div className="text-[18px]"><Delta value={v as number} /></div>
          </div>
        ))}
      </div>
      <p className="font-body text-[13px] italic text-ink/70">Per dygn. Provinserna ger {info.context.baseMoney} i grund; skatteeffektivitet {now.efficiency} %.</p>
      {!edit && <p className="rounded-sm bg-ink/10 px-3 py-2 font-body text-[14px]">Bara ditt eget rike kan styras. Här ser du hur {info.name} sköts.</p>}

      <Section title="Skatter">
        <Slider
          id="tax"
          label="Skattesats"
          value={sc.tax}
          min={0}
          max={TAX_MAX}
          disabled={!edit}
          onChange={(tax) => send({ tax })}
          effect={<Effect now={now} />}
        />
        <Slider
          id="spending"
          label="Utgiftsnivå"
          value={sc.spending}
          min={SPENDING_MIN}
          max={SPENDING_MAX}
          disabled={!edit}
          onChange={(spending) => send({ spending })}
          effect="Hur mycket av skatten staten lägger på budgetposterna nedan. Högre nivå ger starkare effekter men mindre till kassan."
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
            disabled={!edit}
            onChange={(v) => send({ budget: setBudgetShare(sc.budget, a, v) })}
            effect={AREA_HELP[a]}
          />
        ))}
        <div className="grid grid-cols-2 gap-2 font-body text-[14px]">
          <div>Produktion: <span className="font-semibold">{now.production} %</span></div>
          <div>Stridsstyrka: <span className="font-semibold">{now.combat} %</span></div>
          <div>Missnöje mot: <span className="font-semibold">{now.discontentTarget}</span></div>
          <div>Stabilitet mot: <span className="font-semibold">{now.stabilityTarget}</span></div>
        </div>
      </Section>
    </>
  );
}

/** what the current settings lead to, compared with today's values */
function Effect({ now }: { now: ReturnType<typeof project> }) {
  return (
    <span>
      Ger <Delta value={now.income} suffix=" guld/dygn" /> i skatt · missnöje på väg mot <span className="font-semibold">{now.discontentTarget}</span>
    </span>
  );
}

function Politics({ info, onReform }: { info: CountryInfo; onReform(g: Government): void }) {
  const sc = info.statecraft;
  const p = project(sc, info.context);
  const [choice, setChoice] = useState<Government>(sc.government);
  useEffect(() => setChoice(sc.government), [sc.government]);
  const refusal = info.isPlayer ? checkReform(sc, choice, info.day) : null;
  return (
    <>
      <Section title="Folket och staten">
        <Meter label="Stabilitet" value={sc.stability} target={p.stabilityTarget} tone="good" hint="Höjs av förvaltning och rätt styrelseskick; sänks av missnöje, krig och svält." />
        <Meter label="Missnöje" value={sc.discontent} target={p.discontentTarget} tone="bad" hint="Höjs av hög skatt, krig och svält; sänks av välfärd." />
        <div className="flex items-center gap-2 font-body text-[15px]">
          <Users className="h-4 w-4" aria-hidden /> Inflytande: <span className="font-semibold">{sc.influence}</span> <Delta value={p.influence} suffix="/dygn" />
        </div>
      </Section>
      <Section title="Styrelseskick">
        <div className="space-y-2" role="radiogroup" aria-label="Styrelseskick">
          {(Object.keys(GOVERNMENTS) as Government[]).map((g) => (
            <label
              key={g}
              className={`flex cursor-pointer gap-3 rounded-sm border px-3 py-2 font-body ${choice === g ? 'border-[#7a231d] bg-parchment-light' : 'border-ink/15 hover:bg-parchment-light/60'} ${!info.isPlayer ? 'cursor-default' : ''}`}
            >
              <input type="radio" name="government" className="mt-1 accent-[#7a231d]" checked={choice === g} disabled={!info.isPlayer} onChange={() => setChoice(g)} />
              <span>
                <span className="block text-[15px] font-semibold">
                  {GOVERNMENTS[g].name}
                  {g === sc.government && <span className="ml-2 text-[13px] font-normal italic text-ink/65">nuvarande</span>}
                </span>
                <span className="block text-[13px] leading-snug text-ink/75">{GOVERNMENTS[g].help}</span>
              </span>
            </label>
          ))}
        </div>
        {info.isPlayer && choice !== sc.government && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={refusal !== null}
              onClick={() => onReform(choice)}
              className="h-11 w-full rounded-sm bg-[#7a231d] font-display text-[14px] font-semibold tracking-wide text-amber-50 hover:bg-[#8e2a22] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Genomför reform ({REFORM_INFLUENCE} inflytande)
            </button>
            <p className="font-body text-[13px] italic text-ink/70">{refusal ?? 'En reform skakar riket: stabiliteten sjunker med 15.'}</p>
          </div>
        )}
      </Section>
    </>
  );
}

function Diplomacy({ info, onDiplomacy }: { info: CountryInfo; onDiplomacy: CountryPanelProps['onDiplomacy'] }) {
  if (!info.isPlayer && info.relationToPlayer) {
    const r = info.relationToPlayer;
    const actions: { id: 'war' | 'peace' | 'passage' | 'alliance'; label: string; icon: ReactNode; show: boolean; danger?: boolean }[] = [
      { id: 'peace', label: 'Föreslå fred', icon: <Handshake className="h-4 w-4" />, show: r === 'war' },
      { id: 'passage', label: 'Begär genomfartsrätt', icon: <MapPin className="h-4 w-4" />, show: r === 'peace' },
      { id: 'alliance', label: 'Föreslå allians', icon: <Shield className="h-4 w-4" />, show: r === 'peace' || r === 'passage' },
      { id: 'war', label: 'Förklara krig', icon: <Swords className="h-4 w-4" />, show: r !== 'war', danger: true },
    ];
    return (
      <>
        <Section title={`Du och ${info.name}`}>
          <p className="font-body text-[15px]">
            Relation: <span className={`rounded-sm px-2 py-0.5 text-[14px] font-semibold ${RELATION_STYLE[r]}`}>{RELATION_NAME[r]}</span>
          </p>
          <div className="grid gap-2">
            {actions.filter((a) => a.show).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onDiplomacy(a.id, info.id)}
                className={`flex h-11 items-center justify-center gap-2 rounded-sm font-display text-[14px] font-semibold tracking-wide ${a.danger ? 'bg-[#7a231d] text-amber-50 hover:bg-[#8e2a22]' : 'border border-ink/40 hover:bg-ink/10'}`}
              >
                {a.icon}
                {a.label}
              </button>
            ))}
          </div>
        </Section>
        <RelationList rows={info.diplomacy} title={`${info.name}s grannar`} />
      </>
    );
  }
  return <RelationList rows={info.diplomacy} title={info.isPlayer ? 'Dina grannar och förbindelser' : 'Grannar'} />;
}

function RelationList({ rows, title }: { rows: DiplomacyRow[]; title: string }) {
  return (
    <Section title={title}>
      {!rows.length && <p className="font-body text-[14px] italic text-ink/70">Inga grannar.</p>}
      <ul className="divide-y divide-ink/10">
        {rows.map((r) => (
          <li key={r.nation} className="flex items-center gap-3 py-2 font-body">
            <span className="h-4 w-3 rounded-b-full border border-ink/50" style={{ background: r.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-[15px]">
              {r.name}
              {!r.neighbour && <span className="ml-1 text-[13px] italic text-ink/60">(över havet)</span>}
            </span>
            {r.opinion !== undefined && <span className="text-[13px] text-ink/70" title="Vad de tycker om dig">{r.opinion > 0 ? '+' : ''}{r.opinion}</span>}
            <span className={`rounded-sm px-2 py-0.5 text-[13px] font-semibold ${RELATION_STYLE[r.relation]}`}>{RELATION_NAME[r.relation]}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
