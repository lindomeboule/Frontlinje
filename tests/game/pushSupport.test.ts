import { needsHomeScreen, sameServerKey, urlBase64ToUint8Array } from '../../src/game/pushSupport';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
const IPAD_OLD = 'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

test('an iPhone or iPad outside the home screen must add the game there first', () => {
  expect(needsHomeScreen(IPHONE, false, 5)).toBe(true);
  expect(needsHomeScreen(IPAD_OLD, false, 5)).toBe(true);
  // iPadOS says it is a Mac, but a Mac has no touch screen
  expect(needsHomeScreen(MAC, false, 5)).toBe(true);
  expect(needsHomeScreen(MAC, false, 0)).toBe(false);
});

test('on the home screen, and on other systems, notices can be asked for directly', () => {
  expect(needsHomeScreen(IPHONE, true, 5)).toBe(false);
  expect(needsHomeScreen(ANDROID, false, 5)).toBe(false);
  expect(needsHomeScreen(WINDOWS, false, 0)).toBe(false);
});

test('the server key in base64url becomes its bytes', () => {
  expect([...urlBase64ToUint8Array('AQID')]).toEqual([1, 2, 3]);
  // '-' and '_' stand for '+' and '/', and the padding may be left out
  expect([...urlBase64ToUint8Array('-_8')]).toEqual([0xfb, 0xff]);
  expect(urlBase64ToUint8Array('BA'.padEnd(87, 'A')).length).toBe(65);
});

test('an old subscription is kept only if it was made with the server key of today', () => {
  const key = 'BA'.padEnd(87, 'A');
  const bytes = urlBase64ToUint8Array(key);
  expect(sameServerKey(bytes.buffer.slice(0), key)).toBe(true);
  const other = bytes.slice();
  other[10] = 7;
  expect(sameServerKey(other.buffer, key)).toBe(false);
  expect(sameServerKey(new Uint8Array(3).buffer, key)).toBe(false);
  // a browser that does not tell the key: subscribe again to be safe
  expect(sameServerKey(null, key)).toBe(false);
  expect(sameServerKey(undefined, key)).toBe(false);
});
