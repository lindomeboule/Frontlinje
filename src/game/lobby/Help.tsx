// "How to play": a short walk through the game. The numbers come from the rules, so they cannot fall behind.
import { LEVY_START, RETREAT_LOSS_PERCENT } from '../../sim/balance';
import {
  BUILDINGS, EDGE_PERCENT, FORTRESS_PERCENT, MAX_LEVEL, RESOURCES, SHORTAGE_MORALE_LOSS, SOLO_WIN, ALLIANCE_WIN, MISSION_POINTS, RECRUIT_TYPES, USED_BY, MISSIONS, HERO_IDS, PLANE_TYPES, regionPercent, RANK_PERCENT, type Recruit,
} from '../../sim';
import { DEVELOPED_PERCENT } from '../../sim/buildings';
import { teamLine } from '../../sim/teams';
import { PLACE_KINDS } from '../../sim/places';
import { PLACE_NAME, PLACE_TEXT } from '../places';
import { PlaceSign } from '../ui/PlaceRow';
import { BOUNTY_FROM_DAY, BOUNTY_MOST, BOUNTY_POINTS, PACT_BROKEN_MORALE, PACT_DAYS, LEVEL_DAYS, CAPITAL_LOST_MORALE, ENTRENCH_PERCENT, FORCED_LOSS_PERCENT, FORCED_PACE_PERCENT, CONQUERED_MORALE, DESERTING_PERCENT, FIELDWORKS_DEFENSE, MORALE_CAP, MORALE_PER_DAY, SCORE_RULES, TERRAIN_DEFENSE, UPRISING_BELOW_MORALE, GUARD_RISK, SPIES_FROM_DAY, SPIES_MOST, SPY_COST, SPY_PAY, SPY_RISK, QUEUE_PLACES, DAYS_HERO_AWAY, PLANES, SCOUTED_KM, BOMBARD_KM, PATROL_KM, SUBMARINES_FOUND } from '../../sim/balance';
import { AUTO_FOOD_BELOW_DAYS } from '../../sim/market';
import { JOIN_LAST_DAY } from '../../match/joinWindow';
import { dayLength, PACE_NAMES, PACES, paceLabel } from '../../match/settings';
import { heroSprite, buildingSprite, goodsSprite, Sprite, unitSprite, type SpriteName } from '../art/sprites';
import { UnitCard } from '../ui/UnitCards';
import { MISSION_HELP, MISSION_NAME, HERO_BONUS, HERO_NAME, BUILDING_NAME, buildingHelp, STOCK_NAME } from '../words';
import { MedalRules, TierTable } from './Membership';
import { TIER_DAYS } from '../../match/tiers';
import { Sheet, SitePage } from './SitePage';

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function Pictured({ items }: { items: { sprite: SpriteName; name: string; text: string }[] }) {
  return (
    <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-3">
          <span className="shrink-0"><Sprite name={i.sprite} size={40} /></span>
          <span className="leading-snug"><b>{i.name}.</b> {i.text}</span>
        </li>
      ))}
    </ul>
  );
}

const STEPS = [
  ['Join or create a game', 'Pick a country. The computer leads every country without a player, and always the smallest ones.'],
  ['Build in your capital', 'Choose one of your provinces to build, upgrade and recruit. A farm or mine is a good first building.'],
  ['Move your army', 'On a computer, click your army and then right-click the place it should go to. On a phone, tap the army and then the place, and press Move first to send it to a place where you already have troops; Undo calls it back. You can also drag it, to a town or to a point on a road where it should stop and hold, or split it and choose which units go. It keeps marching while you are away.'],
  ['Look in now and then', 'The game goes on day and night. A few visits a day are enough.'],
];

