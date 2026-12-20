import { Hammer, MapPin, UserPlus } from 'lucide-react';
import {
  BUILDING_COST, BUILDINGS, STEPS_PER_HOUR, UNIT_COST, UNIT_NEEDS, UNIT_TYPES, canAfford, dailyYield,
  type Building, type ProvinceView, type Stock, type UnitType,
} from '../../sim';
import { costText, TERRAIN_NAME } from '../text';
import { BUILDING_HELP, BUILDING_ICON, BUILDING_NAME, STOCK_NAME, UNIT_NAME } from '../words';
import { Section } from './parts';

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

/** A province: what it is and yields, and for the player's own the buildings and recruits it can order. */
export function ProvinceSection({ province: p, ownerName, isCapital, stock, tick, onBuild, onRecruit }: ProvinceSectionProps) {
  const mine = stock !== null;
  const hours = (done: number) => Math.max(1, Math.ceil((done - tick) / STEPS_PER_HOUR));
  const yieldNow = p.morale === null ? null : dailyYield({ morale: p.morale, buildings: p.buildings });
  return (
    <Section title={p.name}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-[15px] text-ink/85">
        <span className="flex items-center gap-1">
          <MapPin className="h-4 w-4" aria-hidden /> {ownerName}
          {isCapital && <span className="italic">{CAPITAL}</span>}
        </span>
        <span>{TERRAIN_NAME[p.terrain]}</span>
        <span>
          {cap(STOCK_NAME[p.resource])}
          {yieldNow && perDay(yieldNow[0])}
        </span>
        <span>{moraleText(p.morale)}</span>
      </p>
      {p.visible && (
        <p className="copy font-body text-[14px]">
          {BUILDINGS_LABEL}{' '}
          {p.buildings.length ? p.buildings.map((b) => `${BUILDING_ICON[b]} ${BUILDING_NAME[b]}`).join(', ') : <span className="italic text-ink/65">{NONE}</span>}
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
            {BUILDINGS.filter((b) => !p.buildings.includes(b)).map((b) => {
              const why = p.construction ? ALREADY_BUILDING : !canAfford(stock, BUILDING_COST[b]) ? CANNOT_AFFORD : null;
              return (
                <button
                  key={b}
                  type="button"
                  disabled={why !== null}
                  onClick={() => onBuild(b)}
                  title={BUILDING_HELP[b]}
                  className="flex min-h-11 w-full items-center gap-2 rounded-sm border border-ink/30 px-3 py-1.5 text-left font-body hover:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span aria-hidden className="w-5 text-center">{BUILDING_ICON[b]}</span>
                  <span className="flex-1">
                    <span className="block text-[15px] font-semibold">{cap(BUILDING_NAME[b])}</span>
                    <span className="copy block text-[13px] text-ink/70">{why ?? `${costText(BUILDING_COST[b])}. ${BUILDING_HELP[b]}`}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="space-y-1.5">
            <h4 className="flex items-center gap-1 font-display text-[13px] font-semibold uppercase tracking-wider text-ink/70">
              <UserPlus className="h-4 w-4" aria-hidden /> {RECRUIT}
            </h4>
            {UNIT_TYPES.map((u) => {
              const why = !p.buildings.includes(UNIT_NEEDS[u])
                ? needs(BUILDING_NAME[UNIT_NEEDS[u]])
                : p.recruiting
                  ? ALREADY_RECRUITING
                  : !canAfford(stock, UNIT_COST[u])
                    ? CANNOT_AFFORD
                    : null;
              return (
                <button
                  key={u}
                  type="button"
                  disabled={why !== null}
                  onClick={() => onRecruit(u)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-sm border border-ink/30 px-3 py-1.5 text-left font-body hover:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="text-[15px] font-semibold">{cap(UNIT_NAME[u])}</span>
                  <span className="copy text-[13px] text-ink/70">{why ?? costText(UNIT_COST[u])}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </Section>
  );
}
