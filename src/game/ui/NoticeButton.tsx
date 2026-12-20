import { Bell, BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, getPushKey, savePush } from '../../net/api';
import { needsHomeScreen, sameServerKey, urlBase64ToUint8Array } from '../pushSupport';

export const HOME_SCREEN = 'Lägg till spelet på hemskärmen för att få notiser.';
export const DENIED = 'Notiser är avstängda i webbläsaren.';
export const ON = 'Notiser på';
const FAILED = 'Det gick inte att slå på notiser.';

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
    if (state.kind === 'homeScreen') onMessage(HOME_SCREEN);
    else if (state.kind === 'on') onMessage(ON);
    else if (state.kind === 'off') void turnOn(state.key);
  };
  const on = state.kind === 'on';
  const label = state.kind === 'homeScreen' ? HOME_SCREEN : on ? ON : 'Slå på notiser';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={state.kind === 'busy'}
      aria-label={label}
      title={label}
      aria-pressed={on}
      className={`flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light disabled:opacity-50 ${on ? 'text-amber-400' : 'text-amber-100/90'}`}
    >
      {on ? <BellRing className="h-5 w-5" aria-hidden /> : <Bell className="h-5 w-5" aria-hidden />}
    </button>
  );
}
