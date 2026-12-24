// "Your information": what the site keeps about a player, why, for how long, and what the player can do about it.
// docs/integritetstext-utkast.md has the same text in Swedish, with what must be decided before it is shown.
import type { ReactNode } from 'react';
import { useSession } from '../../net/account';
import { ACCOUNT_PATH } from '../../net/routes';
import { PRIVACY, privacyShown, type PrivacyFacts } from './privacy';
import { Sheet, SitePage } from './SitePage';

/** what is kept: the information, why, the legal basis, how long */
const kept = (hostLogs: ReactNode, account: string): [string, string, string, ReactNode][] => [
  ['Name, email address and password. The password is only kept in a form that cannot be read', 'So that you can have an account and log in', 'Contract: we cannot give you an account otherwise', account],
  ['Logins on your devices', 'So that you do not have to log in every time', 'Contract', 'Until you log out, or after 90 days without use'],
  ['Your games: country, orders, names of armies and when you were last there', 'For the game to work, and for the computer to take over while you are away', 'Contract', 'The game is deleted a week after it has ended'],
  ['Letters and messages you write to other players, signs you put on the map for allies, and whom you have blocked', 'For the players of a game to talk to each other', 'Contract', 'Until the game or your account is deleted. A letter or message somebody has reported is kept for 90 days, so that we can look at it'],
  ['Results of finished games, medals, memberships, the days you have played, and the colour and flag you have chosen', 'To show your history and give you what you have earned', 'Contract', account],
  ["Who invited you, if you came by a friend's link", 'To give your friend the reward', 'Legitimate interest: rewarding those who invite others, without cheating', 'Until you or your friend delete the account'],
  ['What you write to us under "Tell us", with where in the game you were, the size of your screen, which browser you use, and your account if you are logged in', 'To find faults and make the game better', 'Legitimate interest: improving the game with what players tell us', 'For half a year, or until you delete your account'],
  ["Your browser's address for notices", 'To send the notices you have switched on yourself', 'Consent, which you take back by switching them off', 'Until you switch them off or the game is deleted'],
  ['Your IP address', 'To stop anyone who tries to guess passwords or overload the server', 'Legitimate interest: protecting the game and the accounts', <>About an hour at most in our server. Our hosting company keeps logs of its own for {hostLogs}</>],
];
const HEADS = ['Information', 'Why', 'Legal basis', 'How long'];