const QUESTIONS: [string, string][] = [
  ['What does the small "i" do?', 'Press it and you get a short explanation of what stands beside it.'],
  ['Why can I not choose every country?', 'The smallest countries always belong to the computer. Two neighbours of every player do too, so that whoever is quick has land to take from the first day.'],
  ['Where is that town?', 'Press the magnifying glass and write the name of a country or a town. The map goes there.'],
  ['Are there keyboard shortcuts?', 'Yes, on a computer. Press ? in a game to see them all. The space bar pauses a game against the computer, W, A, S and D move the map, and T opens what there is to do.'],
  ['Do I have to be online all the time?', 'No. Orders are carried out while you are away. If you are away for a whole day and night, or six game days in a quicker game, the computer looks after your country until you come back.'],
  ['How fast does a game go?', `Whoever creates it chooses a speed, and it can never be changed: ${PACE_NAMES.map((p) => `${paceLabel(p)} (a game day is ${dayLength(PACES[p])})`).join(', ')}.`],
  ['Can I be attacked from the start?', "Whoever creates the game chooses: at once, or after 2 or 5 game days of peace. In that time nobody can go to war with a player's country, but players may go to war with the computer's. The terms of a game tell which it is."],
  ['Can I join a game that has started?', `Yes, until day ${JOIN_LAST_DAY}, if it is not full.`],
  ['What if my country is conquered?', `Until day ${JOIN_LAST_DAY} you can take over another country that the computer leads. After that you can follow the game to its end.`],
  ['How do I get back to my game?', 'Log in with your account, on any device. Your games are listed under "My games".'],
  ['What is the Viking Age?', 'A map of the year 878 with the same rules. The countries, troops, buildings and goods are those of the time: longships, berserkers and ring forts in place of destroyers, stormtroopers and fortresses, and stone and furs in place of coal and oil. There are no planes, drones, trains or heroes.'],
  ['Can I practise?', 'Yes. Against the computer you choose if it is calm or a challenge, and you can pause and choose the speed yourself. The speed buttons say how long a game day takes. With 4 hours or 40 minutes the game goes on while you are away, for at most three game days. The two faster ones are for watching.'],
];

