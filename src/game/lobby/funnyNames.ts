// Ideas for a name to play under and for the name of a game: warlike, with a twinkle in the eye. No real people.
// An account name has at most 20 letters, digits, spaces, dots, lines and hyphens (server/accounts.ts), so no apostrophes.

/** the ones that are a joke as they stand */
const PLAYERS = [
  'General Confusion', 'General Nonsense', 'General Nap', 'Major Setback', 'Major Mistake', 'Major Headache', 'Captain Chaos', 'Captain Oops', 'Private Party', 'Private Snack',
  'Marshal Mallow', 'Colonel Popcorn', 'Admiral Puddle', 'Baron von Boom', 'Sergeant Snooze', 'Corporal Crumbs', 'Count Casualties', 'Duke of Retreat', 'Sir Charge-a-Lot', 'Trench Fries',
];
const RANKS = ['General', 'Major', 'Captain', 'Colonel', 'Admiral', 'Sergeant', 'Corporal', 'Marshal', 'Baron', 'Private'];
const SURNAMES = ['Pancake', 'Wobble', 'Moustache', 'Teapot', 'Thunder', 'Biscuit', 'Badger', 'Kaboom', 'Slippers', 'Waffle', 'Turnip', 'Mayhem', 'Pickle', 'Bravado', 'Gravy', 'Blunder', 'Hedgehog', 'Meatball', 'Whiskers', 'Cannonball'];

const FIRST = ['Operation', 'The Battle of', 'The War of', 'The Siege of'];
const ABOUT = ['Wet Socks', 'the Last Biscuit', 'Cold Coffee', 'Lost Maps', 'the Wrong Turn', 'Burnt Toast', 'Loud Snoring', 'the Broken Bridge', 'Monday Morning', 'the Missing Boots', 'Too Many Generals', 'the Leaking Tent'];

type Random = () => number;
const one = <T>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)];

function some(make: () => string, n: number, not: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < 200 && out.length < n; i++) {
    const s = make();
    if (!out.includes(s) && !not.includes(s)) out.push(s);
  }
  return out;
}

/** `n` names to play under, none of them in `not`; half are put together, so that they do not run out as they are taken */
export const playerNames = (n: number, not: readonly string[] = [], random: Random = Math.random): string[] =>
  some(() => (random() < 0.5 ? one(PLAYERS, random) : `${one(RANKS, random)} ${one(SURNAMES, random)}`), n, not);

export const gameNames = (n: number, not: readonly string[] = [], random: Random = Math.random): string[] => some(() => {
  const first = one(FIRST, random), about = one(ABOUT, random);
  return `${first} ${first === 'Operation' ? about.replace(/^the /, '') : about}`;
}, n, not);