/** `shown` and `mail` (a new password can be sent by email) are only given by tests */
export function PrivacyText({ facts = PRIVACY, shown = privacyShown(facts), mail }: { facts?: PrivacyFacts; shown?: boolean; mail?: boolean }) {
  const session = useSession(), sendsMail = mail ?? session?.mail ?? false;
  const fact = (value: string | number | null, name: string): ReactNode => value || <mark className="rounded-sm bg-amber-300 px-1 text-ink">[{name}]</mark>;
  const email = facts.email ? <a href={`mailto:${facts.email}`} className="underline">{facts.email}</a> : fact(null, 'email address');
  if (!shown) {
    return <Sheet title="Your information"><p className="font-body text-[16px]">This text is being written.</p></Sheet>;
  }
  const text = 'space-y-2 font-body text-[16px] leading-snug', list = 'list-disc space-y-1 pl-5';
  return (
    <>
      <Sheet title="Your information">
        <div className={text}>
          <p>We keep what is needed for you to log in and play. We show no advertising, do not track you and sell no information. You can delete your account whenever you like, on <a href={ACCOUNT_PATH} className="underline">the account page</a>.</p>
          <p>{fact(facts.company, 'company name')}, reg. no. {fact(facts.number, 'number')}, {fact(facts.address, 'address')}, is responsible for the information. Questions: {email}.</p>
          <p className="text-ink/70">Last changed: {fact(facts.changed, 'date')}</p>
        </div>
      </Sheet>
      <Sheet title="What we keep">
        <table className="block w-full border-collapse font-body text-[15px] leading-snug md:table">
          <thead className="hidden md:table-header-group">
            <tr>{HEADS.map((t) => <th key={t} scope="col" className="border-b border-ink/40 py-1 pr-4 text-left font-display text-[14px]">{t}</th>)}</tr>
          </thead>
          <tbody className="block md:table-row-group">
            {kept(fact(facts.hostLogs, 'how long'), sendsMail ? 'Until you delete the account, or have not used it for two years' : 'Until you delete the account').map((row) => (
              <tr key={row[0]} className="block border-b border-ink/20 py-2 align-top md:table-row md:py-0">
                {row.map((cell, i) => (
                  <td key={HEADS[i]} className={`block py-0.5 md:table-cell md:py-2 md:pr-4 ${i === 0 ? 'font-semibold md:w-[32%]' : ''}`}>
                    {i > 0 && <span className="text-ink/65 md:hidden">{HEADS[i]}: </span>}{cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className={text}>
          {sendsMail && <p>An account that has not been used for two years is deleted. We send you an email a month before, and you keep the account by logging in.</p>}
          <p>When a game has been deleted we keep, for a year, a code that cannot be linked to your name, so that an old link can answer that the game is gone.</p>
          <p>We make backups every day and every week. The oldest are kept for 27 days. What you delete may therefore remain there for about four weeks.</p>
        </div>
      </Sheet>
      <Sheet title="Who sees it">
        <div className={text}>
          <p>Other players see your name and which country you lead. A letter is read only by the player you write to, what you write to your alliance or team by the players in it at that time, and both by us if they are reported. They never see your email address. Names of armies are seen only by you and your allies. Choose another name than your real one if you do not want to be recognised.</p>
          <p>These companies help us:</p>
          <ul className={list}>
            <li><b>Railway</b> runs the server where everything is stored. The server is in the Netherlands.</li>
            <li><b>Google, Mozilla, Microsoft or Apple</b> deliver notices, if you have switched them on. Which one depends on your browser.</li>
            {sendsMail && <li><b>Resend</b> sends an email when you have forgotten your password or your account is about to be deleted, and then receives your email address.</li>}
          </ul>
          <p>We give the information to nobody else, unless the law requires it.</p>
          <p>Some of these companies are in the USA. The transfer is protected by {fact(facts.transfer, 'what protects the transfer')}. Contact us if you would like to see the agreements.</p>
        </div>
      </Sheet>
      <Sheet title="In your browser">
        <p className="font-body text-[16px] leading-snug">We use a single cookie. It keeps you logged in and is necessary. Your browser also stores keys to your games, your practice game and a few settings. None of it is used for advertising or to follow you on other sites.</p>
      </Sheet>
      <Sheet title="Your rights">
        <div className={text}>
          <p>You can</p>
          <ul className={list}>
            <li>delete your account yourself on <a href={ACCOUNT_PATH} className="underline">the account page</a>. Your name, email address, password, medals, memberships and results are then removed. In games under way you are called "Former player" and the computer takes over the country</li>
            <li>ask for a copy of your information, also in a form that can be moved elsewhere</li>
            <li>ask us to correct what is wrong</li>
            <li>ask us to restrict the use, or object to what we do on the basis of legitimate interest</li>
            <li>take back your consent to notices.</li>
          </ul>
          <p>Write to {email} and we will answer within a month. If you are not satisfied you can complain to the Swedish Authority for Privacy Protection, <a href="https://www.imy.se" className="underline">imy.se</a>, or to the authority in your own country.</p>
          <p>You must be at least {fact(facts.minAge, 'age')} years old to have an account.</p>
          <p>If we change anything important we will say so on the site before it takes effect.</p>
        </div>
      </Sheet>
    </>
  );
}

export const PrivacyPage = () => <SitePage here="privacy"><PrivacyText /></SitePage>;
