import { DEFAULT_SETTINGS } from '../../src/match/settings';
import { MATCH_RULES, STEPS_PER_DAY } from '../../src/sim/balance';
import { relationOf } from '../../src/sim/relations';
import type { GameEvent, NationId, Order } from '../../src/sim/types';
import { AWAY_MS, JOIN_LAST_DAY, MAX_PLAYERS, NAME_MAX, createMatch, Match } from '../../server/match';

// these matches are about the server, whichever country is played: the rule that small ones belong to the computer has its own test
vi.mock('../../src/world/seats', () => ({ seatOf: (n: number, taken: ReadonlySet<number>) => (taken.has(n) ? 'taken' : 'free') }));

const T0 = 1_000_000;

/** a waiting match from the real world, creator "Anna" on `nation` */
function fresh(nation: NationId = 0, seed = 3): Match {
  const r = createMatch('Testworld', 'Anna', nation, seed, T0);
  if (!r.ok) throw new Error(r.reason);
  return r.match;
}

function running(nation: NationId = 0, seed = 3): Match {
  const m = fresh(nation, seed);
  m.start();
  return m;
}

/** a nation that is at peace with `of` (so a war can be declared) */
function peaceWith(m: Match, of: NationId): NationId {
  const n = m.state.nations.find((x) => x.id !== of && relationOf(m.state, of, x.id) !== 'war');
  if (!n) throw new Error('no such nation');
  return n.id;
}

const recruitingNation = (m: Match, nation: NationId) => m.state.provinces.some((p) => p.owner === nation && p.recruiting !== null);

