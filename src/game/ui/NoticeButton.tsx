import { Bell, BellRing, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, getPushKey, savePush } from '../../net/api';
import { needsHomeScreen, sameServerKey, urlBase64ToUint8Array } from '../pushSupport';

export const HOME_SCREEN = 'Add the game to your Home Screen to get notifications.';
export const DENIED = 'Notifications are blocked in the browser.';
export const ON = 'Notifications on';
const OFF_LABEL = 'Turn on notifications';
const FAILED = "Couldn't turn on notifications.";
const GUIDE_TITLE = 'Notifications from the Home Screen';
const GUIDE_LEAD = 'Safari only sends notifications to games that sit on the Home Screen:';
const GUIDE_CLOSE = 'Close';
export const HOME_SCREEN_STEPS = [
  'Tap the Share button in Safari.',
  'Choose Add to Home Screen.',
  'Open the game from the Home Screen and turn on notifications.',
];

/** A small dialog with the steps for adding the game to the home screen (iPhone and iPad only notify from there). */
function HomeScreenGuide({ onClose }: { onClose(): void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus(), []);
  // portal: the button sits in bars that may clip or transform fixed children
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={GUIDE_TITLE}
        onClick={(e) => e.stopPropagation()}
        className="wood-frame flex max-h-full w-[min(94vw,380px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]"
      >
        <div className="parchment flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-[2px] border border-amber-600/40 p-4 font-body text-[16px] text-ink">
          <h2 className="font-display text-[20px] font-bold leading-tight">{GUIDE_TITLE}</h2>
          <p>{GUIDE_LEAD}</p>
          <ol className="list-decimal space-y-2 pl-6">
            {HOME_SCREEN_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <button ref={closeRef} type="button" onClick={onClose} className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-sm seal font-display text-[15px] font-semibold text-amber-50">
            <X className="h-4 w-4" aria-hidden /> {GUIDE_CLOSE}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

type State = { kind: 'hidden' } | { kind: 'homeScreen' } | { kind: 'off' | 'busy' | 'on'; key: string };

const flagName = (code: string): string => `frontlinje.push.${code}`;

function readFlag(code: string): boolean {
  try {
    return localStorage.getItem(flagName(code)) === '1';
  } catch {
    return false;
  }
}

function setFlag(code: string): void {
  try {
    localStorage.setItem(flagName(code), '1');
  } catch {
    // blocked storage: the button just shows off after a reload
  }
}

function standalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

/** Turns on phone notices for this match. Hidden when the server or the browser cannot do them. */
export function NoticeButton({ code, playerKey, onMessage }: { code: string; playerKey: string; onMessage(text: string): void }) {
  const [state, setState] = useState<State>({ kind: 'hidden' });
  const [guide, setGuide] = useState(false);
  const bell = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    getPushKey()
      .then((key) => {
        if (!live || key === null) return;
        if (needsHomeScreen(navigator.userAgent, standalone(), navigator.maxTouchPoints ?? 0)) return setState({ kind: 'homeScreen' });
        if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return;
        setState({ kind: Notification.permission === 'granted' && readFlag(code) ? 'on' : 'off', key });
      })
      .catch(() => {
        // an odd browser: no button rather than a broken one
      });
    return () => {
      live = false;
    };
  }, [code]);

  if (state.kind === 'hidden') return null;

  const turnOn = async (key: string): Promise<void> => {
    setState({ kind: 'busy', key });
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState({ kind: 'off', key });
        onMessage(DENIED);
        return;
      }
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      // a subscription made with another server key would never get our notices
      if (sub && !sameServerKey(sub.options.applicationServerKey, key)) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
      await savePush(playerKey, sub.toJSON());
      setFlag(code);
      setState({ kind: 'on', key });
      onMessage(ON);
    } catch (e) {
      setState({ kind: 'off', key });
      onMessage(e instanceof ApiError ? e.message : FAILED);
    }
  };

  const onClick = () => {
    if (state.kind === 'homeScreen') setGuide(true);
    else if (state.kind === 'on') onMessage(ON);
    else if (state.kind === 'off') void turnOn(state.key);
  };
  const on = state.kind === 'on';
  const label = state.kind === 'homeScreen' ? HOME_SCREEN : on ? ON : OFF_LABEL;
  return (
    <>
      <button
        ref={bell}
        type="button"
        onClick={onClick}
        disabled={state.kind === 'busy'}
        aria-label={label}
        title={label}
        aria-pressed={on}
        className={`flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light disabled:opacity-50 ${on ? 'text-amber-400' : 'text-amber-100/90'}`}
      >
        {on ? <BellRing className="h-5 w-5" aria-hidden /> : <Bell className="h-5 w-5" aria-hidden />}<span className="bar-name" aria-hidden>Notices</span>
      </button>
      {guide && (
        <HomeScreenGuide
          onClose={() => {
            setGuide(false);
            bell.current?.focus();
          }}
        />
      )}
    </>
  );
}
