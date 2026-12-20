// Before the start: the links to hand out, who is in, and (for the creator) the start button.
import { Check, Copy, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, getMatch, startMatch, type LobbyInfo } from '../../net/api';
import { inviteLink, personalLink } from '../../net/routes';
import { ErrorText, LobbyMap, LobbyPanel, nationName, primaryButton } from './LobbyParts';

/** how often the room asks the server who is in */
const POLL_MS = 5000;
/** the server starts no match with fewer players */
const MIN_PLAYERS = 2;

function LinkRow({ label, link, note }: { label: string; link: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(link).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      },
      () => {},
    );
  };
  return (
    <div className="flex flex-col gap-1">
      <span className="font-display text-[13px] font-semibold tracking-wide text-ink/80">{label}</span>
      <div className="flex gap-1">
        <input
          readOnly
          value={link}
          aria-label={label}
          onFocus={(e) => e.currentTarget.select()}
          className="h-11 min-w-0 flex-1 rounded-sm border border-ink/30 bg-parchment-light px-2 font-body text-[14px] outline-none"
        />
        <button type="button" onClick={copy} className="flex h-11 w-11 items-center justify-center rounded-sm border border-ink/40 hover:bg-ink/10" aria-label={`Kopiera ${label.toLowerCase()}`} title="Kopiera">
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        </button>
      </div>
      {note && <p className="font-body text-[13px] italic text-ink/70">{note}</p>}
    </div>
  );
}

export function WaitingRoom({ code, playerKey, onStarted }: { code: string; playerKey: string; onStarted(): void }) {
  const [info, setInfo] = useState<LobbyInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [badKey, setBadKey] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    // one question at a time: a slow answer is not overtaken by the next poll
    let asking = false;
    const load = () => {
      if (asking) return;
      asking = true;
      getMatch(code, playerKey)
        .then(
          (i) => {
            if (!live) return;
            setInfo(i);
            setError(null);
            if (i.status !== 'waiting') onStarted();
          },
          (e) => {
            if (!live) return;
            if (e instanceof ApiError && e.status === 401) setBadKey(true);
            else setError(e instanceof ApiError ? e.message : 'Något gick fel.');
          },
        )
        .finally(() => {
          asking = false;
        });
    };
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [code, playerKey, onStarted]);

  const start = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await startMatch(code, playerKey);
      onStarted();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setBadKey(true);
      else setError(e instanceof ApiError ? e.message : 'Något gick fel. Försök igen.');
      setBusy(false);
    }
  };

  const origin = window.location.origin;
  if (badKey) {
    return (
      <div className="flex h-full flex-col">
        <main className="relative min-h-0 flex-1">
          <LobbyMap choice={null} />
          <LobbyPanel label="Okänd nyckel" title={`Match ${code}`}>
            <ErrorText>Nyckeln i länken hör inte till någon spelare. Kontrollera din personliga länk.</ErrorText>
            <a href="/" className="text-center font-body text-[14px] text-ink/70 underline">
              Till startsidan
            </a>
          </LobbyPanel>
        </main>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <main className="relative min-h-0 flex-1">
        <LobbyMap choice={null} taken={new Set(info?.taken ?? [])} />
        <LobbyPanel label="Väntrum" title={info?.name ?? 'Väntrum'} lead={`Match ${code} · väntar på start`}>
          {error && <ErrorText>{error}</ErrorText>}
          <LinkRow label="Inbjudningslänk" link={inviteLink(origin, code)} note="Skicka den till dina vänner." />
          <LinkRow label="Din personliga länk" link={personalLink(origin, code, playerKey)} note="Spara din personliga länk – den är din nyckel till matchen." />
          <div>
            <h2 className="font-display text-[15px] font-semibold tracking-wide">Spelare</h2>
            {!info ? (
              <p className="font-body italic text-ink/70">Hämtar…</p>
            ) : (
              <ul className="mt-1 divide-y divide-ink/10 rounded-sm border border-ink/15 bg-parchment-light/50">
                {info.players.map((p) => (
                  <li key={p.nation} className="flex justify-between px-3 py-2 font-body text-[15px]">
                    <span>{p.name}</span>
                    <span className="text-ink/70">{nationName(p.nation)}</span>
                  </li>
                ))}
              </ul>
            )}
            {info && (
              <p className="mt-1 font-body text-[13px] italic text-ink/65">
                Tagna länder: {info.taken.map(nationName).join(', ') || 'inga'}. Övriga styrs av datorn.
              </p>
            )}
          </div>
          {info?.creator ? (
            <>
              <button type="button" onClick={start} disabled={busy || info.players.length < MIN_PLAYERS} className={primaryButton}>
                <Play className="h-5 w-5" aria-hidden /> Starta matchen
              </button>
              {info.players.length < MIN_PLAYERS && <p className="font-body text-[14px] italic text-ink/75">Minst två spelare behövs. Skicka inbjudningslänken till en vän.</p>}
            </>
          ) : (
            info && <p className="font-body text-[14px] italic text-ink/75">Väntar på att den som skapade matchen startar den.</p>
          )}
        </LobbyPanel>
      </main>
    </div>
  );
}