describe('createMatch', () => {
  test('creates a waiting score match where the creator holds the nation', () => {
    const r = createMatch('  Testworld ', ' Anna ', 4, 3, T0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.match.name).toBe('Testworld');
    expect(r.match.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(r.match.status).toBe('waiting');
    expect(r.match.state.rules).toEqual(MATCH_RULES);
    expect(r.player).toMatchObject({ nation: 4, name: 'Anna', lastSeen: T0 });
    expect(r.match.creator).toBe(r.player.id);
    expect(r.match.state.nations[4].isHuman).toBe(true);
    expect(r.match.state.nations.filter((n) => n.isHuman)).toHaveLength(1);
  });

  test('refuses an empty match name and a bad creator', () => {
    expect(createMatch('   ', 'Anna', 0, 3, T0)).toEqual({ ok: false, reason: 'Enter a name for the match.' });
    expect(createMatch('World', '', 0, 3, T0)).toEqual({ ok: false, reason: 'Enter a name.' });
    expect(createMatch('World', 'Anna', 9999, 3, T0).ok).toBe(false);
  });
});

describe('join', () => {
  test('refuses a taken nation', () => {
    const m = fresh(0);
    expect(m.join('Bo', 0, T0)).toEqual({ ok: false, reason: 'That country is already taken.' });
  });

  test('refuses an eliminated nation', () => {
    const m = fresh(0);
    m.state.nations[7].alive = false;
    expect(m.join('Bo', 7, T0)).toEqual({ ok: false, reason: 'That country has been eliminated.' });
  });

  test('refuses an unknown nation', () => {
    const m = fresh(0);
    for (const n of [-1, 1.5, 100000, NaN]) expect(m.join('Bo', n, T0).ok).toBe(false);
  });

  test('refuses an empty, blank or too long name', () => {
    const m = fresh(0);
    expect(m.join('', 1, T0)).toEqual({ ok: false, reason: 'Enter a name.' });
    expect(m.join('   ', 1, T0)).toEqual({ ok: false, reason: 'Enter a name.' });
    expect(m.join('x'.repeat(NAME_MAX + 1), 1, T0)).toEqual({ ok: false, reason: 'Enter a name.' });
    expect(m.join(' ' + 'x'.repeat(NAME_MAX) + ' ', 1, T0).ok).toBe(true);
  });

  test('takes players on displayed day 20 but not on displayed day 21', () => {
    const m = running(0);
    // the 0-based day 19 is shown as "Dag 20"
    m.state.tick = (JOIN_LAST_DAY - 1) * STEPS_PER_DAY + STEPS_PER_DAY - 1;
    const r = m.join('Bo', 1, T0);
    expect(r.ok).toBe(true);
    m.state.tick = JOIN_LAST_DAY * STEPS_PER_DAY;
    expect(m.join('Cy', 2, T0)).toEqual({ ok: false, reason: 'The match is not taking more players.' });
  });

  test('refuses one player more than there is room for', () => {
    const m = fresh(0);
    for (let i = 1; i < MAX_PLAYERS; i++) expect(m.join(`P${i}`, i, T0).ok).toBe(true);
    expect(m.players).toHaveLength(MAX_PLAYERS);
    expect(m.join('Too much', MAX_PLAYERS, T0)).toEqual({ ok: false, reason: 'The match is full.' });
  });

  test('refuses everybody once the match is over', () => {
    const m = running(0);
    m.state.tick = 79 * STEPS_PER_DAY;
    m.state.winner = 0;
    m.runStep(T0);
    expect(m.status).toBe('over');
    m.state.tick = 0;
    expect(m.join('Bo', 1, T0)).toEqual({ ok: false, reason: 'The match is not taking more players.' });
  });

  test('marks the nation human and gives each player a distinct id', () => {
    const m = fresh(0);
    const r = m.join('Bo', 1, T0 + 5);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(m.state.nations[1].isHuman).toBe(true);
    expect(r.player).toMatchObject({ nation: 1, name: 'Bo', lastSeen: T0 + 5 });
    expect(new Set(m.players.map((p) => p.id)).size).toBe(2);
  });
});

describe('rejoin', () => {
  test('only for a player whose nation is eliminated, before displayed day 21', () => {
    const m = running(0);
    const p = m.players[0];
    expect(m.rejoin(p.id, 5, T0)).toEqual({ ok: false, reason: 'You already have a country.' });
    m.state.nations[0].alive = false;
    const r = m.rejoin(p.id, 5, T0 + 10);
    expect(r.ok).toBe(true);
    expect(p.nation).toBe(5);
    expect(p.lastSeen).toBe(T0 + 10);
    expect(m.state.nations[5].isHuman).toBe(true);
    expect(m.players).toHaveLength(1);
  });

  test('has the same refusals as join', () => {
    const m = running(0);
    const bo = m.join('Bo', 1, T0);
    if (!bo.ok) throw new Error(bo.reason);
    m.state.nations[0].alive = false;
    expect(m.rejoin(m.players[0].id, 1, T0)).toEqual({ ok: false, reason: 'That country is already taken.' });
    m.state.nations[2].alive = false;
    expect(m.rejoin(m.players[0].id, 2, T0)).toEqual({ ok: false, reason: 'That country has been eliminated.' });
    expect(m.rejoin(12345, 3, T0)).toEqual({ ok: false, reason: 'Unknown player.' });
    m.state.tick = (JOIN_LAST_DAY - 1) * STEPS_PER_DAY + STEPS_PER_DAY - 1;
    expect(m.rejoin(m.players[0].id, 3, T0).ok).toBe(true);
    m.state.nations[3].alive = false;
    m.state.tick = JOIN_LAST_DAY * STEPS_PER_DAY;
    expect(m.rejoin(m.players[0].id, 4, T0)).toEqual({ ok: false, reason: 'The match is not taking more players.' });
  });
});

describe('submit', () => {
  test('ignores the nation in the order', () => {
    const m = running(2);
    const target = peaceWith(m, 2);
    const order = { type: 'declareWar', nation: 5, target } as Order;
    const r = m.submit(m.players[0].id, order, T0 + 1);
    expect(r).toEqual({ ok: true });
    expect(relationOf(m.state, 2, target)).toBe('war');
    expect(relationOf(m.state, 5, target)).not.toBe('war');
    expect(m.state.events.at(-1)).toMatchObject({ type: 'warDeclared', nation: 2, target });
    expect(order.nation).toBe(5); // the caller's object is not touched
  });

  test('an order with its own __proto__ key cannot reach another nation', () => {
    const m = running(2);
    const before = JSON.stringify(m.state.nations.filter((n) => n.id !== 2));
    const order = JSON.parse('{"type":"autoFood","on":true,"__proto__":{"nation":5,"alive":false}}') as Order;
    m.submit(m.players[0].id, order, T0 + 1);
    expect(JSON.stringify(m.state.nations.filter((n) => n.id !== 2))).toBe(before);
    expect(({} as Record<string, unknown>).nation).toBeUndefined();
    expect(Object.getPrototypeOf(order)).toBe(Object.prototype);
  });

  test('refuses junk and unknown players without throwing', () => {
    const m = running(2);
    expect(m.submit(999, { type: 'halt', nation: 2, army: 0 }, T0).ok).toBe(false);
    for (const junk of [null, undefined, 5, 'x', []]) expect(m.submit(m.players[0].id, junk as unknown as Order, T0).ok).toBe(false);
  });

  test('touches lastSeen and lastSeenTick', () => {
    const m = running(0);
    m.state.tick = 77;
    m.submit(m.players[0].id, { type: 'halt', nation: 0, army: 0 }, T0 + 500);
    expect(m.players[0]).toMatchObject({ lastSeen: T0 + 500, lastSeenTick: 77 });
  });

  test('is refused before the match has started, leaving the state untouched', () => {
    const m = fresh(2);
    const target = peaceWith(m, 2);
    const before = JSON.stringify(m.state);
    const r = m.submit(m.players[0].id, { type: 'declareWar', nation: 2, target }, T0 + 1);
    expect(r).toEqual({ ok: false, reason: 'The match has not started yet.' });
    expect(JSON.stringify(m.state)).toBe(before);
  });

  test('is refused once the match is over', () => {
    const m = running(0);
    m.state.tick = 80 * STEPS_PER_DAY - 1;
    m.runStep(T0);
    expect(m.status).toBe('over');
    expect(m.submit(m.players[0].id, { type: 'halt', nation: 0, army: 0 }, T0)).toEqual({ ok: false, reason: 'The match is over.' });
  });
});

describe('away players and the computer', () => {
  /** a running match whose tick is on nation 0's computer turn (tick 0 for nation 0) */
  test('computers play unclaimed nations and away players, not present players', () => {
    const present = running(0);
    const away = running(0);
    away.players[0].lastSeen = T0 - AWAY_MS;
    const unclaimed = running(1); // nation 0 is nobody's

    present.runStep(T0);
    away.runStep(T0);
    unclaimed.runStep(T0);

    expect(recruitingNation(present, 0)).toBe(false);
    expect(recruitingNation(away, 0)).toBe(true);
    expect(recruitingNation(unclaimed, 0)).toBe(true);
  });

  test('a returning away player is no longer run by the computer', () => {
    const m = running(0);
    const p = m.players[0];
    p.lastSeen = T0 - AWAY_MS;
    expect(m.isAway(p, T0)).toBe(true);
    m.touch(p.id, T0);
    expect(m.isAway(p, T0)).toBe(false);
    m.runStep(T0);
    expect(recruitingNation(m, 0)).toBe(false);
  });

  test('isAway turns on exactly after 24 hours', () => {
    const m = running(0);
    const p = m.players[0];
    expect(m.isAway(p, T0 + AWAY_MS - 1)).toBe(false);
    expect(m.isAway(p, T0 + AWAY_MS)).toBe(true);
  });

  test('computers only play on their own turn', () => {
    const m = running(1);
    m.state.tick = 1; // (1 + 0) % 36 != 0
    m.runStep(T0);
    expect(recruitingNation(m, 0)).toBe(false);
  });
});

describe('runStep', () => {
  test('does nothing while the match is waiting', () => {
    const m = fresh(0);
    expect(m.runStep(T0)).toEqual({ events: [], paper: null, over: false });
    expect(m.state.tick).toBe(0);
  });

  test('advances one step and reports no paper inside a day', () => {
    const m = running(0);
    const r = m.runStep(T0);
    expect(m.state.tick).toBe(1);
    expect(r.paper).toBeNull();
    expect(r.over).toBe(false);
  });

  test('reports the events of the step, including those stamped with the step\'s first tick', () => {
    const m = running(1);
    const target = peaceWith(m, 1);
    m.submit(m.players[0].id, { type: 'declareWar', nation: 1, target }, T0); // pushed at tick 0, between steps
    const r = m.runStep(T0);
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'warDeclared', nation: 1, target }));
    const again = m.runStep(T0);
    expect(again.events).not.toContainEqual(expect.objectContaining({ type: 'warDeclared', nation: 1, target }));
  });

  test('a paper is made exactly at each day change', () => {
    const m = running(0);
    const papers: number[] = [];
    for (let i = 0; i < 2 * STEPS_PER_DAY; i++) {
      const r = m.runStep(T0);
      if (r.paper) papers.push(m.state.tick);
    }
    expect(papers).toEqual([STEPS_PER_DAY, 2 * STEPS_PER_DAY]);
  }, 15000); // two days of the whole world with the computer playing: a second or two alone, more while the suite runs in parallel

  test('the paper is made from the day\'s events and yesterday\'s scores', () => {
    const m = running(1);
    const target = peaceWith(m, 1);
    m.submit(m.players[0].id, { type: 'declareWar', nation: 1, target }, T0);
    let paper = null;
    for (let i = 0; i < STEPS_PER_DAY; i++) paper = m.runStep(T0).paper ?? paper;
    expect(paper).not.toBeNull();
    expect(paper!.day).toBe(1);
    expect(paper!.wars).toContainEqual([Math.min(1, target), Math.max(1, target)]);
    expect(paper!.leaders.length).toBeGreaterThan(0);
    expect(paper!.headline).not.toBe('');
  });

  test('the match is over at day 80', () => {
    const m = running(0);
    m.state.tick = 80 * STEPS_PER_DAY - 1;
    const r = m.runStep(T0);
    expect(r.over).toBe(true);
    expect(r.paper).not.toBeNull();
    expect(m.status).toBe('over');
    expect(m.state.winner).toBe(0); // the only player holds the only group
  });

  test('a match with a winner is over', () => {
    const m = running(0);
    m.state.tick = 5 * STEPS_PER_DAY - 1;
    m.state.winner = 0;
    expect(m.runStep(T0).over).toBe(true);
    expect(m.status).toBe('over');
  });

  test('a winner set from outside on a day boundary ends the match with no paper and no changes', () => {
    const m = running(0);
    m.state.tick = STEPS_PER_DAY - 1; // the next step would cross a day
    m.state.winner = 0;
    const before = JSON.stringify(m.state);
    expect(m.runStep(T0)).toEqual({ events: [], paper: null, over: true });
    expect(m.status).toBe('over');
    expect(JSON.stringify(m.state)).toBe(before);
  });

  test('once over, runStep does nothing', () => {
    const m = running(0);
    m.state.tick = 80 * STEPS_PER_DAY - 1;
    m.runStep(T0);
    const tick = m.state.tick;
    expect(m.runStep(T0)).toEqual({ events: [], paper: null, over: true });
    expect(m.state.tick).toBe(tick);
  });
});

