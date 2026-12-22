// Shared pieces of the lobby screens: the parchment panel over the map, a nation picker and inputs.
import { Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { colorNations } from '../../sim';
import { seatOf } from '../../world/seats';
import { WORLD } from '../../world/world';
import { useIsPhone } from '../mobile/useIsPhone';
import { COMPUTER_ONLY, KEPT_FOR_COMPUTER, provincesShort, provincesToChoose } from '../screenText';
import { WorldMap } from '../WorldMap';
import { ALREADY_TAKEN, NO_FREE_COUNTRY, PICKER, UNKNOWN_COUNTRY } from './text';

const NAMES = WORLD.nations.map((n) => n.name);
const PROVINCES = WORLD.nations.map((n) => n.provinces.length);
const OWNERS = WORLD.provinces.map((p) => p.nation);
const NOBODY: ReadonlySet<number> = new Set();
const SWEDEN = Math.max(0, NAMES.indexOf('Sweden'));

export const nationName = (id: number): string => NAMES[id] ?? UNKNOWN_COUNTRY;

/** Sweden if it is free, else the first free nation by name */
export function firstFree(taken: ReadonlySet<number>): number {
  if (!taken.has(SWEDEN)) return SWEDEN;
  const free = NAMES.map((name, id) => ({ name, id })).filter((n) => seatOf(n.id, taken) === 'free');
  free.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return free[0]?.id ?? SWEDEN;
}

export const inputClass = 'h-11 w-full rounded-sm border border-ink/30 bg-parchment-light px-2 font-body text-[16px] outline-none focus-visible:border-ink/70';
export const primaryButton =
  'flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-sm seal px-3 py-2 text-center font-display text-[16px] font-semibold tracking-wide text-amber-50 disabled:cursor-default disabled:opacity-60';
export const secondaryButton =
  'flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-sm border border-ink/40 px-3 py-2 font-display text-[14px] font-semibold tracking-wide hover:bg-ink/10 disabled:opacity-60';

/** The world map behind a lobby screen; clicking a free country picks it. */
export function LobbyMap({ choice, onChoose, taken }: { choice: number | null; onChoose?(nation: number): void; taken?: ReadonlySet<number> }) {
  const colors = useMemo(() => colorNations(WORLD), []);
  const [focus, setFocus] = useState(0);
  const phone = useIsPhone();
  return (
    <WorldMap
      touch={phone}
      world={WORLD}
      owners={OWNERS}
      colors={colors}
      player={choice}
      selectedNation={choice}
      selectedProvince={null}
      onSelect={(p) => {
        if (p === null || !onChoose) return;
        const n = OWNERS[p];
        if (seatOf(n, taken ?? NOBODY) !== 'free') return;
        onChoose(n);
        setFocus((f) => f + 1);
      }}
      focusPlayer={focus}
      describe={(p) => {
        const seat = seatOf(OWNERS[p], taken ?? NOBODY);
        if (seat === 'taken') return ALREADY_TAKEN;
        if (!onChoose) return undefined;
        return seat === 'computer' ? COMPUTER_ONLY : seat === 'kept' ? KEPT_FOR_COMPUTER : provincesToChoose(PROVINCES[OWNERS[p]]);
      }}
    />
  );
}

/** The wooden frame with parchment that every lobby screen sits in, like the start screen. */
export function LobbyPanel({ label, title, lead, children }: { label: string; title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center p-3 sm:p-6">
      <section aria-label={label} className="wood-frame pointer-events-auto flex max-h-full w-[min(94vw,440px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="parchment flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-[2px] border border-amber-600/40 p-4 text-ink">
          <header className="shrink-0">
            <h1 className="font-display text-[30px] font-bold leading-none tracking-wide">{title}</h1>
            {lead && <p className="mt-1 font-body text-[16px] italic text-ink/75">{lead}</p>}
          </header>
          {children}
        </div>
      </section>
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-sm bg-[#7a231d]/15 px-3 py-2 font-body text-[14px]">
      {children}
    </p>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-display text-[13px] font-semibold tracking-wide text-ink/80">{label}</span>
      {children}
    </label>
  );
}

/** A searchable list of the countries that are still free. */
export function NationPicker({ choice, onChoose, taken }: { choice: number; onChoose(nation: number): void; taken: ReadonlySet<number> }) {
  const phone = useIsPhone();
  const [query, setQuery] = useState('');
  const sorted = useMemo(
    () => NAMES.map((name, id) => ({ name, id })).filter((n) => seatOf(n.id, taken) === 'free').sort((a, b) => a.name.localeCompare(b.name, 'en')),
    [taken],
  );
  const shown = sorted.filter((n) => n.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="flex shrink-0 flex-col gap-2">
      <label className="flex items-center gap-2 rounded-sm border border-ink/30 bg-parchment-light px-2">
        <Search className="h-4 w-4 text-ink/60" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={PICKER.placeholder}
          aria-label={PICKER.label}
          className="h-11 min-w-0 flex-1 bg-transparent font-body text-[16px] outline-none"
        />
      </label>
      <ul role="listbox" aria-label={PICKER.list} className="overflow-y-auto rounded-sm border border-ink/15 bg-parchment-light/50" style={{ maxHeight: phone ? 'max(22vh, 132px)' : '30vh' }}>
        {shown.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              role="option"
              aria-selected={n.id === choice}
              onClick={() => onChoose(n.id)}
              className={`flex h-11 w-full items-center justify-between px-3 text-left font-body text-[15px] ${n.id === choice ? 'bg-[#7a231d] text-amber-50' : 'hover:bg-ink/10'}`}
            >
              <span>{n.name}</span>
              <span className={`text-[13px] ${n.id === choice ? 'text-amber-50/80' : 'text-ink/55'}`}>{provincesShort(PROVINCES[n.id])}</span>
            </button>
          </li>
        ))}
        {!shown.length && <li className="px-3 py-2 font-body italic text-ink/60">{NO_FREE_COUNTRY}</li>}
      </ul>
    </div>
  );
}
