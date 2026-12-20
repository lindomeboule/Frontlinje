// The invite page: a friend picks a name and a free country and joins the match.
import { LogIn, Play } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { joinOpen } from '../../match/joinWindow';
import { ApiError, getMatch, joinMatch, type LobbyInfo } from '../../net/api';
import { STEPS_PER_DAY } from '../../sim/balance';
import { loadKey, personalLink, storeKey } from '../../net/routes';
import { ErrorText, Field, firstFree, inputClass, LobbyMap, LobbyPanel, NationPicker, nationName, primaryButton, secondaryButton } from './LobbyParts';

const CLOSED = 'Matchen tar inte emot fler spelare.';

export function JoinMatch({ code }: { code: string }) {
  const [info, setInfo] = useState<LobbyInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState('');
  const [nation, setNation] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = useMemo(() => loadKey(code), [code]);

  useEffect(() => {
    let live = true;
    getMatch(code, null)
      .then((i) => live && setInfo(i))
      .catch((e) => live && setLoadError(e instanceof ApiError ? e.message : 'Något gick fel.'));
    return () => {
      live = false;
    };
  }, [code]);

  const taken = useMemo(() => new Set(info?.taken ?? []), [info]);
  const choice = nation !== null && !taken.has(nation) ? nation : firstFree(taken);
  const closed = !!info && !joinOpen(info.status, info.day * STEPS_PER_DAY);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await joinMatch(code, playerName, choice);
      storeKey(code, r.key);
      window.location.assign(personalLink(window.location.origin, code, r.key));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Något gick fel. Försök igen.');
      setBusy(false);
      // someone may just have taken the country
      getMatch(code, null).then(setInfo, () => {});
    }
  };

  return (
    <div className="flex h-full flex-col">
      <main className="relative min-h-0 flex-1">
        <LobbyMap choice={info ? choice : null} onChoose={closed ? undefined : setNation} taken={taken} />
        <LobbyPanel label="Gå med i match" title={info ? info.name : 'Gå med'} lead={info ? `Du är inbjuden till matchen ${info.name} (${code}).` : `Match ${code}`}>
          {loadError && <ErrorText>{loadError}</ErrorText>}
          {!info && !loadError && <p className="font-body italic text-ink/70">Hämtar matchen…</p>}
          {mine && (
            <a href={`/m/${code}/spela`} className={secondaryButton}>
              <Play className="h-4 w-4" aria-hidden /> Du är redan med – fortsätt spela
            </a>
          )}
          {info && closed && <ErrorText>{CLOSED}</ErrorText>}
          {info && !closed && (
            <form onSubmit={submit} className="flex shrink-0 flex-col gap-3">
              {info.players.length > 0 && (
                <p className="font-body text-[14px] text-ink/75">
                  Med i matchen: {info.players.map((p) => `${p.name} (${nationName(p.nation)})`).join(', ')}
                </p>
              )}
              <Field label="Ditt namn">
                <input value={playerName} onChange={(e) => setPlayerName(e.target.value)} maxLength={24} required className={inputClass} autoComplete="nickname" />
              </Field>
              <NationPicker choice={choice} onChoose={setNation} taken={taken} />
              {error && <ErrorText>{error}</ErrorText>}
              <button type="submit" disabled={busy} className={primaryButton}>
                <LogIn className="h-5 w-5" aria-hidden /> Gå med som {nationName(choice)}
              </button>
            </form>
          )}
          <a href="/" className="text-center font-body text-[14px] text-ink/70 underline">
            Till startsidan
          </a>
        </LobbyPanel>
      </main>
    </div>
  );
}
