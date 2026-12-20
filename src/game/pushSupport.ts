// Small pure helpers for phone notices.

/**
 * iPhone and iPad only allow web notices for a game added to the home screen. iPadOS Safari calls
 * itself a Mac; a Mac has no touch screen.
 */
export function needsHomeScreen(userAgent: string, standalone: boolean, maxTouchPoints: number): boolean {
  if (standalone) return false;
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/** The server's VAPID key (base64url, padding optional) as bytes, for applicationServerKey. */
export function urlBase64ToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * Whether an existing subscription was made with this server key. Unknown (the browser does not say)
 * counts as different, so the caller subscribes afresh.
 */
export function sameServerKey(existing: ArrayBuffer | null | undefined, base64url: string): boolean {
  if (!existing) return false;
  const want = urlBase64ToUint8Array(base64url);
  const have = new Uint8Array(existing);
  return have.length === want.length && have.every((b, i) => b === want[i]);
}
