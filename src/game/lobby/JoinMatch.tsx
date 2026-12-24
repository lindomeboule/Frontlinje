// The page of a game: first its terms, then a free country to join it with.
import { ArrowLeft, ArrowRight, LogIn, Play } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { joinOpen } from '../../match/joinWindow';
import { ApiError, getMatch, joinMatch, type LobbyInfo } from '../../net/api';
import { STEPS_PER_DAY } from '../../sim/balance';
import type { Team } from '../../sim/types';
import { Pick } from './CreateMatch';
import { loadKey, personalLink, storeKey } from '../../net/routes';
import { useSession } from '../../net/account';
import { AccountForm } from './AccountForm';
import { GameTerms } from './GameTerms';
import { worldPicture } from './worldPicture';
import { ACCOUNT, BACK, mapTitle, CLOSED_TEXT, FULL_TEXT, JOIN, LOAD_ERROR, playPath, SENDING_ERROR, TO_START } from './text';
import { ErrorText, firstFree, LobbyMap, LobbyPanel, NationPicker, nationName, primaryButton, secondaryButton } from './LobbyParts';

export function JoinMatch({ code }: { code: string }) {
  const [info, setInfo] = useState<LobbyInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const session = useSession(), me = session?.account;
  const [nation, setNation] = useState<number | null>(null);
  const [side, setSide] = useState<Team | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** the terms have been read: now a country */
  const [choosing, setChoosing] = useState(false);
  const mine = useMemo(() => loadKey(code), [code]);

  useEffect(() => {
    let live = true;
    getMatch(code, null)
      .then((i) => live && setInfo(i))
      .catch((e) => live && setLoadError(e instanceof ApiError ? e.message : LOAD_ERROR));
    return () => {
      live = false;
    };
  }, [code]);

  const taken = useMemo(() => new Set(info?.taken ?? []), [info]);
  const choice = nation !== null && !taken.has(nation) ? nation : firstFree(taken, info?.map);
  const room = (t: Team): number => (info?.teams ?? 0) - (info?.players.filter((p) => p.team === t).length ?? 0);
  const team: Team | undefined = !info?.teams ? undefined : side && room(side) > 0 ? side : room(2) >= room(1) ? 2 : 1;
  const full = !!info && info.players.length >= info.maxPlayers;
  const closed = !!info && (full || !joinOpen(info.status, info.day * STEPS_PER_DAY));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await joinMatch(code, choice, team);
      storeKey(code, r.key);
      window.location.assign(personalLink(window.location.origin, code, r.key));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : SENDING_ERROR);
      setBusy(false);
      // someone may just have taken the country
      getMatch(code, null).then(setInfo, () => {});
    }
  };

  return (
    <div className="flex h-full flex-col">
      <main className="relative min-h-0 flex-1">
        <LobbyMap map={info?.map} choice={info && choosing ? choice : null} onChoose={closed || !choosing ? undefined : setNation} taken={taken} />
        <LobbyPanel label={JOIN.label} title={info ? info.name : JOIN.title} lead={info ? `${mapTitle(info.map)} · match ${code}` : `Match ${code}`}>
          {loadError && <ErrorText>{loadError}</ErrorText>}
          {!info && !loadError && <p className="font-body italic text-ink/70">{JOIN.fetching}</p>}
          {mine && (
            <a href={playPath(code)} className={secondaryButton}>
              <Play className="h-4 w-4" aria-hidden /> {JOIN.already}
            </a>
          )}
          {info && closed && <ErrorText>{full ? FULL_TEXT : CLOSED_TEXT}</ErrorText>}
          {info && !choosing && (
            <section aria-label={JOIN.terms} className="flex shrink-0 flex-col gap-3">
              <img src={worldPicture(640, 170, undefined, info.map)} alt="" className="block h-[84px] w-full rounded-sm border border-ink/30 object-cover" />
              <GameTerms game={info} />
              {info.players.length > 0 && <p className="font-body text-[14px] text-ink/75">{JOIN.inMatch(info.players.map((p) => ({ name: p.name, nation: nationName(p.nation, info.map) })))}</p>}
              {!closed && !mine && (
                <button type="button" onClick={() => setChoosing(true)} className={primaryButton}>
                  {JOIN.choose} <ArrowRight className="h-5 w-5" aria-hidden />
                </button>
              )}
            </section>
          )}
          {info && choosing && !closed && session && !me && (
            <div className="flex shrink-0 flex-col gap-2">
              <p className="font-body text-[16px]">{ACCOUNT.need}</p>
              <AccountForm mail={session.mail} />
            </div>
          )}
          {info && choosing && !closed && me && (
            <form onSubmit={submit} className="flex shrink-0 flex-col gap-3">
              <p className="font-body text-[15px]">{ACCOUNT.playingAs} <b>{me.name}</b></p>
              {team && <Pick<Team> label={JOIN.team} value={team} onChange={setSide} options={([1, 2] as const).map((t) => ({ value: t, name: `Team ${t}`, detail: info.players.filter((p) => p.team === t).map((p) => p.name).join(', ') || JOIN.teamPlaces(room(t)), disabled: room(t) <= 0 }))} />}
              <NationPicker map={info.map} choice={choice} onChoose={setNation} taken={taken} />
              {error && <ErrorText>{error}</ErrorText>}
              <button type="submit" disabled={busy} className={primaryButton}>
                <LogIn className="h-5 w-5" aria-hidden /> {JOIN.button(nationName(choice, info.map))}
              </button>
            </form>
          )}
          {choosing && (
            <button type="button" onClick={() => setChoosing(false)} className={secondaryButton}><ArrowLeft className="h-4 w-4" aria-hidden /> {BACK}</button>
          )}
          <a href="/" className="flex min-h-11 items-center justify-center font-body text-[14px] text-ink/70 underline">
            {TO_START}
          </a>
        </LobbyPanel>
      </main>
    </div>
  );
}
