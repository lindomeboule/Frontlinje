import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PRIVACY, privacyReady, privacyShown, type PrivacyFacts } from '../../src/game/lobby/privacy';
import { PrivacyText } from '../../src/game/lobby/PrivacyPage';

const FACTS: PrivacyFacts = { company: 'Example Ltd', number: '000', address: 'Example Street 1', email: 'privacy@example.com', transfer: 'the agreed clauses', hostLogs: '30 days', minAge: 13, changed: '4 January 2027' };
const page = (props: Parameters<typeof PrivacyText>[0]) => renderToStaticMarkup(h(PrivacyText, props));

test('the real site shows the text only when every fact is there', () => {
  expect(privacyShown(FACTS, false)).toBe(true);
  for (const k of Object.keys(FACTS)) {
    const missing = { ...FACTS, [k]: null };
    expect(privacyReady(missing), k).toBe(false);
    expect(privacyShown(missing, false), k).toBe(false);
    expect(page({ facts: missing, shown: privacyShown(missing, false) }), k).toContain('being written');
  }
  expect(privacyShown(PRIVACY, true)).toBe(true);
});

test('gaps are marked in a draft, and a finished text has none', () => {
  expect(page({ facts: { ...FACTS, company: null } })).toContain('[company name]');
  const html = page({ facts: FACTS });
  expect(html).not.toMatch(/<mark/);
  for (const v of Object.values(FACTS)) expect(html).toContain(String(v));
});

test('the mail service is named only when it is used', () => {
  expect(page({ facts: FACTS, mail: false })).not.toMatch(/Resend|two years/);
  expect(page({ facts: FACTS, mail: true })).toMatch(/two years[\s\S]*Resend/);
});
