// What the info dots say. Short, and the numbers come from the rules so they cannot fall behind.
import { ALLIANCE_WIN, BOUNTY_FROM_DAY, BOUNTY_MOST, BOUNTY_POINTS, MISSION_POINTS, MORALE_CAP, MORALE_PER_DAY, RANK_MOST, SHORTAGE_MORALE_LOSS, SOLO_WIN, TEAM_WIN_EACH, SPIES_MOST, TAX_FREE, UPRISING_BELOW_MORALE } from '../../sim';

export const INFO = {
  mission: { title: 'Your secret mission', text: `Only you can see it. Do it once, at any time, and you get ${MISSION_POINTS} points for the rest of the game. It is counted at the end of the day, and then everyone is told what it was.` },
  points: { title: 'Points', text: `Counted at the end of every game day. The first to reach ${SOLO_WIN} alone, or ${ALLIANCE_WIN} together with allies, wins. More land, buildings, units, morale and income all give more.` },
  leader: { title: 'The leader', text: `From day ${BOUNTY_FROM_DAY}, the player or team with the most points leads. Every province taken from the leader gives the one who takes it ${BOUNTY_POINTS} points, at most ${BOUNTY_MOST} in a game. The same province gives points only once.` },
  teams: { title: 'Teams', text: `Your team sees what you see, can cross your land and wins with you. A team needs ${2 * TEAM_WIN_EACH} points with two players and ${3 * TEAM_WIN_EACH} with three. The teams are set for the whole game.` },
  regions: { title: 'Regions', text: 'A region is two or three countries. Own every province in it and all of them give more goods and money, for as long as you hold them all. A whole region also lets you send out one more hero.' },
  morale: { title: 'Morale', text: `It rises by ${MORALE_PER_DAY} a day, up to ${MORALE_CAP}%. High morale gives more goods and money and stronger defenders. High taxes, wars and missing goods hold it back. Below ${UPRISING_BELOW_MORALE}% there may be uprisings.` },
  taxes: { title: 'Taxes', text: `A higher tax brings in more money. Up to ${TAX_FREE}% nobody minds; above that, morale cannot rise as high.` },
  stores: { title: 'Stores', text: `Your provinces fill the stores and your country uses goods every day. For every good that runs out, morale falls by ${SHORTAGE_MORALE_LOSS} a day.` },
  market: { title: 'World market', text: 'The prices are the same for everyone. Buying drives a price up and selling drives it down; then it slowly goes back to normal.' },
  spies: { title: 'Spies', text: `You can have ${SPIES_MOST}. A spy abroad has a mission and may be caught. A spy at home stands guard and makes it harder for the spies of others.` },
  heroes: { title: 'Heroes', text: 'A hero goes with an army or stays in a province and makes it better at one thing. It can also march and fight alone. If the hero, the army or the province is lost, the hero is away for some days.' },
  relations: { title: 'Relations', text: 'Your armies can pass a country that gives you right of passage or is your ally. Marching into a country at peace is an attack without warning: it starts a war, and all others trust you less. A promise of peace lasts for some days, and breaking it costs morale. Allies see what you see, and can win together.' },
  letters: { title: 'Letters', text: 'Only you and the player you write to can read them. Promises are not binding. You can block a player, and report a letter that is wrong. Never tell anyone your address, phone number or password.' },
  odds: { title: 'The odds', text: 'A guess from what you can see now: the units on both sides, the land, fortresses, trenches, rivers, veterans and heroes. More troops may arrive before you do, on either side.' },
  strength: { title: 'Armies', text: `Stars under a unit show its experience: up to ${RANK_MOST}, and each makes it 5% stronger. They come with won battles; long service in the field gives the first. New recruits of the same kind thin it out. Drag an army on the map to send it. An army that stands still can dig in and take less damage. Two armies in the same town can join, and a big one can be split.` },
} as const satisfies Record<string, { title: string; text: string }>;

export type InfoKey = keyof typeof INFO;