export function Help() {
  return (
    <SitePage here="help">
      <Sheet title="Get started">
        <ol className="grid gap-3 font-body text-[16px] sm:grid-cols-2">
          {STEPS.map(([name, text], i) => (
            <li key={name} className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-wood font-display text-[16px] font-bold text-amber-100" aria-hidden>{i + 1}</span>
              <span className="leading-snug"><b>{name}.</b> {text}</span>
            </li>
          ))}
        </ol>
      </Sheet>
      <Sheet title="How you win">
        <div className="space-y-2 font-body text-[16px] leading-snug">
          <p>Every day your country gets points for its land, buildings, army, morale and economy. Reach <b>{SOLO_WIN} points</b> alone, or <b>{ALLIANCE_WIN}</b> together with your allies, and you win.</p>
          <p>If nobody has done it by day {SCORE_RULES.lastDay}, whoever has come closest wins.</p>
          <p>From day {BOUNTY_FROM_DAY}, a player who takes a province from <b>whoever leads</b> gets {BOUNTY_POINTS} points for it, at most {BOUNTY_MOST} in a game. The scoreboard shows who leads.</p>
          <p>Every country has one <b>special place</b>, shown by a round sign on the map:</p>
          <ul className="space-y-1.5">{PLACE_KINDS.map((k) => <li key={k} className="flex items-center gap-2.5"><PlaceSign kind={k} size={30} /><span><b>{PLACE_NAME[k]}.</b> {PLACE_TEXT[k]}</span></li>)}</ul>
          <p>A game can also be played by <b>two teams</b> of two or three players. A team sees what each of its players sees, and wins together with {teamLine(2)} points for two players or {teamLine(3)} for three. The teams are set when the game is created and joined.</p>
          <p>Every player also gets a <b>secret mission</b>, such as holding a whole region or building fortresses. Doing it gives {MISSION_POINTS} points for the rest of the game. Nobody else knows what yours is until it is done.</p>
        </div>
      </Sheet>
      <Sheet title="Goods and morale">
        <div className="space-y-3 font-body text-[16px] leading-snug">
          <p>Each province makes one kind of goods. They come into your stores little by little all day, so you can go on building. Your country uses goods every day:</p>
          <Pictured items={RESOURCES.map((g) => ({ sprite: goodsSprite(g), name: cap(STOCK_NAME[g]), text: `${cap(USED_BY[g])}.` }))} />
          <p>What a province earns depends on its morale, on the morale of the whole country, and on what is built there: every level of every building gives {DEVELOPED_PERCENT}% more goods and money. A province that is built up always earns more than one that is not.</p>
          <p>For every good that runs out, morale falls by {SHORTAGE_MORALE_LOSS} a day in the whole country. Every unit is also paid each day, and when the treasury is empty morale falls as for a missing good. Without food, {DESERTING_PERCENT}% of the units you cannot feed desert each day. You can buy what you lack on the world market, or let it be bought by itself when it lasts less than {AUTO_FOOD_BELOW_DAYS} days.</p>
          <p>Every day something happens in one region: a poor or a rich harvest, an oil find or a strike. It is in the newspaper, and changes what the provinces there give that day, whoever owns them.</p>
          <p>Morale changes at the end of every game day. It rises by {MORALE_PER_DAY} a day up to {MORALE_CAP}%. Every war you are in keeps it from rising as high. High morale means more goods and money and stronger defenders. Below {UPRISING_BELOW_MORALE}% there may be uprisings. A province you have just taken starts at {CONQUERED_MORALE}%.</p>
        </div>
      </Sheet>
      <Sheet title="Buildings">
        <div className="space-y-3 font-body text-[16px] leading-snug">
          <Pictured items={BUILDINGS.map((b) => ({ sprite: buildingSprite(b, false), name: cap(BUILDING_NAME[b]), text: buildingHelp(b, 1) }))} />
          <p>Every building can be upgraded to level {MAX_LEVEL}. Each level costs more and gives more. The levels open as the war goes on: 2 from day {LEVEL_DAYS[0]}, 3 from day {LEVEL_DAYS[1]} and 4 from day {LEVEL_DAYS[2]}, the same for everyone.</p>
          <p>While a province builds or recruits, {QUEUE_PLACES} more buildings and {QUEUE_PLACES} more units can wait their turn there. They stand on one list for the whole country: Production, under To do. Drag a line to change the order. You pay when something starts, and the top of the list gets the goods first: if it cannot be paid yet, the country saves for it. A unit can be recruited over and over: it stays on the list and starts again when it is done. If a province is lost, so is what waits there.</p>
          <p>The list called To do shows which provinces build nothing, which armies wait for orders and what is under way. Choose a line to go there. The number beside it is how many provinces can build something you can pay for now. Beside it, Provinces lists all your land by what it makes, with the amount a day.</p>
        </div>
      </Sheet>
      <Sheet title="Armies and battles">
        <div className="space-y-3 font-body text-[16px] leading-snug">
          <ul className="grid gap-2 sm:grid-cols-2">{([...RECRUIT_TYPES, 'drone', ...PLANE_TYPES] as Recruit[]).map((u) => <UnitCard key={u} unit={u} />)}</ul>
          <p>A unit does {EDGE_PERCENT}% more damage to what it is strong against. The plate above an army shows its units, and by the sword its strength in attack.</p>
          <p>To enter another country you must be at war with it, or have an alliance or right of passage. You can also march straight into a country at peace: that starts the war without warning and your troops hit harder at the start of the fight, but every other country trusts you less. If a capital falls, morale drops by {CAPITAL_LOST_MORALE} in the whole country; taking it back gives half of that again. Two countries can also promise each other peace for {PACT_DAYS.join(', ').replace(/, (\d+)$/, ' or $1')} days, under Diplomacy. Whoever breaks such a promise loses {PACT_BROKEN_MORALE} morale in the whole country, and it is in the newspaper. The defender is helped by the land: {TERRAIN_DEFENSE.forest}% less damage in forest and {TERRAIN_DEFENSE.mountain}% in mountains. A fortress gives {FORTRESS_PERCENT[0]}–{FORTRESS_PERCENT[MAX_LEVEL - 1]}%.</p>
          <p>Troops that win battles, or stay long in the field, become veterans. Each kind of unit in an army has its own experience, shown as one to four stars beside it: {RANK_PERCENT[1]}, {RANK_PERCENT[2]}, {RANK_PERCENT[3]} or {RANK_PERCENT[4]}% more strength. A battle counts when the enemy had at least a quarter as many units. New recruits thin out the experience of their own kind only.</p>
          <p>In new games every province starts with {LEVY_START} infantry and gets one more each game day, at a time of its own. This infantry, and all other, costs nothing to keep. In the points, four infantry count as one unit.</p>
          <p>In a province, under Recruit, you can choose where its new troops gather: they march there by themselves and join the army that stands there. To send several armies at once, press the button with the dashed square on the map, draw a box round them and point at a province in the same way. With a mouse you can also hold Shift and draw.</p>
          <p>Your troops that stand in the same town become one army by themselves. Those you split off stay apart until they have marched. An army has room for one hero, so two heroes stay in an army each.</p>
          <p>Troops of countries at war that meet on a road always fight there; allies pass each other. A country that has lost its last province is out, and all its troops are gone.</p>
          <p>When a battle is over you get a report: what each side lost, and what decided it. If a battle goes badly the army can retreat to friendly land beside it. It loses {RETREAT_LOSS_PERCENT}% of its strength and takes no other orders until it is there.</p>
          <p>An army that stands still can dig in and then takes {ENTRENCH_PERCENT}% less damage until it moves. A forced march is {FORCED_PACE_PERCENT - 100}% faster but costs {FORCED_LOSS_PERCENT}% hp for every quarter of a game day.</p>
          <p>Ships sail between coasts. Troops aboard hardly fight, and go down with their transports, so send warships along: they are hit first. Ships without troops turn for home when they reach an enemy port. Guard your harbours: if an enemy army marches in, the ships there are lost.</p>
          <p>Warships in port can patrol, and then meet every enemy at sea within {PATROL_KM} km. Submarines are not seen until they are close, but a destroyer finds {SUBMARINES_FOUND} of them, and those can hardly fight back. Battleships shell coasts within {BOMBARD_KM} km.</p>
          <p>Planes live at an airfield, fly to one province and come home again. Choose the province to send them. Bombers hit the troops and buildings there; fighters sent along protect them and attack the planes on the ground. Scouts show the land within {SCOUTED_KM} km for a game day, also over countries at peace with you. Planes reach another airfield of your own the same way.</p>
          <p>Fighters on patrol meet enemy planes and drones on their way to any province within {PLANES.fighter.km} km. Air defence shoots at planes too. If an enemy takes the province, the planes on the ground are lost.</p>
          <p>You see your own provinces and those next to them. What lies further off is hidden.</p>
        </div>
      </Sheet>
      <Sheet title="Heroes">
        <div className="space-y-3 font-body text-[16px] leading-snug">
          <p>You may have one hero out from the start, a second when you hold a whole region, and a third with two. Choose an army or a province of yours and send a hero there: it takes a day. An army or a province has room for one hero, who follows the army where it goes. A hero can also go alone: it marches fast, fights about as well as five infantry, takes towns, and joins an army when you merge them. If the army is destroyed or the province lost, the hero is away for {DAYS_HERO_AWAY} days.</p>
          <Pictured items={HERO_IDS.map((h) => ({ sprite: heroSprite(h), name: HERO_NAME[h], text: `${HERO_BONUS[h]}.` }))} />
        </div>
      </Sheet>
      <Sheet title="Spies">
        <div className="space-y-3 font-body text-[16px] leading-snug">
          <p>From day {SPIES_FROM_DAY + 1} you can send spies to other countries, under Diplomacy in the country's file. You can have {SPIES_MOST}. Each costs {SPY_COST} money and then {SPY_PAY} a day.</p>
          <Pictured items={MISSIONS.map((m) => ({ sprite: 'spy' as const, name: MISSION_NAME[m], text: `${MISSION_HELP[m]} ${SPY_RISK[m]}% risk a day of being caught.` }))} />
          <p>Sabotage and unrest are only for countries you are at war with. A spy kept at home stands guard: each guard adds {GUARD_RISK} points to the risk for foreign spies in your country. When a spy is caught it is gone, and the country learns who sent it.</p>
        </div>
      </Sheet>
      <Sheet title="Regions and diplomacy">
        <div className="space-y-2 font-body text-[16px] leading-snug">
          <p>Two or three neighbouring countries form a region. Own every province of one and all of them give {regionPercent(1)}–{regionPercent(99)}% more goods and money, for as long as you hold them all.</p>
          <p>Choose a country to propose peace, right of passage, an alliance or a trade. Breaking a treaty makes others trust you less.</p>
          <p>Players write to each other under Letters. Players who are all allied to each other also have a talk of their own there, called Alliance, or Team in a game between teams. Whoever joins later sees only what is written from then on, and whoever leaves gets nothing more. In a province's file you can put up a sign for them on the map: attack, defend or gather here. It stands for one game day.</p>
        </div>
      </Sheet>
      <Sheet title="Medals and memberships">
        <div className="space-y-3 font-body text-[16px] leading-snug">
          <p>You earn medals by playing, and can change them for a membership for {TIER_DAYS} days on your account page. A membership lets you play more games and plan further ahead. Money, goods and troops can never be bought.</p>
          <MedalRules />
          <TierTable />
          <p>The results of all your finished games are kept on your account page. With Silver and Gold the reports of your spies are kept too, one for every game day: see Economy in the country's file.</p>
          <p>Whoever creates a game can make it a fair game. Then memberships give no advantage in it.</p>
        </div>
      </Sheet>
      <Sheet title="Questions and answers">
        <div className="divide-y divide-ink/15 font-body text-[16px]">
          {QUESTIONS.map(([q, a]) => (
            <details key={q}>
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold hover:bg-ink/5">{q}</summary>
              <p className="pb-3 leading-snug text-ink/85">{a}</p>
            </details>
          ))}
        </div>
      </Sheet>
    </SitePage>
  );
}
