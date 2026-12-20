import * as webpush from 'web-push';
import { configurePush, sendPush } from '../../server/push';

const payload = { text: 'Krig!', url: '/' };
const sub = JSON.stringify({ endpoint: 'https://push.example/abc', keys: { p256dh: 'x', auth: 'y' } });

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
const keys = { publicKey, privateKey };

afterEach(() => configurePush(null));

test('configurePush tells whether push is on', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(configurePush(null)).toBe(false);
  expect(configurePush({ publicKey: 'bad', privateKey: 'bad', subject: 'mailto:a@example.com' })).toBe(false);
  expect(configurePush({ ...keys, subject: 'mailto:a@example.com' })).toBe(true);
  warn.mockRestore();
});

test('disabled without VAPID keys', async () => {
  configurePush(null);
  expect(await sendPush(sub, payload)).toBe('disabled');
});

describe('with keys configured', () => {
  beforeEach(() => configurePush({ ...keys, subject: 'mailto:a@example.com' }));

  test('an unparsable subscription is gone', async () => {
    const send = vi.fn();
    expect(await sendPush('not json', payload, send)).toBe('gone');
    expect(await sendPush('{"keys":{}}', payload, send)).toBe('gone');
    expect(send).not.toHaveBeenCalled();
  });

  test('ok, passing the payload as JSON', async () => {
    const send = vi.fn().mockResolvedValue({});
    expect(await sendPush(sub, payload, send)).toBe('ok');
    expect(send).toHaveBeenCalledWith(JSON.parse(sub), JSON.stringify(payload), { TTL: 3600 });
  });

  test('a failed VAPID setup warns and disables', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    configurePush({ publicKey: 'bad', privateKey: 'bad', subject: 'mailto:a@example.com' });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(await sendPush(sub, payload, vi.fn())).toBe('disabled');
  });

  test('404 and 410 are gone, other failures are error, never a throw', async () => {
    expect(await sendPush(sub, payload, vi.fn().mockRejectedValue({ statusCode: 404 }))).toBe('gone');
    expect(await sendPush(sub, payload, vi.fn().mockRejectedValue({ statusCode: 410 }))).toBe('gone');
    expect(await sendPush(sub, payload, vi.fn().mockRejectedValue({ statusCode: 500 }))).toBe('error');
    expect(await sendPush(sub, payload, vi.fn().mockRejectedValue(new Error('network')))).toBe('error');
  });
});
