// Logging in or making an account, wherever one is needed: on its own page, or in the middle of creating or joining a game.
import { LogIn, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../../net/api';
import { createAccount, forgotPassword, logIn } from '../../net/account';
import { NameIdeas } from './NameIdeas';
import { playerNames } from './funnyNames';
import { ErrorText, Field, inputClass, primaryButton } from './LobbyParts';
import { PRIVACY_PATH } from '../../net/routes';
import { PRIVACY, privacyShown } from './privacy';
import { ACCOUNT, SENDING_ERROR, SITE } from './text';

type Way = 'create' | 'login' | 'forgot';
const linkButton = 'min-h-11 font-body text-[15px] text-ink/75 underline';

export function AccountForm({ start = 'create', mail, onDone }: { start?: 'create' | 'login'; /** a new password can be sent by email */ mail: boolean; onDone?(): void }) {
  const [way, setWay] = useState<Way>(start);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = (w: Way) => {
    setWay(w);
    setError(null);
    setNote(null);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (way === 'forgot') {
        await forgotPassword(email);
        setNote(ACCOUNT.mailSent);
      } else {
        await (way === 'create' ? createAccount(name, email, password) : logIn(email, password));
        onDone?.();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : SENDING_ERROR);
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-3">
      {way !== 'forgot' && (
        <div className="flex overflow-hidden rounded-sm border border-ink/35" role="tablist" aria-label={ACCOUNT.title}>
          {(['create', 'login'] as const).map((w) => (
            <button key={w} type="button" role="tab" aria-selected={w === way} onClick={() => go(w)} className={`h-11 flex-1 font-display text-[15px] font-semibold ${w === way ? 'chosen' : 'hover:bg-ink/10'}`}>
              {ACCOUNT[w]}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="flex flex-col gap-3">
        {way === 'create' && (
          <>
          <Field label={ACCOUNT.name}>
            <input value={name} onChange={(e) => setName(e.target.value)} minLength={3} maxLength={20} required autoComplete="nickname" className={inputClass} />
          </Field>
          <NameIdeas make={playerNames} chosen={name} onPick={setName} />
          </>
        )}
        <Field label={ACCOUNT.email}>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required autoComplete="email" className={inputClass} />
        </Field>
        {way !== 'forgot' && (
          <Field label={ACCOUNT.password}>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={way === 'create' ? 8 : undefined}
              maxLength={200}
              required
              autoComplete={way === 'create' ? 'new-password' : 'current-password'}
              className={inputClass}
            />
          </Field>
        )}
        {way === 'create' && <p className="-mt-1 font-body text-[14px] text-ink/70">{ACCOUNT.createNote}</p>}
        {way === 'create' && privacyShown() && (
          <p className="-mt-1 font-body text-[14px] text-ink/70">
            {PRIVACY.minAge && `${ACCOUNT.minAge(PRIVACY.minAge)} `}
            <a href={PRIVACY_PATH} target="_blank" rel="noopener" className="underline">{SITE.privacy}</a>
          </p>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        {note && <p role="status" className="rounded-sm bg-good/15 px-3 py-2 font-body text-[15px]">{note}</p>}
        <button type="submit" disabled={busy} className={primaryButton}>
          {way === 'create' ? <UserPlus className="h-5 w-5" aria-hidden /> : <LogIn className="h-5 w-5" aria-hidden />} {way === 'forgot' ? ACCOUNT.send : ACCOUNT[way]}
        </button>
      </form>
      {way === 'login' && mail && <button type="button" onClick={() => go('forgot')} className={linkButton}>{ACCOUNT.forgot}</button>}
      {way === 'forgot' && <button type="button" onClick={() => go('login')} className={linkButton}>{ACCOUNT.backToLogin}</button>}
    </div>
  );
}
