// The search in a game: a magnifying glass that opens a field; choosing a country or a town takes the map there.
import { Search, X } from 'lucide-react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import type { NationView } from '../../sim';
import { layoutOf } from '../../world/scenarios';
import { Flag } from '../art/flags';
import { findOnMap, type Found } from '../mapSearch';

export const FIND = 'Find a country or town';
const NOTHING = 'No country or town goes by that name.';

export function SearchButton({ open, onClick }: { open: boolean; onClick(): void }) {
  return (
    <button type="button" onClick={onClick} aria-label={FIND} title={FIND} aria-expanded={open} className={`flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light ${open ? 'text-amber-400' : 'text-amber-100/90'}`}>
      <Search className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>Find</span>
    </button>
  );
}

export function MapSearch({ view, onFind, onClose, start = '' }: { view: NationView; onFind(place: Found): void; onClose(): void; /** what the field holds at first */ start?: string }) {
  const [query, setQuery] = useState(start);
  const [at, setAt] = useState(0);
  const found = useMemo(() => findOnMap(view, query), [view, query]);
  const flags = layoutOf(view.map).flags, on = Math.min(at, found.length - 1);
  const go = (f: Found | undefined) => {
    if (!f) return;
    onFind(f);
    onClose();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'Enter') go(found[on]);
    else if (e.key === 'ArrowDown') setAt(Math.min(on + 1, found.length - 1));
    else if (e.key === 'ArrowUp') setAt(Math.max(on - 1, 0));
    else return;
    e.preventDefault(); // the game's own Escape lets go of what is selected
  };
  return (
    <section role="search" aria-label={FIND} className="parchment pointer-events-auto flex w-full flex-col rounded-sm border border-amber-600/60 p-2 text-ink shadow-[0_8px_28px_rgba(0,0,0,0.5)]">
      <div className="flex items-center gap-1">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-sm border border-ink/30 bg-parchment-light px-2">
          <Search className="h-4 w-4 shrink-0 text-ink/60" aria-hidden />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
            onKeyDown={onKey}
            placeholder={`${FIND}…`}
            aria-label={FIND}
            autoComplete="off"
            className="h-11 min-w-0 flex-1 bg-transparent font-body text-[16px] outline-none"
          />
        </label>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-ink/10">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {found.length > 0 && (
        <ul className="mt-1 max-h-[45vh] overflow-y-auto">
          {found.map((f, i) => (
            <li key={`${f.kind}${f.province}`}>
              <button type="button" onClick={() => go(f)} aria-current={i === on ? 'true' : undefined} className={`flex min-h-11 w-full items-center gap-3 rounded-sm px-2 text-left font-body ${i === on ? 'chosen' : 'hover:bg-ink/10'}`}>
                <Flag nation={flags[f.nation]} own={view.nations[f.nation].flag} width={30} />
                <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{f.name}</span>
                <span className="max-w-[45%] shrink-0 truncate text-[14px] opacity-75">{f.kind === 'country' ? 'Country' : view.nations[f.nation].name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!found.length && query.trim() !== '' && <p className="px-2 py-2 font-body text-[15px] italic text-ink/70">{NOTHING}</p>}
    </section>
  );
}
