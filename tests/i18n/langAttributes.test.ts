import { readFileSync } from 'node:fs';

test('the page and the manifest say English', () => {
  expect(readFileSync('index.html', 'utf8')).toMatch(/<html lang="en">/);
  expect(readFileSync('index.html', 'utf8')).toContain('<title>Frontlinje</title>');
  expect(JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')).lang).toBe('en');
});
