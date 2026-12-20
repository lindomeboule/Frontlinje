import * as webpush from 'web-push';

export type PushResult = 'ok' | 'gone' | 'disabled' | 'error';
type Send = (subscription: webpush.PushSubscription, payload: string, options: { TTL: number }) => Promise<unknown>;

let enabled = false;

/** Set the VAPID details; null (or unusable keys) turns push off. Returns whether push is on. */
export function configurePush(env: { publicKey: string; privateKey: string; subject: string } | null): boolean {
  enabled = false;
  if (!env) return false;
  try {
    webpush.setVapidDetails(env.subject, env.publicKey, env.privateKey);
    enabled = true;
  } catch (e) {
    console.warn('Push disabled: invalid VAPID setup', e instanceof Error ? e.message : e);
    enabled = false;
  }
  return enabled;
}

function parseSubscription(raw: string): webpush.PushSubscription | null {
  try {
    const s = JSON.parse(raw) as Partial<webpush.PushSubscription> | null;
    if (!s || typeof s.endpoint !== 'string' || typeof s.keys?.p256dh !== 'string' || typeof s.keys.auth !== 'string') return null;
    return s as webpush.PushSubscription;
  } catch {
    return null;
  }
}

/** 'gone' = the subscription is invalid or expired and should be cleared by the caller. Never throws. */
export async function sendPush(
  subscription: string,
  payload: { text: string; url: string },
  send: Send = (s, p, o) => webpush.sendNotification(s, p, o),
): Promise<PushResult> {
  if (!enabled) return 'disabled';
  const sub = parseSubscription(subscription);
  if (!sub) return 'gone';
  try {
    await send(sub, JSON.stringify(payload), { TTL: 3600 });
    return 'ok';
  } catch (e) {
    const status = (e as { statusCode?: number } | null)?.statusCode;
    return status === 404 || status === 410 ? 'gone' : 'error';
  }
}
