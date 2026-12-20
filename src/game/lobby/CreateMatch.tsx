// A new match on the server: its name, the creator's name and country. Then on to the waiting room.
import { ArrowLeft, Flag } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, createMatch } from '../../net/api';
import { personalLink, storeKey } from '../../net/routes';
import { ErrorText, Field, firstFree, inputClass, LobbyMap, LobbyPanel, NationPicker, nationName, primaryButton, secondaryButton } from './LobbyParts';

const NOBODY: ReadonlySet<number> = new Set();

export function CreateMatch({ onBack }: { onBack(): void }) {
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
      const r = await createMatch(name, playerName, nation);
      storeKey(r.code, r.key);
      window.location.assign(personalLink(window.location.origin, r.code, r.key));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Något gick fel. Försök igen.');
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <main className="relative min-h-0 flex-1">
        <LobbyMap choice={nation} onChoose={setNation} taken={NOBODY} />
        <LobbyPanel label="Ny match" title="Ny match" lead="Skapa en match och bjud in dina vänner. Alla länder utan spelare styrs av datorn.">
          <form onSubmit={submit} className="flex shrink-0 flex-col gap-3">
            <Field label="Matchens namn">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required className={inputClass} placeholder="T.ex. Fredagsligan" />
            </Field>
            <Field label="Ditt namn">
              <input value={playerName} onChange={(e) => setPlayerName(e.target.value)} maxLength={24} required className={inputClass} autoComplete="nickname" />
            </Field>
            <NationPicker choice={nation} onChoose={setNation} taken={NOBODY} />
            {error && <ErrorText>{error}</ErrorText>}
            <button type="submit" disabled={busy} className={primaryButton}>
              <Flag className="h-5 w-5" aria-hidden /> Skapa match som {nationName(nation)}
            </button>
            <button type="button" onClick={onBack} className={secondaryButton}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> Tillbaka
            </button>
          </form>
        </LobbyPanel>
      </main>
    </div>
  );
}
