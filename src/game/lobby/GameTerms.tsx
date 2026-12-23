// The terms of a game, for whoever thinks of joining it and for those who wait for it to start.
// Every line is a rule the game really follows; the numbers come from the rules themselves.
import { Bed, Bot, CalendarDays, Clock, Crown, DoorOpen, Factory, Gauge, Handshake, Hourglass, Lock, Newspaper, Scale, Swords, Target, Users, type LucideIcon } from 'lucide-react';
import { JOIN_LAST_DAY } from '../../match/joinWindow';
import { awayAfter, dayLength, matchDays, speedOf } from '../../match/settings';
import type { LobbyInfo } from '../../net/api';
import { ALLIANCE_WIN, MISSION_POINTS, SOLO_WIN } from '../../sim';
import { BOUNTY_FROM_DAY, BOUNTY_MOST, BOUNTY_POINTS, SCORE_RULES, STEPS_PER_DAY } from '../../sim/balance';
import { teamLine } from '../../sim/teams';
import { KEPT_NEIGHBOURS } from '../../world/seats';

export type Terms = Pick<LobbyInfo, 'status' | 'day' | 'dayMs' | 'players' | 'maxPlayers' | 'open' | 'fair' | 'peace' | 'cards' | 'levelDays' | 'startsBy' | 'teams' | 'bounty'>;
export interface Term { Icon: LucideIcon; name: string; value: string }

export function gameTerms(g: Terms): Term[] {
  const speed = speedOf(g.dayMs), days = matchDays(g.dayMs), last = SCORE_RULES.lastDay;
  const away = awayAfter(g.dayMs / STEPS_PER_DAY);
  return [
    { Icon: CalendarDays, name: 'Day', value: g.status === 'waiting' ? (g.startsBy ? `Starts when ${g.startsBy.players} have joined, or ${g.startsBy.at === null ? 'a day after the first one' : `in ${dayLength(Math.max(60_000, g.startsBy.at - Date.now()))}`}` : 'Has not started yet') : g.status === 'over' ? 'The game is over' : `${g.day + 1} of ${last}` },
    { Icon: Users, name: 'Players', value: `${g.players.length} of ${g.maxPlayers}` },
    { Icon: DoorOpen, name: 'Who can join', value: `${g.open ? 'Anyone' : 'Those with the link'}, until day ${JOIN_LAST_DAY}` },
    { Icon: Gauge, name: 'Speed', value: speed ? `${speed}, never changes` : 'Never changes' },
    { Icon: Clock, name: 'A game day', value: dayLength(g.dayMs) },
    { Icon: Hourglass, name: 'The whole game', value: `At most about ${days} ${days === 1 ? 'day' : 'days'}` },
    { Icon: Crown, name: 'To win', value: g.teams ? `${teamLine(g.teams)} points together in the team` : `${SOLO_WIN} points, or ${ALLIANCE_WIN} with your allies` },
    { Icon: Handshake, name: g.teams ? 'Teams' : 'Allies', value: g.teams ? `${g.teams} against ${g.teams}, and no other alliances` : `At most ${SCORE_RULES.maxAllies}` },
    { Icon: Swords, name: 'Peace at the start', value: g.peace ? `Until day ${g.peace + 1} nobody can go to war with a player` : 'None: war can be declared at once' },
    ...(g.bounty ? [{ Icon: Target, name: "The leader's land", value: `From day ${BOUNTY_FROM_DAY}: ${BOUNTY_POINTS} points a province, at most ${BOUNTY_MOST}` }] : []),
    ...(g.levelDays ? [{ Icon: Factory, name: 'Better buildings', value: `Level 2 from day ${g.levelDays[0]}, 3 from day ${g.levelDays[1]}, 4 from day ${g.levelDays[2]}` }] : []),
    ...(g.cards ? [{ Icon: Lock, name: 'Secret missions', value: `One each, worth ${MISSION_POINTS} points` }, { Icon: Newspaper, name: 'Event of the day', value: 'One region a day, the same for everyone' }] : []),
    { Icon: Bot, name: 'The computer', value: `Leads the other countries, and always ${KEPT_NEIGHBOURS} of your neighbours` },
    { Icon: Bed, name: 'If you are away', value: `After ${dayLength(away)} the computer leads your country, until you are back` },
    { Icon: Scale, name: 'Memberships', value: g.fair ? 'Fair game: the same for everyone' : 'Count: longer queues, quicker buildings' },
  ];
}

export function GameTerms({ game }: { game: Terms }) {
  return (
    <dl className="divide-y divide-ink/15 rounded-sm border border-ink/20 bg-parchment-light/60 font-body text-[15px] leading-snug">
      {gameTerms(game).map(({ Icon, name, value }) => (
        <div key={name} className="flex items-center gap-2.5 px-3 py-1.5">
          <Icon className="h-4 w-4 shrink-0 text-[#7a5a2e]" aria-hidden />
          <dt className="shrink-0 font-semibold">{name}</dt>
          <dd className="min-w-0 flex-1 text-right text-ink/80">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
