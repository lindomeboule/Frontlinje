// Before the start: the links to hand out, who is in, and (for the creator) the start button.
import { Check, Copy, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, getMatch, startMatch, type LobbyInfo } from '../../net/api';
import { playersToStart } from '../../match/settings';
import { inviteLink } from '../../net/routes';
import { useSession } from '../../net/account';
import { mapTitle, paceTag, NEED_TEAMS, NEED_TWO, SENDING_ERROR, LOAD_ERROR, TO_START, takenText, WAITING } from './text';
import { Flag } from '../art/flags';
import { layoutOf } from '../../world/scenarios';
import { ErrorText, LobbyMap, LobbyPanel, nationName, primaryButton } from './LobbyParts';
import { GameTerms } from './GameTerms';

/** how often the room asks the server who is in */
const POLL_MS = 5000;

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
        <button type="button" onClick={copy} className="flex h-11 w-11 items-center justify-center rounded-sm border border-ink/40 hover:bg-ink/10" aria-label={WAITING.copyLabel(label)} title={WAITING.copy}>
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
  const me = useSession()?.account;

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
            else setError(e instanceof ApiError ? e.message : LOAD_ERROR);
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
      else setError(e instanceof ApiError ? e.message : SENDING_ERROR);
      setBusy(false);
    }
  };

  const origin = window.location.origin;
  if (badKey) {
    return (
      <div className="flex h-full flex-col">
        <main className="relative min-h-0 flex-1">
          <LobbyMap choice={null} />
          <LobbyPanel label={WAITING.badKeyLabel} title={`Match ${code}`}>
            <ErrorText>{WAITING.badKey}</ErrorText>
            <a href="/" className="flex min-h-11 items-center justify-center font-body text-[14px] text-ink/70 underline">
              {TO_START}
            </a>
          </LobbyPanel>
        </main>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <main className="relative min-h-0 flex-1">
        <LobbyMap map={info?.map} choice={null} taken={new Set(info?.taken ?? [])} />
        <LobbyPanel label={WAITING.label} title={info?.name ?? WAITING.title} lead={WAITING.lead(code)}>
          {error && <ErrorText>{error}</ErrorText>}
          {info && (
            <details className="shrink-0 rounded-sm border border-ink/20 px-3 py-2 font-body text-[15px]">
              <summary className="min-h-7 cursor-pointer"><b>{WAITING.terms}</b> · {mapTitle(info.map)} · {paceTag(info.dayMs)}</summary>
              <div className="pt-2"><GameTerms game={info} /></div>
            </details>
          )}
          <LinkRow label={WAITING.inviteLink} link={inviteLink(origin, code, me?.invite)} note={WAITING.inviteNote} />
          <div>
            <h2 className="font-display text-[15px] font-semibold tracking-wide">{WAITING.players}</h2>
            {!info ? (
              <p className="font-body italic text-ink/70">{WAITING.fetching}</p>
            ) : (
              <ul className="mt-1 divide-y divide-ink/10 rounded-sm border border-ink/15 bg-parchment-light/50">
                {[...info.players].sort((a, b) => (a.team ?? 0) - (b.team ?? 0)).map((p) => (
                  <li key={p.nation} className="flex justify-between px-3 py-2 font-body text-[15px]">
                    <span>{p.name}{p.team && <span className="text-ink/65"> · team {p.team}</span>}</span>
                    <span className="flex items-center gap-2 text-ink/70">{nationName(p.nation, info.map)} <Flag nation={layoutOf(info.map).flags[p.nation]} width={27} /></span>
                  </li>
                ))}
              </ul>
            )}
            {info && (
              <p className="mt-1 font-body text-[13px] italic text-ink/65">
                {takenText(info.taken.map((n) => nationName(n, info.map)))}
              </p>
            )}
          </div>
          {info?.creator ? (
            <>
              <button type="button" onClick={start} disabled={busy || info.players.length < playersToStart(info.open, info.teams)} className={primaryButton}>
                <Play className="h-5 w-5" aria-hidden /> {WAITING.start}
              </button>
              {info.players.length < playersToStart(info.open, info.teams) && <p className="font-body text-[14px] italic text-ink/75">{info.teams ? NEED_TEAMS : NEED_TWO}</p>}
              {info.open && !info.teams && <p className="font-body text-[14px] italic text-ink/75">{WAITING.openNote}</p>}
            </>
          ) : (
            info && <p className="font-body text-[14px] italic text-ink/75">{info.startsBy ? WAITING.startsBy(info.startsBy, info.players.length, Date.now()) : WAITING.waitForCreator}</p>
          )}
        </LobbyPanel>
      </main>
    </div>
  );
}
