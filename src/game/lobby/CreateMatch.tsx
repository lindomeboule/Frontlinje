// A new match on the server: its name, the creator's name and country. Then on to the waiting room.
import { ArrowLeft, ArrowRight, Flag } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, createMatch } from '../../net/api';
import { matchDays, PACE_NAMES, PACES, dayLength, paceLabel, PEACE_DAYS, TEAM_SIZES, type Pace, type PeaceDays, type TeamChoice } from '../../match/settings';
import { personalLink, storeKey } from '../../net/routes';
import { layoutOf, type MapId } from '../../world/scenarios';
import { Flag as NationFlag } from '../art/flags';
import { useSession } from '../../net/account';
import { AccountForm } from './AccountForm';
import { gameNames } from './funnyNames';
import { NameIdeas } from './NameIdeas';
import { MapPicker } from './MapPicker';
import { ACCOUNT, mapTitle, CREATE, BACK, SENDING_ERROR } from './text';
import { InfoDot } from '../ui/InfoDot';
import type { InfoKey } from '../ui/infoTexts';
import { ErrorText, Field, firstFree, inputClass, LobbyMap, LobbyPanel, NationPicker, nationName, primaryButton, secondaryButton } from './LobbyParts';

const STEPS = ['Map', 'Country', 'Game'];
const NOBODY: ReadonlySet<number> = new Set();

/** a row of choices, one of them taken */
export function Pick<T extends string | number>({ label, options, value, onChange, note, info }: { label: string; info?: InfoKey; options: { value: T; name: string; detail: string; disabled?: boolean }[]; value: T; onChange(v: T): void; note?: string }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 font-display text-[13px] font-semibold tracking-wide text-ink/80">{label}{info && <InfoDot about={info} />}</legend>
      <div className="flex overflow-hidden rounded-sm border border-ink/35">
        {options.map((o) => (
          <label key={o.value} className={`flex min-h-12 flex-1 cursor-pointer flex-col items-center justify-center border-l border-ink/20 px-1 py-1 text-center leading-tight first:border-l-0 focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-amber-500 ${o.value === value ? 'chosen' : 'hover:bg-ink/10'} ${o.disabled ? 'pointer-events-none opacity-50' : ''}`}>
            <input type="radio" name={label} disabled={o.disabled} className="sr-only" checked={o.value === value} onChange={() => onChange(o.value)} />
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
  const [step, setStep] = useState(0);
  const [pace, setPace] = useState<Pace>('4x');
  const [map, setMap] = useState<MapId>('world');
  const [open, setOpen] = useState<'open' | 'private'>('open');
  const [fair, setFair] = useState<'on' | 'off'>('off');
  const [peace, setPeace] = useState<PeaceDays>(2);
  const [teams, setTeams] = useState<TeamChoice>(0);
  const [name, setName] = useState('');
  const session = useSession(), me = session?.account;
  const [nation, setNation] = useState(() => firstFree(NOBODY));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await createMatch(name, nation, { pace, map, open: open === 'open', fair: fair === 'on', peace, teams });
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
        <LobbyMap map={map} choice={nation} onChoose={setNation} taken={NOBODY} />
        <LobbyPanel label={CREATE.label} title={CREATE.title} lead={CREATE.lead}>
          <ol className="flex shrink-0 overflow-hidden rounded-sm border border-ink/35">
            {STEPS.map((s, i) => (
              <li key={s} className="flex-1 border-l border-ink/20 first:border-l-0">
                <button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)} className={`flex h-11 w-full items-center justify-center gap-1.5 font-display text-[14px] font-semibold ${i === step ? 'chosen' : 'hover:bg-ink/10'}`}>
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[12px] ${i === step ? 'bg-amber-500 text-wood-dark' : 'bg-ink/15'}`}>{i + 1}</span>
                  {s}
                </button>
              </li>
            ))}
          </ol>
          {step === 2 && session && !me && (
            <div className="flex shrink-0 flex-col gap-2">
              <p className="font-body text-[16px]">{ACCOUNT.need}</p>
              <AccountForm mail={session.mail} />
            </div>
          )}
          <form onSubmit={submit} className="flex shrink-0 flex-col gap-3">
            {step === 0 && (
              <MapPicker
                value={map}
                onChange={(m) => {
                  setMap(m);
                  setNation(firstFree(NOBODY, m));
                }}
              />
            )}
            {step === 1 && <NationPicker full map={map} choice={nation} onChoose={setNation} taken={NOBODY} />}
            {step === 2 && me && (
              <>
                <p className="flex items-center gap-3 rounded-sm bg-ink/[0.07] px-3 py-2 font-body text-[16px]">
                  <NationFlag nation={layoutOf(map).flags[nation]} width={36} />
                  <span><b>{nationName(nation, map)}</b><span className="block text-[14px] text-ink/70">{mapTitle(map)} · {ACCOUNT.playingAs} {me.name}</span></span>
                </p>
                <Field label={CREATE.matchName}>
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required className={inputClass} placeholder={CREATE.placeholder} />
                </Field>
                <NameIdeas make={gameNames} chosen={name} onPick={setName} />
                <Pick<Pace> label={CREATE.pace} info="pace" value={pace} onChange={setPace} options={PACE_NAMES.map((p) => ({ value: p, name: paceLabel(p), detail: dayLength(PACES[p]) }))} note={CREATE.paceNote(dayLength(PACES[pace]), matchDays(PACES[pace]))} />
                <Pick<PeaceDays> label={CREATE.peace} info="peace" value={peace} onChange={setPeace} options={PEACE_DAYS.map((d) => ({ value: d, name: d ? CREATE.peaceDays(d) : CREATE.noPeace, detail: d ? dayLength(d * PACES[pace]) : CREATE.noPeaceDetail }))} note={CREATE.peaceNote} />
                <Pick<TeamChoice> label={CREATE.teams} info="teams" value={teams} onChange={setTeams} options={TEAM_SIZES.map((n) => ({ value: n, ...(n ? CREATE.teamsOf(n) : CREATE.noTeams) }))} note={teams ? CREATE.teamsNote(teams) : undefined} />
                <Pick<'open' | 'private'> label={CREATE.who} value={open} onChange={setOpen} options={[{ value: 'open', ...CREATE.openGame }, { value: 'private', ...CREATE.privateGame }]} />
                <Pick<'on' | 'off'> label={CREATE.fair} info="fair" value={fair} onChange={setFair} options={[{ value: 'off', ...CREATE.fairOff }, { value: 'on', ...CREATE.fairOn }]} />
              </>
            )}
            {error && <ErrorText>{error}</ErrorText>}
            {/* two buttons with keys of their own: "Next" must not turn into "Create" under the same click */}
            {step < 2 ? (
              <button key="next" type="button" onClick={() => setStep(step + 1)} className={primaryButton}>
                {step === 0 ? CREATE.next : CREATE.nextAs(nationName(nation, map))} <ArrowRight className="h-5 w-5" aria-hidden />
              </button>
            ) : me && (
              <button key="create" type="submit" disabled={busy} className={primaryButton}>
                <Flag className="h-5 w-5" aria-hidden /> {CREATE.button(nationName(nation, map))}
              </button>
            )}
            {step === 0 ? (
              <a href="/" className={secondaryButton}><ArrowLeft className="h-4 w-4" aria-hidden /> {BACK}</a>
            ) : (
              <button type="button" onClick={() => setStep(step - 1)} className={secondaryButton}><ArrowLeft className="h-4 w-4" aria-hidden /> {BACK}</button>
            )}
          </form>
        </LobbyPanel>
      </main>
    </div>
  );
}
