// The account behind this browser: who is signed in, signing in and out. The session itself is a cookie no script sees.
import { useEffect, useState } from 'react';
import { call, type LobbyInfo } from './api';
import type { Curve, FinishedGame } from '../match/history';
import type { Look } from '../sim/looks';
import type { EarnedTier, Standing } from '../match/tiers';
import { forgetKeys, inviter, keepInviter } from './routes';

export interface Me extends Standing {
  name: string;
  email: string;
}
export interface Session {
  account: Me | null;
  /** whether a new password can be sent by email */
  mail: boolean;
}

let known: Promise<Session> | null = null;
const listeners = new Set<(s: Session) => void>();
const post = <T>(action: string, body: object = {}): Promise<T> => call<T>(`/api/account/${action}`, { method: 'POST', body });

export function getSession(): Promise<Session> {
  known ??= call<Session>('/api/account').catch((e) => {
    known = null;
    throw e;
  });
  return known;
}

/** everyone who shows the session hears of the change; whether mail works does not change with it */
async function tell(account: Me | null): Promise<void> {
  const mail = known ? await known.then((s) => s.mail, () => false) : false, s = { account, mail };
  known = Promise.resolve(s);
  for (const l of listeners) l(s);
}
async function signedIn(p: Promise<{ account: Me }>): Promise<Me> {
  const { account } = await p;
  await tell(account);
  return account;
}

export const createAccount = (name: string, email: string, password: string): Promise<Me> => signedIn(post<{ account: Me }>('create', { name, email, password, invite: inviter() ?? undefined })).then((me) => (keepInviter(null), me));
/** a membership for medals, or more days of it */
export const buyTier = (tier: EarnedTier): Promise<Me> => signedIn(post('tier', { tier }));
export const logIn = (email: string, password: string): Promise<Me> => signedIn(post('login', { email, password }));
export const resetPassword = (token: string, password: string): Promise<Me> => signedIn(post('reset', { token, password }));
export const forgotPassword = (email: string): Promise<unknown> => post('forgot', { email });
export async function accountMatches(): Promise<LobbyInfo[]> {
  return (await call<{ matches: LobbyInfo[] }>('/api/account/matches')).matches;
}

export const saveLook = (look: Look): Promise<Me> => signedIn(post('look', { look }));
/** the games the account has finished, and one of them day by day */
export const finishedGames = async (): Promise<FinishedGame[]> => (await call<{ games: FinishedGame[] }>('/api/account/history')).games;
export const gameCurves = async (code: string): Promise<Curve[]> => (await call<{ curves: Curve[] }>(`/api/account/history/${encodeURIComponent(code)}`)).curves;

/** leaves the account, and lets go of the keys to its matches so that the next person at this browser cannot play them */
async function leave(action: 'logout' | 'remove', body: object): Promise<void> {
  const codes = await accountMatches().then((l) => l.map((m) => m.code), () => []);
  await post(action, body);
  forgetKeys(codes);
  await tell(null);
}
export const logOut = (): Promise<void> => leave('logout', {});
export const removeAccount = (password: string): Promise<void> => leave('remove', { password });

/** a key to a match the account plays in, for this browser */
export async function enterMatch(code: string): Promise<string> {
  return (await call<{ key: string }>(`/api/matches/${encodeURIComponent(code)}/enter`, { method: 'POST', body: {} })).key;
}

/** undefined while it is being asked */
export function useSession(): Session | undefined {
  const [session, setSession] = useState<Session>();
  useEffect(() => {
    let live = true;
    getSession().then((s) => live && setSession(s), () => live && setSession({ account: null, mail: false }));
    listeners.add(setSession);
    return () => {
      live = false;
      listeners.delete(setSession);
    };
  }, []);
  return session;
}
