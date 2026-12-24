import { existsSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { resendMail } from './accounts';
import { positiveIntOr, startServer } from './app';
import { openDb } from './db';
import { OWNER_KEY_MIN } from './feedback';
import { Holder } from './handover';
import { configurePush, sendPush } from './push';

const HOUR = 3600 * 1000;
const BACKUPS_KEPT = 7;

const port = positiveIntOr(process.env.PORT, 8787);
const dbPath = process.env.FRONTLINJE_DB ?? './frontlinje.db';
const stepMs = positiveIntOr(process.env.FRONTLINJE_STEP_MS, 75000);
/** behind Railway's proxy (or TRUST_PROXY=1) the sender is the first x-forwarded-for entry */
const trustProxy = process.env.RAILWAY_ENVIRONMENT !== undefined || process.env.TRUST_PROXY === '1';

// one bad request or match must never take every match down
process.on('uncaughtException', (e) => console.error('Uncaught exception', e));
process.on('unhandledRejection', (e) => console.error('Unhandled rejection', e));

const vapid = {
  publicKey: process.env.VAPID_PUBLIC_KEY ?? '',
  privateKey: process.env.VAPID_PRIVATE_KEY ?? '',
  subject: process.env.VAPID_SUBJECT ?? '',
};
const vapidSet = vapid.publicKey !== '' && vapid.privateKey !== '' && vapid.subject !== '';
// unusable keys turn push off too: then /api/push-key is 404 and clients never subscribe
const pushOn = configurePush(vapidSet ? vapid : null);
if (!vapidSet) console.log('Push notices are off (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are not all set)');
else if (!pushOn) console.log('Push notices are off (the VAPID keys cannot be used)');

// emails about forgotten passwords: all three are needed
const mailKey = process.env.RESEND_API_KEY ?? '', mailFrom = process.env.MAIL_FROM ?? '', siteUrl = (process.env.SITE_URL ?? '').replace(/\/+$/, '');
const mailOn = mailKey !== '' && mailFrom !== '' && siteUrl.startsWith('http');
if (!mailOn) console.log('New passwords by email are off (RESEND_API_KEY, MAIL_FROM and SITE_URL are not all set)');

const ownerKey = process.env.FEEDBACK_KEY?.trim() ?? '';
if (ownerKey.length < OWNER_KEY_MIN) console.log(`The page /feedback is off (FEEDBACK_KEY is not set, or shorter than ${OWNER_KEY_MIN} characters)`);

const db = openDb(dbPath);
const dist = resolve('dist');
const staticDir = existsSync(join(dist, 'index.html')) ? dist : undefined;

const holder = await Holder.take(db.raw, undefined, () => console.log('Waiting for the server before this one to save its games'));
db.guard = () => holder.holds();

const server = await startServer({
  db,
  port,
  stepMs,
  staticDir,
  trustProxy,
  needAccount: true,
  ownMatch: true,
  mail: mailOn ? resendMail(mailKey, mailFrom) : null,
  siteUrl,
  ownerKey,
  push: (subscription, payload) => sendPush(subscription, payload),
  pushKey: pushOn ? vapid.publicKey : null,
});
console.log(`Frontlinje server on port ${server.port} (database ${dbPath}, step ${stepMs} ms${staticDir ? ', serving dist/' : ''})`);

/** one backup per day as <db>.backup-YYYYMMDD, keeping the newest seven */
function backup(): void {
  if (dbPath === ':memory:') return;
  const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const target = `${dbPath}.backup-${day}`;
  try {
    if (!existsSync(target)) {
      db.backup(target);
      console.log(`Backup written: ${target}`);
    }
    const dir = dirname(resolve(dbPath));
    const prefix = `${basename(dbPath)}.backup-`;
    const old = readdirSync(dir)
      .filter((f) => f.startsWith(prefix) && /^\d{8}$/.test(f.slice(prefix.length)))
      .sort()
      .slice(0, -BACKUPS_KEPT);
    for (const f of old) rmSync(join(dir, f), { force: true });
  } catch (e) {
    console.error('Backup failed', e);
  }
}

function cleanup(): void {
  try {
    const gone = server.removeOldMatches();
    if (gone.length) console.log(`Removed finished matches: ${gone.join(', ')}`);
  } catch (e) {
    console.error('Cleanup failed', e);
  }
  server.tidyAccounts().then(
    ({ warned, removed }) => {
      if (warned || removed) console.log(`Unused accounts: ${warned} warned, ${removed} removed`);
    },
    (e) => console.error('Tidying accounts failed', e),
  );
}

backup();
cleanup();
const hourly = setInterval(() => {
  backup();
  cleanup();
}, HOUR);

async function stop(): Promise<void> {
  clearInterval(hourly);
  // close() saves every running match before it returns
  await server.close();
  holder.release();
  db.close();
  console.log('Server stopped, state saved');
}
/** told to end: again and again is the same as once */
let ended: Promise<void> | null = null;
const end = (): Promise<void> => (ended ??= stop());
const quit = (): void => void end().finally(() => process.exit(0));
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
// A newer server wants the games: they are saved and handed over. This one then waits to be told to quit; if it ended by itself
// it might be started again, and ask for them back.
holder.watch(() => {
  console.log('A newer server takes over the games');
  void end();
  setInterval(() => undefined, HOUR);
});
