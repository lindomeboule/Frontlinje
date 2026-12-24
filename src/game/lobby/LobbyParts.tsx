// Shared pieces of the lobby screens: the paper panel over the map, a nation picker and inputs.
import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { colorNations } from '../../sim';
import { seatOf } from '../../world/seats';
import { layoutOf, leadOf, OUTSIDE_COLOR, startOwners, worldOf, type MapId } from '../../world/scenarios';
import { Flag } from '../art/flags';
import { CountryShape } from './CountryShape';
import { useIsPhone } from '../mobile/useIsPhone';
import { COMPUTER_ONLY, KEPT_FOR_COMPUTER, provincesToChoose } from '../screenText';
import { WorldMap } from '../WorldMap';
import { ALREADY_TAKEN, NO_FREE_COUNTRY, PICKER, UNKNOWN_COUNTRY } from './text';

const NOBODY: ReadonlySet<number> = new Set();

export const nationName = (id: number, map?: MapId): string => layoutOf(map).names[id] ?? UNKNOWN_COUNTRY;

/** the countries a person can take now, by name */
const freeOn = (taken: ReadonlySet<number>, map?: MapId): { name: string; id: number }[] =>
  layoutOf(map).nations.map((id) => ({ name: nationName(id, map), id })).filter((n) => seatOf(n.id, taken, map) === 'free').sort((a, b) => a.name.localeCompare(b.name, 'en'));

/** the map's own first country if it is free, else the first free nation by name */
export function firstFree(taken: ReadonlySet<number>, map?: MapId): number {
  const lead = leadOf(map);
  if (seatOf(lead, taken, map) === 'free') return lead;
  const free = freeOn(taken, map);
  return free[0]?.id ?? lead;
}

export const inputClass = 'h-11 w-full rounded-sm border border-ink/30 bg-parchment-light px-2 font-body text-[16px] outline-none focus-visible:border-ink/70';
export const primaryButton =
  'flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-sm seal px-3 py-2 text-center font-display text-[16px] font-semibold tracking-wide text-amber-50 disabled:cursor-default disabled:opacity-60';
export const secondaryButton =
  'flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-sm border border-ink/40 px-3 py-2 font-display text-[14px] font-semibold tracking-wide hover:bg-ink/10 disabled:opacity-60';

/** The world map behind a lobby screen; clicking a free country picks it. */
export function LobbyMap({ choice, onChoose, taken, map }: { choice: number | null; onChoose?(nation: number): void; taken?: ReadonlySet<number>; map?: MapId }) {
  const layout = layoutOf(map), owners = useMemo(() => startOwners(map), [map]);
  const colors = useMemo(() => colorNations(worldOf(map), layout.owners).map((c, n) => (layout.sizes[n] ? c : OUTSIDE_COLOR)), [layout]);
  const [focus, setFocus] = useState(0);
  const phone = useIsPhone();
  return (
    <WorldMap
      touch={phone}
      map={map}
      world={worldOf(map)}
      owners={owners}
      colors={colors}
      player={choice}
      selectedNation={choice}
      selectedProvince={null}
      onSelect={(p) => {
        if (p === null || !onChoose) return;
        const n = owners[p];
        if (seatOf(n, taken ?? NOBODY, map) !== 'free') return;
        onChoose(n);
        setFocus((f) => f + 1);
      }}
      focusPlayer={focus}
      describe={(p) => {
        if (owners[p] === layout.nowhere) return undefined;
        const seat = seatOf(owners[p], taken ?? NOBODY, map);
        if (seat === 'taken') return ALREADY_TAKEN;
        if (!onChoose) return undefined;
        return seat === 'computer' ? COMPUTER_ONLY : seat === 'kept' ? KEPT_FOR_COMPUTER : provincesToChoose(layout.sizes[owners[p]]);
      }}
    />
  );
}

