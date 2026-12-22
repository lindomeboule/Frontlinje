import { Check, Hammer, Lock, MapPin, UserPlus } from 'lucide-react';
import {
  ATTACK_PER_UNIT, BUILDING_COST, BUILDING_STEPS, BUILDINGS, DEFENSE_PER_UNIT, SPEED_M_PER_STEP, STEPS_PER_HOUR, UNIT_COST, UNIT_NEEDS,
  UNIT_STEPS, UNIT_TYPES, dailyYield,
  type Building, type ProvinceView, type Stock, type UnitType,
} from '../../sim';
import { buildingSprite, goodsSprite, Sprite, unitSprite } from '../art/sprites';
import { missingFor, missingText, unlockText } from '../costText';
import { TERRAIN_NAME } from '../text';
import { BUILDING_HELP, BUILDING_NAME, STOCK_NAME, UNIT_NAME } from '../words';
import { Section } from './parts';
import { Bar, Chip, GoodsCost, ProvinceBand } from './panelArt';

export interface ProvinceSectionProps {
  province: ProvinceView;
  ownerName: string;
  isCapital: boolean;
  /** the player's stock when the province is the player's, otherwise null */
  stock: Stock | null;
  tick: number;
  onBuild(b: Building): void;
  onRecruit(u: UnitType): void;
}

const CAPITAL = ' · capital';
const BUILDINGS_LABEL = 'Buildings:';
const NONE = 'none';
const BUILD = 'Build';
const RECRUIT = 'Recruit';
const ALREADY_BUILDING = 'The province is already building.';
const ALREADY_RECRUITING = 'The province is already recruiting.';
const CANNOT_AFFORD = "You can't afford it.";
const moraleText = (morale: number | null): string => `Morale ${morale === null ? 'unknown' : `${morale}%`}`;
const perDay = (n: number): string => ` ${n}/day`;
const building = (name: string, hours: number): string => `Building ${name}, done in ${hours} h.`;
const recruiting = (name: string, hours: number): string => `Recruiting ${name}, done in ${hours} h.`;
const needs = (name: string): string => `Needs a ${name}.`;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** the tile every build and recruit choice is drawn on */
const TILE = 'flex min-h-11 w-full gap-2 rounded-sm border border-ink/30 bg-parchment-light/50 p-2 text-left font-body hover:bg-ink/10 disabled:cursor-not-allowed';
const hoursFor = (steps: number): number => Math.ceil(steps / STEPS_PER_HOUR);
const HOURS = (h: number): string => `${h} h`;
const BUILT = 'Built';
const maxOf = (r: Record<UnitType, number>): number => Math.max(...UNIT_TYPES.map((u) => r[u]));
const STATS: { label: string; of: Record<UnitType, number> }[] = [
  { label: 'Attack', of: ATTACK_PER_UNIT },
  { label: 'Defence', of: DEFENSE_PER_UNIT },
  { label: 'Speed', of: SPEED_M_PER_STEP },
];

