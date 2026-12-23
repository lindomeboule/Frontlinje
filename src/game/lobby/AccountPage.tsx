// The account's own page: logging in, who is signed in, a new password from the link in an email, and removing the account.
import { LogOut } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { logOut, removeAccount, resetPassword, useSession } from '../../net/account';
import { ApiError } from '../../net/api';
import { AccountForm } from './AccountForm';
import { FinishedGames } from './FinishedGames';
import { LookEditor } from './LookEditor';
import { Membership } from './Membership';
import { ErrorText, Field, inputClass, primaryButton, secondaryButton } from './LobbyParts';
import { Sheet, SitePage } from './SitePage';
import { ACCOUNT, SENDING_ERROR } from './text';

/** one password and a button: for a new password, and for removing the account */
function PasswordForm({ label, button, isNew, action }: { label: string; button: string; isNew: boolean; action(password: string): Promise<unknown> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action(password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : SENDING_ERROR);
    }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label={label}>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={isNew ? 8 : undefined} maxLength={200} required autoComplete={isNew ? 'new-password' : 'current-password'} className={inputClass} />
      </Field>
      {error && <ErrorText>{error}</ErrorText>}
      <button type="submit" disabled={busy} className={isNew ? primaryButton : secondaryButton}>{button}</button>
    </form>
  );
}

export function AccountPage({ resetToken }: { resetToken: string | null }) {
  const session = useSession(), me = session?.account;
  const [token, setToken] = useState(resetToken);
  const done = () => {
    // the used key leaves the address
    window.history.replaceState(null, '', '/account');
    setToken(null);
  };
  return (
    <SitePage here="account">
      <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4">
        {token ? (
          <Sheet title={ACCOUNT.newPasswordTitle}>
            <PasswordForm isNew label={ACCOUNT.newPassword} button={ACCOUNT.savePassword} action={(p) => resetPassword(token, p).then(done)} />
          </Sheet>
        ) : !session ? null : !me ? (
          <Sheet title={ACCOUNT.title}>
            <AccountForm start="login" mail={session.mail} onDone={() => window.location.assign('/')} />
          </Sheet>
        ) : (
          <>
          <Sheet title={me.name}>
            <p className="font-body text-[16px]">{me.email}</p>
            <button type="button" onClick={() => void logOut()} className={secondaryButton}><LogOut className="h-4 w-4" aria-hidden /> {ACCOUNT.logout}</button>
            <details className="rounded-sm border border-ink/20 px-3 py-2 font-body text-[15px]">
              <summary className="min-h-8 cursor-pointer font-semibold">{ACCOUNT.remove}</summary>
              <p className="py-2">{ACCOUNT.removeNote}</p>
              <PasswordForm isNew={false} label={ACCOUNT.password} button={ACCOUNT.removeButton} action={removeAccount} />
            </details>
          </Sheet>
          <FinishedGames tier={me.tier} />
          <LookEditor look={me.look} tier={me.tier} />
          <Membership standing={me} />
          </>
        )}
      </div>
    </SitePage>
  );
}