/** The wooden frame with paper that every lobby screen sits in, like the start screen. */
export function LobbyPanel({ label, title, lead, children }: { label: string; title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center p-3 sm:p-6">
      <section aria-label={label} className="wood-frame pointer-events-auto flex max-h-full w-[min(94vw,440px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="paper flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-[2px] border border-amber-600/40 p-4 text-ink">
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
    <p role="alert" className="rounded-sm bg-bad/15 px-3 py-2 font-body text-[14px]">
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

/** A searchable list of the countries that are still free, each with its outline and flag. */
export function NationPicker({ choice, onChoose, taken, map, full = false, folded = false }: { /** the chosen country stands alone on a desktop too */ folded?: boolean; /** the list is all there is on the screen: it is open on a phone too */ full?: boolean; choice: number; onChoose(nation: number): void; taken: ReadonlySet<number>; map?: MapId }) {
  const phone = useIsPhone();
  // on a phone the chosen country stands alone until another is wanted: a list in a list is hard to scroll
  const [open, setOpen] = useState(full), closed = (phone || folded) && !full && !open;
  const list = useRef<HTMLUListElement>(null), whole = useRef<HTMLDivElement>(null);
  // opened by hand: the list is drawn into sight
  useEffect(() => {
    if (open && !full) whole.current?.scrollIntoView({ block: 'end' });
  }, [open, full]);
  // the country already chosen is in view when the list opens
  useEffect(() => {
    const ul = list.current, on = ul?.querySelector<HTMLElement>('[aria-selected=true]');
    if (ul && on) ul.scrollTop = on.offsetTop - ul.offsetTop - ul.clientHeight / 2 + on.clientHeight / 2;
  }, [map, closed]);
  const [query, setQuery] = useState('');
  const sorted = useMemo(() => freeOn(taken, map), [taken, map]);
  const { flags, sizes } = layoutOf(map), colors = useMemo(() => colorNations(worldOf(map), layoutOf(map).owners), [map]);
  const shown = sorted.filter((n) => n.name.toLowerCase().includes(query.trim().toLowerCase()));
  const mine = sorted.find((n) => n.id === choice);
  if (closed && mine)
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex w-full shrink-0 items-center gap-3 rounded-sm border-2 border-[#c98f2b] bg-wood p-1.5 text-left font-body text-amber-50">
        <span className="shrink-0 max-[359px]:hidden"><CountryShape nation={mine.id} map={map} color={colors[mine.id]} /></span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[17px] font-semibold">{mine.name}</span>
          <span className="text-[14px] text-amber-50/80">{sizes[mine.id]} provinces</span>
        </span>
        <Flag nation={flags[mine.id]} width={36} />
        <span className="flex h-11 shrink-0 items-center rounded-sm border border-amber-500/50 px-2.5 text-[15px] font-semibold">Change</span>
      </button>
    );
  return (
    <div ref={whole} className="flex shrink-0 flex-col gap-2">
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
      <ul ref={list} role="listbox" aria-label={PICKER.list} className="space-y-1.5 overflow-y-auto pr-1" style={{ maxHeight: phone ? '50vh' : '44vh' }}>
        {shown.map((n) => {
          const on = n.id === choice;
          return (
            <li key={n.id}>
              <button
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => { onChoose(n.id); setQuery(''); if (!full) setOpen(false); }}
                className={`flex w-full items-center gap-3 rounded-sm border-2 p-1.5 text-left font-body ${on ? 'border-[#c98f2b] bg-wood text-amber-50' : 'border-ink/15 bg-parchment-light/70 hover:border-ink/45'}`}
              >
                <CountryShape nation={n.id} map={map} color={colors[n.id]} />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[17px] font-semibold">{n.name}</span>
                  <span className={`text-[14px] ${on ? 'text-amber-50/80' : 'text-ink/65'}`}>{sizes[n.id]} provinces</span>
                </span>
                <Flag nation={flags[n.id]} width={36} className="mr-1" />
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-3 py-2 font-body italic text-ink/60">{NO_FREE_COUNTRY}</li>}
      </ul>
    </div>
  );
}
