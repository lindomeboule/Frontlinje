// The service worker is plain JavaScript in public/; it is run here in a sandbox with a fake `self`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

type Listener = (e: Record<string, unknown>) => void;

function load(windows: { url: string; focus(): Promise<unknown> }[] = []) {
  const listeners = new Map<string, Listener>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: 'https://frontlinje.example' },
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    registration: {
      showNotification: (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
        return Promise.resolve();
      },
    },
    clients: {
      matchAll: () => Promise.resolve(windows),
      openWindow: (url: string) => {
        opened.push(url);
        return Promise.resolve(null);
      },
      claim: () => Promise.resolve(),
    },
    skipWaiting: () => Promise.resolve(),
  };
  runInNewContext(readFileSync(resolve(__dirname, '../../public/sw.js'), 'utf8'), { self, URL, JSON, Promise });
  const fire = async (type: string, e: Record<string, unknown>) => {
    let waited: Promise<unknown> = Promise.resolve();
    listeners.get(type)?.({ ...e, waitUntil: (p: Promise<unknown>) => (waited = p) });
    await waited;
  };
  return { fire, shown, opened };
}

test('a push shows its text under the title Frontlinje, carrying the match link', async () => {
  const sw = load();
  await sw.fire('push', { data: { json: () => ({ text: 'War! The Empire of France declares war on you', url: '/match/ABC' }) } });
  expect(sw.shown).toHaveLength(1);
  expect(sw.shown[0].title).toBe('Frontlinje');
  expect(sw.shown[0].options.body).toBe('War! The Empire of France declares war on you');
  expect(sw.shown[0].options.data).toEqual({ url: '/match/ABC' });
});

test('a push that is not our JSON still shows something, and never a foreign link', async () => {
  const sw = load();
  await sw.fire('push', { data: { json: () => { throw new Error('not json'); } } });
  await sw.fire('push', { data: { json: () => ({ text: 'Hello', url: 'https://evil.example/' }) } });
  expect(sw.shown.map((s) => s.options.data)).toEqual([{ url: '/' }, { url: '/' }]);
  expect(sw.shown[0].options.body).toBe('Something has happened in your match.');
  expect(sw.shown[1].options.body).toBe('Hello');
});

test('a click focuses an open window of the match, or opens one', async () => {
  let focused = 0;
  const open = { url: 'https://frontlinje.example/match/ABC', focus: () => ((focused++), Promise.resolve(open)) };
  const sw = load([open]);
  const close = () => undefined;
  await sw.fire('notificationclick', { notification: { data: { url: '/match/ABC' }, close } });
  expect(focused).toBe(1);
  expect(sw.opened).toEqual([]);
  await sw.fire('notificationclick', { notification: { data: { url: '/match/XYZ' }, close } });
  expect(sw.opened).toEqual(['/match/XYZ']);
});

test('a click never opens a link that is not a path of this site', async () => {
  const sw = load();
  const close = () => undefined;
  const bad = ['https://evil.example/', '//evil.example/x', '/\t/evil.example', '/\n/evil.example', '/\r/evil.example', '/\\evil', 'javascript:alert(1)', 42, null];
  for (const url of bad) await sw.fire('notificationclick', { notification: { data: { url }, close } });
  expect(sw.opened).toEqual(bad.map(() => '/'));
});

test('a push carrying a link that bends out of the site is shown with the start page instead', async () => {
  const sw = load();
  await sw.fire('push', { data: { json: () => ({ text: 'x', url: '/\t/evil.example' }) } });
  await sw.fire('push', { data: { json: () => ({ text: 'x', url: '/match/ABC?x=1' }) } });
  expect(sw.shown.map((s) => s.options.data)).toEqual([{ url: '/' }, { url: '/match/ABC?x=1' }]);
});

test('a click focuses the open match tab even though its address carries the key after #', async () => {
  let focused = 0;
  const open = { url: 'https://frontlinje.example/match/ABC#k=secret', focus: () => ((focused++), Promise.resolve(open)) };
  const other = { url: 'https://frontlinje.example/match/ABCD', focus: () => Promise.reject(new Error('wrong tab')) };
  const sw = load([other, open]);
  await sw.fire('notificationclick', { notification: { data: { url: '/match/ABC' }, close: () => undefined } });
  expect(focused).toBe(1);
  expect(sw.opened).toEqual([]);
});

test('the manifest is English', () => {
  const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../public/manifest.webmanifest'), 'utf8'));
  expect(manifest.lang).toBe('en');
  expect(manifest.name).toBe('Frontlinje');
  expect(manifest.short_name).toBe('Frontlinje');
  expect(typeof manifest.description).toBe('string');
  expect(manifest.description).toMatch(/strategy/i);
});