describe('awaySummary', () => {
  const ev = (e: Partial<GameEvent> & { type: GameEvent['type'] }, tick: number): GameEvent => ({ tick, ...e }) as GameEvent;

  test('keeps events since the player was last seen that the nation may see', () => {
    const m = running(0);
    const p = m.players[0];
    p.lastSeenTick = 100;
    const [a, b, c] = [m.state.nations[3].id, m.state.nations[4].id, m.state.nations[5].id];
    const events: GameEvent[] = [
      ev({ type: 'warDeclared', nation: a, target: b }, 50), // too old
      ev({ type: 'warDeclared', nation: a, target: b }, 120), // public
      ev({ type: 'proposed', nation: a, target: b, kind: 'peace' }, 130), // between others: secret
      ev({ type: 'proposed', nation: a, target: 0, kind: 'peace' }, 140), // to us
      ev({ type: 'starving', nation: c, deserted: 3 }, 150), // somebody else's
      ev({ type: 'starving', nation: 0, deserted: 3 }, 160), // ours
    ];
    const s = m.awaySummary(p, events);
    expect(s.since).toBe(100);
    expect(s.events.map((e) => e.tick)).toEqual([120, 140, 160]);
  });

  test('is empty when nothing happened', () => {
    const m = running(0);
    expect(m.awaySummary(m.players[0], [])).toEqual({ since: 0, events: [] });
  });
});

