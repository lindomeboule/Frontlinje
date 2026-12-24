// What the pages outside a game share: the bar with the ways to go, and a sheet of paper over a still map.
import { Bot, CircleHelp, CircleUser, Crown, List as ListIcon, Plus } from 'lucide-react';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useSession } from '../../net/account';
import { ACCOUNT_PATH, CREATE_PATH, HELP_PATH, PRIVACY_PATH, SOLO_PATH } from '../../net/routes';
import { privacyShown } from './privacy';
import { ACCOUNT, SITE } from './text';
import { openTellUs, TELL_US } from '../ui/TellUs';
import { worldPicture } from './worldPicture';

const PLACES = [
  { id: 'games', href: '/', name: SITE.games, Icon: ListIcon },
  { id: 'new', href: CREATE_PATH, name: SITE.create, Icon: Plus },
  { id: 'solo', href: SOLO_PATH, name: SITE.solo, Icon: Bot },
  { id: 'help', href: HELP_PATH, name: SITE.help, Icon: CircleHelp },
] as const;

const TITLE = { games: null, help: SITE.help, account: ACCOUNT.title, privacy: SITE.privacy, feedback: 'Messages' };

export function SitePage({ here, children }: { here: keyof typeof TITLE; children: ReactNode }) {
  const session = useSession();
  const map = useMemo(() => worldPicture(1600, 900), []);
  useEffect(() => {
    document.title = TITLE[here] ? `${TITLE[here]} – Frontlinje` : 'Frontlinje';
  }, [here]);
  return (
    <div className="flex h-full flex-col bg-cover bg-center" style={{ backgroundImage: map ? `linear-gradient(rgba(15,28,38,.35), rgba(15,28,38,.55)), url(${map})` : undefined }}>
      <header className="wood-bar z-10 shrink-0 border-b border-amber-600/50 text-amber-50">
        <div className="relative mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-6 px-3 sm:px-5">
          <a href="/" className="flex h-12 items-center gap-2 font-display text-[22px] font-bold tracking-[0.12em] text-amber-100 sm:h-14">
            <Crown className="h-6 w-6 text-amber-400" aria-hidden /> Frontlinje
          </a>
          {session && (
            <a href={ACCOUNT_PATH} aria-current={here === 'account' ? 'page' : undefined} className="absolute right-3 top-0 flex h-12 max-w-[45%] items-center gap-2 font-display text-[15px] font-semibold text-amber-100 hover:text-amber-300 sm:right-5 sm:h-14">
              <CircleUser className="h-5 w-5 shrink-0 text-amber-400" aria-hidden /> <span className="truncate">{session.account?.name ?? ACCOUNT.login}</span>
            </a>
          )}
          <nav aria-label={SITE.nav} className="-mx-1 flex w-full sm:mx-0 sm:w-auto">
            {PLACES.map(({ id, href, name, Icon }) => (
              <a
                key={id}
                href={href}
                aria-current={id === here ? 'page' : undefined}
                className={`flex h-12 flex-1 flex-col items-center justify-center gap-x-2 border-b-[3px] px-1 font-display text-[13px] font-semibold tracking-wide sm:h-14 sm:flex-none sm:flex-row sm:px-4 sm:text-[15px] ${id === here ? 'border-amber-400 text-amber-200' : 'border-transparent hover:bg-white/10'}`}
              >
                <Icon className="h-4 w-4" aria-hidden /> {name}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-4 p-3 sm:p-5">{children}</div>
        {here !== 'feedback' && (
          <footer className="pb-3 text-center font-body text-[15px]">
            <button type="button" onClick={openTellUs} className="inline-flex min-h-11 items-center px-3 text-amber-50 underline [text-shadow:0_1px_3px_#000]">{TELL_US}</button>
            {privacyShown() && here !== 'privacy' && <a href={PRIVACY_PATH} className="inline-flex min-h-11 items-center px-3 text-amber-50 underline [text-shadow:0_1px_3px_#000]">{SITE.privacy}</a>}
          </footer>
        )}
      </main>
    </div>
  );
}

export function Sheet({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="wood-frame rounded-sm border border-amber-500/50 p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
      <div className="paper flex flex-col gap-3 rounded-[2px] border border-amber-600/40 p-3 text-ink sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[22px] font-bold tracking-wide">{title}</h2>
          {aside}
        </div>
        {children}
      </div>
    </section>
  );
}
