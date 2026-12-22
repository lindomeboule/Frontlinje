import { MatchConnection, type SocketLike } from '../../src/net/connection';
import type { ServerMessage } from '../../src/match/protocol';

const KEY = 'AbCdEfGhIjKlMnOpQrSt_-';

/** a socket that never touches the network: the test opens, feeds and closes it */
class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  closedWith: number | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  constructor(readonly url: string) {}
  send(text: string): void {
    this.sent.push(text);
  }
  close(code?: number): void {
    this.closedWith = code ?? 1000;
    this.readyState = 3;
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(msg: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  drop(code: number, reason = ''): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const statuses: string[] = [];
  const errors: string[] = [];
  const codes: (number | null)[] = [];
  const conn = new MatchConnection(
    'ws://test/ws',
    KEY,
    {
      onWelcome: () => {},
      onView: () => {},
      onPaper: () => {},
      onOver: () => {},
      onError: (m, code) => {
        errors.push(m);
        codes.push(code);
      },
      onStatus: (s) => statuses.push(s),
    },
    {
      socket: (url) => {
        const s = new FakeSocket(url);
        sockets.push(s);
        return s;
      },
      base: [],
    },
  );
  return { conn, sockets, statuses, errors, codes };
}

const welcome: ServerMessage = {
  t: 'welcome',
  match: { code: 'K7Q2ZP', name: 'Test', status: 'running', creator: false, players: [], joinUntilDay: 20, map: 'world', maxPlayers: 100, open: false },
  nation: 3,
  away: null,
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('the key goes in the hello, first thing after the socket opens', () => {
  const { sockets, statuses } = setup();
  expect(sockets).toHaveLength(1);
  expect(sockets[0].url).toBe('ws://test/ws');
  expect(sockets[0].url).not.toContain(KEY);
  sockets[0].open();
  expect(JSON.parse(sockets[0].sent[0])).toEqual({ t: 'hello', key: KEY });
  expect(statuses).toEqual(['connecting', 'open']);
});

test('a lost connection is tried again after 1, 2, 5, 10, 30, 30 s', () => {
  const { sockets } = setup();
  const waits = [1000, 2000, 5000, 10_000, 30_000, 30_000];
  for (const [i, wait] of waits.entries()) {
    sockets[i].drop(1006);
    vi.advanceTimersByTime(wait - 1);
    expect(sockets).toHaveLength(i + 1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(i + 2);
  }
});

test('after a welcome the waiting starts over at 1 s', () => {
  const { sockets } = setup();
  sockets[0].drop(1006);
  vi.advanceTimersByTime(1000);
  sockets[1].drop(1006);
  vi.advanceTimersByTime(2000);
  sockets[2].open();
  sockets[2].receive(welcome);
  sockets[2].drop(1001);
  vi.advanceTimersByTime(1000);
  expect(sockets).toHaveLength(4);
});

test('replaced by another device (4001): the Swedish text is shown with the code and nothing reconnects', () => {
  const { sockets, errors, codes, statuses } = setup();
  sockets[0].open();
  sockets[0].receive(welcome);
  sockets[0].drop(4001, 'You connected from another device.');
  vi.advanceTimersByTime(10 * 60_000);
  expect(sockets).toHaveLength(1);
  expect(errors).toEqual(['The match is now being played from another device.']);
  expect(codes).toEqual([4001]);
  expect(statuses.at(-1)).toBe('closed');
});

test('4001 without a reason gets the same text', () => {
  const { sockets, errors } = setup();
  sockets[0].drop(4001);
  vi.advanceTimersByTime(60_000);
  expect(sockets).toHaveLength(1);
  expect(errors).toEqual(['The match is now being played from another device.']);
});

test('an unknown key (4003) and a removed match (4004) are final too', () => {
  for (const [code, text] of [
    [4003, 'Unknown key.'],
    [4004, 'The match has been removed.'],
  ] as const) {
    const { sockets, errors, codes } = setup();
    sockets[0].open();
    sockets[0].drop(code, 'whatever the server says');
    vi.advanceTimersByTime(10 * 60_000);
    expect(sockets).toHaveLength(1);
    expect(errors).toEqual([text]);
    expect(codes).toEqual([code]);
  }
});

test('an error message from the server is not final', () => {
  const { sockets, errors, codes } = setup();
  sockets[0].open();
  sockets[0].receive({ t: 'error', message: 'There is no paper for that day.' });
  expect(errors).toEqual(['There is no paper for that day.']);
  expect(codes).toEqual([null]);
});

test('close() during the wait before a new try cancels it', () => {
  const { conn, sockets } = setup();
  sockets[0].drop(1006);
  conn.close();
  vi.advanceTimersByTime(10 * 60_000);
  expect(sockets).toHaveLength(1);
});

test('close() stops for good', () => {
  const { conn, sockets } = setup();
  sockets[0].open();
  conn.close();
  expect(sockets[0].closedWith).toBe(1000);
  sockets[0].drop(1000);
  vi.advanceTimersByTime(60_000);
  expect(sockets).toHaveLength(1);
});

test('an order is answered by the result with its id', async () => {
  const { conn, sockets } = setup();
  sockets[0].open();
  const done = conn.submit({ type: 'halt', nation: 0, army: 7 });
  const sent = JSON.parse(sockets[0].sent[1]);
  expect(sent).toMatchObject({ t: 'order', order: { type: 'halt', army: 7 } });
  sockets[0].receive({ t: 'result', id: sent.id, result: { ok: false, reason: 'Nej.' } });
  await expect(done).resolves.toEqual({ ok: false, reason: 'Nej.' });
});

test('an order without a connection is refused at once, and open ones when the line drops', async () => {
  const { conn, sockets } = setup();
  await expect(conn.submit({ type: 'halt', nation: 0, army: 7 })).resolves.toMatchObject({ ok: false, reason: "Can't reach the server. Try again." });
  sockets[0].open();
  const pending = conn.submit({ type: 'halt', nation: 0, army: 7 });
  sockets[0].drop(1006);
  await expect(pending).resolves.toMatchObject({ ok: false });
});

test('pause() hangs up without trying again; resume() connects at once', () => {
  const { conn, sockets, statuses } = setup();
  sockets[0].open();
  sockets[0].receive(welcome);
  conn.pause();
  expect(sockets[0].closedWith).toBe(1000);
  expect(statuses.at(-1)).toBe('closed');
  vi.advanceTimersByTime(10 * 60_000);
  expect(sockets).toHaveLength(1);
  conn.resume();
  expect(sockets).toHaveLength(2);
  sockets[1].open();
  expect(JSON.parse(sockets[1].sent[0])).toEqual({ t: 'hello', key: KEY });
});

test('pause() during the wait before a new try cancels it, and resume() skips the wait', () => {
  const { conn, sockets } = setup();
  sockets[0].drop(1006);
  conn.pause();
  vi.advanceTimersByTime(60_000);
  expect(sockets).toHaveLength(1);
  conn.resume();
  expect(sockets).toHaveLength(2);
  // resume() twice is one connection
  conn.resume();
  expect(sockets).toHaveLength(2);
});

test('resume() after close() does nothing', () => {
  const { conn, sockets } = setup();
  conn.close();
  conn.resume();
  expect(sockets).toHaveLength(1);
});