describe('info', () => {
  test('describes the match for one viewer', () => {
    const m = running(0);
    const bo = m.join('Bo', 1, T0);
    if (!bo.ok) throw new Error(bo.reason);
    const mine = m.info(m.creator);
    expect(mine).toEqual({
      code: m.code, name: 'Testworld', status: 'running', creator: true,
      players: [{ name: 'Anna', nation: 0 }, { name: 'Bo', nation: 1 }], joinUntilDay: JOIN_LAST_DAY,
      map: 'world', maxPlayers: 60, open: false, cards: true, bounty: true, levelDays: [5, 12, 22],
    });
    expect(m.info(bo.player.id).creator).toBe(false);
    expect(m.info(null).creator).toBe(false);
  });
});

describe('teams', () => {
  const settings = { ...DEFAULT_SETTINGS, maxPlayers: 4, teams: 2 as const };
  function game(): Match {
    const r = createMatch('Two teams', 'Anna', 0, 3, T0, settings);
    if (!r.ok) throw new Error(r.reason);
    return r.match;
  }

  test('a player chooses a side, or gets the one with fewest, until both are full', () => {
    const m = game();
    expect(m.join('Bo', 1, T0, 1).ok).toBe(true);
    expect(m.join('Cy', 2, T0, 1)).toEqual({ ok: false, reason: 'That team is full.' });
    expect(m.join('Cy', 2, T0, 3 as never)).toEqual({ ok: false, reason: 'No such team.' });
    expect(m.join('Cy', 2, T0).ok).toBe(true);
    expect(m.join('Di', 3, T0).ok).toBe(true);
    expect(m.info(null).players.map((p) => p.team)).toEqual([1, 1, 2, 2]);
    expect([m.info(null).teams, m.full]).toEqual([2, true]);
    expect([relationOf(m.state, 0, 1), relationOf(m.state, 2, 3)]).toEqual(['alliance', 'alliance']);
    expect(relationOf(m.state, 0, 2)).not.toBe('alliance');
  });

  test('whoever takes a new country stays in the team', () => {
    const m = game();
    m.join('Bo', 1, T0);
    m.start();
    m.state.nations[1].alive = false;
    expect(m.rejoin(m.players[1].id, 5, T0).ok).toBe(true);
    expect([m.state.nations[1].team, m.state.nations[5].team]).toEqual([undefined, 2]);
  });

  test('a join that could not be stored leaves no trace', () => {
    const m = game(), r = m.join('Bo', 1, T0, 1);
    if (!r.ok) throw new Error(r.reason);
    m.undoJoin(r.player);
    expect([m.players.length, m.state.nations[1].isHuman, m.state.nations[1].team, relationOf(m.state, 0, 1)]).toEqual([1, false, undefined, 'peace']);
  });
});
