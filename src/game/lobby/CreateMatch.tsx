// A new match on the server: its name, the creator's name and country. Then on to the waiting room.
import { ArrowLeft, Flag } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, createMatch } from '../../net/api';
import { personalLink, storeKey } from '../../net/routes';
import { CREATE, BACK, SENDING_ERROR, YOUR_NAME } from './text';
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
            <NationPicker choice={nation} onChoose={setNation} taken={NOBODY} />
            {error && <ErrorText>{error}</ErrorText>}
            <button type="submit" disabled={busy} className={primaryButton}>
              <Flag className="h-5 w-5" aria-hidden /> {CREATE.button(nationName(nation))}
            </button>
            <button type="button" onClick={onBack} className={secondaryButton}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> {BACK}
            </button>
          </form>
        </LobbyPanel>
      </main>
    </div>
  );
}