/** A province: what it is and yields, and for the player's own the buildings and recruits it can order. */
export function ProvinceSection({ province: p, ownerName, isCapital, stock, tick, onBuild, onRecruit }: ProvinceSectionProps) {
  const mine = stock !== null;
  const hours = (done: number) => Math.max(1, Math.ceil((done - tick) / STEPS_PER_HOUR));
  // a harbour is for the coast, and ships (like the harbour) only where a fleet has water to sail: not inland, not on a closed coast
  const coast = p.terrain === 'coast';
  const sails = coast && (p.sails?.length ?? 0) > 0;
  const buildable = BUILDINGS.filter((b) => b !== 'harbour' || sails);
  const recruitable = UNIT_TYPES.filter((u) => u !== 'ship' || sails);
  const yieldNow = p.morale === null ? null : dailyYield({ morale: p.morale, buildings: p.buildings });
  return (
    <Section title={p.name}>
      <ProvinceBand terrain={p.terrain} capital={isCapital} hasQuay={p.terrain === 'coast'} />
      <p className="flex flex-wrap items-center gap-1.5">
        <Chip>
          <MapPin className="h-4 w-4" aria-hidden /> {ownerName}
          {isCapital && <span className="italic">{CAPITAL}</span>}
        </Chip>
        <Chip>{TERRAIN_NAME[p.terrain]}</Chip>
        <Chip title={cap(STOCK_NAME[p.resource])}>
          <Sprite name={goodsSprite(p.resource)} size={18} />
          {cap(STOCK_NAME[p.resource])}
          {yieldNow && perDay(yieldNow[0])}
        </Chip>
        <Chip>{moraleText(p.morale)}</Chip>
      </p>
      {p.visible && !mine && (
        <p className="copy flex flex-wrap items-center gap-2 font-body text-[14px]">
          {BUILDINGS_LABEL}
          {p.buildings.length ? (
            p.buildings.map((b) => (
              <span key={b} className="inline-flex items-center gap-0.5" title={cap(BUILDING_NAME[b])}>
                <Sprite name={buildingSprite(b, false)} size={32} /> {BUILDING_NAME[b]}
              </span>
            ))
          ) : (
            <span className="italic text-ink/65">{NONE}</span>
          )}
        </p>
      )}
      {mine && (
        <>
          {p.construction && (
            <p className="copy font-body text-[14px] italic">
              {building(BUILDING_NAME[p.construction.building], hours(p.construction.done))}
            </p>
          )}
          {p.recruiting && (
            <p className="copy font-body text-[14px] italic">
              {recruiting(UNIT_NAME[p.recruiting.unit], hours(p.recruiting.done))}
            </p>
          )}
          <div className="space-y-1.5">
            <h4 className="flex items-center gap-1 font-display text-[13px] font-semibold uppercase tracking-wider text-ink/70">
              <Hammer className="h-4 w-4" aria-hidden /> {BUILD}
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {buildable.map((b) => {
                const built = p.buildings.includes(b);
                const underway = p.construction?.building === b;
                const lack = missingFor(BUILDING_COST[b], stock);
                const why = built ? null : p.construction ? ALREADY_BUILDING : lack.length ? CANNOT_AFFORD : null;
                const progress = underway && p.construction ? 1 - (p.construction.done - tick) / BUILDING_STEPS[b] : 0;
                return (
                  <button
                    key={b}
                    type="button"
                    disabled={built || why !== null}
                    onClick={() => onBuild(b)}
                    title={why !== null && !built && !underway ? why : BUILDING_HELP[b]}
                    className={`${TILE} ${built ? 'opacity-70' : why !== null && !underway ? 'opacity-60' : ''}`}
                  >
                    <span className="relative shrink-0 self-start">
                      <Sprite name={buildingSprite(b, underway)} size={44} />
                      {built && <Check className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-[#55602f] p-0.5 text-amber-50" aria-label={BUILT} />}
                    </span>
                    <span className="min-w-0 flex-1 space-y-0.5">
                      <span className="block text-[15px] font-semibold leading-tight">{cap(BUILDING_NAME[b])}</span>
                      {built ? (
                        <span className="copy block text-[13px] italic text-ink/70">{BUILT}</span>
                      ) : underway ? (
                        <span className="block space-y-1">
                          <span className="copy block text-[13px] italic">{building(BUILDING_NAME[b], hours(p.construction!.done))}</span>
                          <Bar value={progress} />
                        </span>
                      ) : (
                        <>
                          <span className="copy block text-[13px] leading-snug">
                            <GoodsCost cost={BUILDING_COST[b]} lacking={lack.map((m) => m.good)} size={14} />
                          </span>
                          <span className="copy block text-[13px] text-ink/70">{HOURS(hoursFor(BUILDING_STEPS[b]))}</span>
                          {p.construction && <span className="copy block text-[13px] italic text-ink/75">{ALREADY_BUILDING}</span>}
                          {lack.length > 0 && <span className="copy block text-[13px] text-[#8e2a22]">{missingText(lack)}</span>}
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-1.5">
            <h4 className="flex items-center gap-1 font-display text-[13px] font-semibold uppercase tracking-wider text-ink/70">
              <UserPlus className="h-4 w-4" aria-hidden /> {RECRUIT}
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {recruitable.map((u) => {
                const locked = !p.buildings.includes(UNIT_NEEDS[u]);
                const lack = missingFor(UNIT_COST[u], stock);
                const why = locked ? needs(BUILDING_NAME[UNIT_NEEDS[u]]) : p.recruiting ? ALREADY_RECRUITING : lack.length ? CANNOT_AFFORD : null;
                return (
                  <button
                    key={u}
                    type="button"
                    disabled={why !== null}
                    onClick={() => onRecruit(u)}
                    title={why ?? undefined}
                    className={`${TILE} flex-col ${why !== null ? 'opacity-70' : ''}`}
                  >
                    <span className="flex items-end gap-2">
                      <span className={`relative shrink-0 ${locked ? 'opacity-45 grayscale' : ''}`}>
                        <Sprite name={unitSprite(u)} size={44} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 text-[15px] font-semibold leading-tight">
                          {cap(UNIT_NAME[u])}
                          {locked && <Lock className="h-3.5 w-3.5 shrink-0 text-ink/70" aria-label="Locked" />}
                        </span>
                      </span>
                    </span>
                    <span className="block w-full space-y-0.5" aria-hidden={locked}>
                      {STATS.map((st) => (
                        <span key={st.label} className="flex items-center gap-1.5 text-[11px] leading-none text-ink/70">
                          <span className="w-[42px] shrink-0">{st.label}</span>
                          <Bar value={st.of[u] / maxOf(st.of)} />
                        </span>
                      ))}
                    </span>
                    {locked ? (
                      <span className="copy block text-[13px] font-semibold text-[#8e2a22]">{unlockText(u)}</span>
                    ) : (
                      <>
                        <span className="copy block text-[13px]">
                          <GoodsCost cost={UNIT_COST[u]} lacking={lack.map((m) => m.good)} size={14} />
                        </span>
                        <span className="copy block text-[13px] text-ink/70">
                          {HOURS(hoursFor(UNIT_STEPS[u]))}
                          {lack.length > 0 && <span className="text-[#8e2a22]"> · {missingText(lack)}</span>}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </Section>
  );
}
