import { existsSync, readFileSync } from 'node:fs';

test('the typefaces come from our own server, so no visitor is sent to another one', () => {
  expect(readFileSync('index.html', 'utf8')).not.toMatch(/https?:\/\//);
  const css = readFileSync('src/game/fonts/fonts.css', 'utf8');
  const files = [...css.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
  expect(files).toHaveLength(6);
  for (const f of files) {
    expect(f).toMatch(/^\.\//);
    expect(existsSync(`src/game/fonts/${f}`), f).toBe(true);
  }
});
