import { ApiError, getMatch, rejoin } from '../../src/net/api';

afterEach(() => vi.unstubAllGlobals());

function answer(status: number, body: string) {
  const fetch = vi.fn(async () => new Response(body, { status, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

test('a good answer is its JSON', async () => {
  answer(200, JSON.stringify({ code: 'K7Q2ZP', taken: [], day: 0 }));
  await expect(getMatch('K7Q2ZP', null)).resolves.toMatchObject({ code: 'K7Q2ZP' });
});

test('an ok answer that is not JSON is a failure, not null', async () => {
  answer(200, '<html>proxy page</html>');
  const r = getMatch('K7Q2ZP', null);
  await expect(r).rejects.toBeInstanceOf(ApiError);
  await expect(r).rejects.toMatchObject({ status: 200, message: 'No contact with the server. Try again.' });
});

test('a refusal carries the server text and status', async () => {
  answer(401, JSON.stringify({ error: 'Unknown key.' }));
  await expect(getMatch('K7Q2ZP', 'abc')).rejects.toMatchObject({ status: 401, message: 'Unknown key.' });
});

test('the key goes only in the x-player-key header', async () => {
  const fetch = answer(200, JSON.stringify({}));
  await getMatch('K7Q2ZP', 'SecretKey_1');
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('/api/matches/K7Q2ZP');
  expect((init.headers as Record<string, string>)['x-player-key']).toBe('SecretKey_1');
});

test('rejoin posts the new nation with the key in the header', async () => {
  const fetch = answer(200, JSON.stringify({ ok: true }));
  await expect(rejoin('K7Q2ZP', 'SecretKey_1', 12)).resolves.toEqual({ ok: true });
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('/api/matches/K7Q2ZP/rejoin');
  expect(init.method).toBe('POST');
  expect((init.headers as Record<string, string>)['x-player-key']).toBe('SecretKey_1');
  expect(JSON.parse(init.body as string)).toEqual({ nation: 12 });
});

test('a refused rejoin carries the server text', async () => {
  answer(400, JSON.stringify({ error: 'That country is already taken.' }));
  await expect(rejoin('K7Q2ZP', 'SecretKey_1', 12)).rejects.toMatchObject({ status: 400, message: 'That country is already taken.' });
});
