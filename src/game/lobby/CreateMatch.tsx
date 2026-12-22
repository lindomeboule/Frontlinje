// A new match on the server: its name, the creator's name and country. Then on to the waiting room.
import { ArrowLeft, Flag } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, createMatch } from '../../net/api';
import { matchDays, PACE_NAMES, PACES, SIZES, dayLength, type Pace } from '../../match/settings';
import { personalLink, storeKey } from '../../net/routes';
import { CREATE, BACK, SENDING_ERROR, YOUR_NAME } from './text';
import { ErrorText, Field, firstFree, inputClass, LobbyMap, LobbyPanel, NationPicker, nationName, primaryButton, secondaryButton } from './LobbyParts';

const NOBODY: ReadonlySet<number> = new Set();

/** a row of choices, one of them taken */
function Pick<T extends string | number>({ label, options, value, onChange, note }: { label: string; options: { value: T; name: string; detail: string }[]; value: T; onChange(v: T): void; note?: string }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 font-display text-[13px] font-semibold tracking-wide text-ink/80">{label}</legend>
      <div className="flex overflow-hidden rounded-sm border border-ink/35">
        {options.map((o) => (
          <label key={o.value} className={`flex min-h-12 flex-1 cursor-pointer flex-col items-center justify-center border-l border-ink/20 px-1 py-1 text-center leading-tight first:border-l-0 focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-amber-500 ${o.value === value ? 'bg-wood text-amber-50' : 'hover:bg-ink/10'}`}>
            <input type="radio" name={label} className="sr-only" checked={o.value === value} onChange={() => onChange(o.value)} />
            <span className="font-display text-[15px] font-semibold">{o.name}</span>
            <span className="font-body text-[13px] opacity-80">{o.detail}</span>
          </label>
        ))}
      </div>
      {note && <p className="font-body text-[13px] italic text-ink/70">{note}</p>}
    </fieldset>
  );
}

export function CreateMatch() {
  const [pace, setPace] = useState<Pace>('normal');
  const [maxPlayers, setMaxPlayers] = useState<number>(30);
  const [open, setOpen] = useState<'open' | 'private'>('open');
  const [name, setName] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [nation, setNation] = useState(() => firstFree(NOBODY));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await createMatch(name, playerName, nation, { pace, maxPlayers, open: open === 'open' });
      storeKey(r.code, r.key);
      window.location.assign(personalLink(window.location.origin, r.code, r.key));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : SENDING_ERROR);
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <main className="relative min-h-0 flex-1">
        <LobbyMap choice={nation} onChoose={setNation} taken={NOBODY} />
        <LobbyPanel label={CREATE.label} title={CREATE.title} lead={CREATE.lead}>
          <form onSubmit={submit} className="flex shrink-0 flex-col gap-3">
            <Field label={CREATE.matchName}>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required className={inputClass} placeholder={CREATE.placeholder} />
            </Field>
            <Field label={YOUR_NAME}>
              <input value={playerName} onChange={(e) => setPlayerName(e.target.value)} maxLength={24} required className={inputClass} autoComplete="nickname" />
            </Field>
            <Pick<Pace> label={CREATE.pace} value={pace} onChange={setPace} options={PACE_NAMES.map((p) => ({ value: p, name: CREATE.paceName[p], detail: CREATE.dayIs(dayLength(PACES[p])) }))} note={CREATE.paceNote(matchDays(PACES[pace]))} />
            <Pick<number> label={CREATE.size} value={maxPlayers} onChange={setMaxPlayers} options={SIZES.map((n, i) => ({ value: n, name: CREATE.sizeName[i], detail: CREATE.upTo(n) }))} />
            <Pick<'open' | 'private'> label={CREATE.who} value={open} onChange={setOpen} options={[{ value: 'open', ...CREATE.openGame }, { value: 'private', ...CREATE.privateGame }]} />
            <p className="-mb-1 font-display text-[13px] font-semibold tracking-wide text-ink/80">{CREATE.country(nationName(nation))}</p>
            <NationPicker choice={nation} onChoose={setNation} taken={NOBODY} />
            {error && <ErrorText>{error}</ErrorText>}
            <button type="submit" disabled={busy} className={primaryButton}>
              <Flag className="h-5 w-5" aria-hidden /> {CREATE.button(nationName(nation))}
            </button>
            <a href="/" className={secondaryButton}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> {BACK}
            </a>
          </form>
        </LobbyPanel>
      </main>
    </div>
  );
}
