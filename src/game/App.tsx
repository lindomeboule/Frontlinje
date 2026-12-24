// The game screen: the world map with its armies, the top bar, the country panel and the start screen.
// It reads the game only through viewFor and changes it only through orders given to the loop.
import { hasHeroes } from '../world/eras';
import { eraOf } from '../world/scenarios';
import { eraNow, setEra } from './era';
import { inTime, setDayLength } from './realTime';
import { Menu, Newspaper as PaperIcon, Trophy } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Countdown } from './ui/Countdown';
import { GameLoop, realDayMs, UI_SPEEDS } from '../app/loop';
import { addPaper, readPapers, savePapers } from '../app/soloPapers';
import type { Newspaper } from '../match/newspaper';
import { Newspaper as PaperPage, NewspaperBody } from './ui/Newspaper';
import { FinalePage } from './ui/FinalePage';
import { FirstSteps, type Step } from './ui/FirstSteps';
import type { Jump } from './ui/jump';
import { ToDoButton, ToDoPanel } from './ui/ToDo';
import { BattleReports } from './ui/BattleReport';
import { GroupCard } from './ui/GroupCard';
import { missedSteps, readClock, saveClock } from '../app/soloClock';
import type { AwaySummary } from '../match/protocol';
import { AwaySummary as AwayDialog } from './ui/AwaySummary';
import { clearOldMapNotice, clearSave, loadFromBrowser, readOldMapNotice, saveToBrowser } from '../app/save';
import {
  createWorldGame, colorNations, project, CHALLENGE_RULES, SOLO_RULES, STEPS_PER_DAY, viewFor,
  type GameState, type NationView, type Order, type Trade,
} from '../sim';
import { layoutOf, leadOf, OUTSIDE_COLOR, playableOn, startOwners, worldOf, type MapId } from '../world/scenarios';
import { OLD_MAP_TEXT, WORLD } from '../world/world';
import { countryInfo, diplomacyOrder } from './countryInfo';
import { type DiplomacyAction } from './diplomacy';
import { marchToArmy, type Aim, type Selection } from './input';
import { SettingsButton, SettingsDialog } from './ui/SettingsDialog';
import { useSounds } from './useSounds';
import { useSurprise } from './useSurprise';
import { TellUsButton } from './ui/TellUs';
import { guideFor } from './guide';
import { GuideRing } from './ui/GuideRing';
import { LowStores } from './ui/LowStores';
import { useSent } from './ui/SentLine';
import { KeysDialog, useKeys, type KeyActions } from './ui/keys';
import { BottomLine, LeftColumn } from './ui/DesktopFrame';
import { wholeCountry } from './ui/WholeCountry';
import { MobileShell } from './mobile/MobileShell';
import { useIsPhone } from './mobile/useIsPhone';
import { StartScreen } from './StartScreen';
import { calendarDate, concernsMe, distanceFrom, nearbyNations, stateContext, TERRAIN_NAME } from './text';
import { marchOrders, trackMarchOrders } from './map/routeOrders';
import {
  CLICK_TO_MARCH, FIRST_PAPER_COMES, NO_PAPER_THAT_DAY, THE_PAPER, UNKNOWN_NATION, PICK_HERE, END_LABEL, endBody, endTitle, GAME_BROKE, HINT_DESKTOP, HINT_HERO, HINT_PHONE, LOOK_AT_MAP, MENU, NEW_GAME, PAUSED, provinceHint, provincesToChoose, relationText, SCOREBOARD, YOU_LEAD, COMPUTER_ONLY,
} from './screenText';
import { theNation } from '../sim/names';
import { ViewThrottle } from './refresh';
import { ArmyCard } from './ui/ArmyCard';
import { HeroesBody, HeroesButton, HeroesPanel } from './ui/Heroes';
import { usePick } from './map/usePick';
import type { Found, MapPlace } from './mapSearch';
import { MapSearch, SearchButton } from './ui/MapSearch';
import { CountryPanel, type CountryInfo } from './ui/CountryPanel';
import { Inbox } from './ui/Inbox';
import { ScoreBody, ScorePanel } from './ui/ScorePanel';
import { goodsStatus } from './goods';
import type { OnMarket } from './ui/Market';
import { TopBar, type GameSpeed } from './ui/TopBar';
import { WorldMap, type ArmyMarker, type WorldMapProps } from './WorldMap';
import { armyMarker, provinceMarks, provinceMarksKey } from './map/marks';
import { gameMapProps, harbourProvinces } from './map/mapProps';
import { marchOdds } from './map/odds';
import { nationSides } from './map/relations';
import { STOCK_NAME } from './words';

const SWEDEN = Math.max(0, WORLD.nations.findIndex((n) => n.name === 'Sweden'));
/** the screen is redrawn at most this often while time runs; orders and clicks redraw at once */
const VIEW_EVERY_MS = 150;
/** time a frame may give to playing the game, ms */
const STEP_BUDGET_MS = 12;
const NONE: Selection = { army: null, province: null };

const isWorldGame = (s: GameState) => s.provinces.length === worldOf(s.map).provinces.length && s.nations.length === worldOf(s.map).nations.length;
const humanOf = (s: GameState) => s.nations.find((n) => n.isHuman)?.id ?? 0;

/** what the end dialog says of the winner: who (null when you are out), its allies by name, and the points together */
function endFacts(view: NationView): [{ name: string } | null, string[], number] {
  if (view.winner === null) return [null, [], 0];
  const won = [...view.events].reverse().find((e) => e.type === 'victory' && e.nation === view.winner);
  const allies = won && won.type === 'victory' ? won.allies : [];
  const points = [view.winner, ...allies].reduce((sum, id) => sum + (view.scores[id]?.total ?? 0), 0);
  return [view.nations[view.winner], allies.map((id) => theNation(view.nations[id].name)), points];
}

function readSave(): GameState | null {
  const s = loadFromBrowser();
  return s && isWorldGame(s) && s.winner === null ? s : null;
}

export function App() {
  const [phase, setPhase] = useState<'start' | 'play'>('start');
  const [saved, setSaved] = useState<GameState | null>(readSave);
  const [choice, setChoice] = useState(SWEDEN);
  const [mapId, setMapId] = useState<MapId>('world');
  const [challenge, setChallenge] = useState(false);
  const [startFocus, setStartFocus] = useState(0);
  const [message, setMessage] = useState<string | null>(() => (readOldMapNotice() ? OLD_MAP_TEXT : null));
  // the notice about a closed game is shown once: gone from the store as soon as the screen has it
  useEffect(() => clearOldMapNotice(), []);

  const loopRef = useRef<GameLoop | null>(null);
  const meRef = useRef(0);
  const dirty = useRef(true);
  const [view, setView] = useState<NationView | null>(null);
  setEra(eraOf(view?.map)); // before anything is drawn
  const [gear, setGear] = useState<GameSpeed>(0);
  const lastGear = useRef<GameSpeed>(1);
  const gearRef = useRef<GameSpeed>(0);
  gearRef.current = gear;
  /** the tick the player left at, while what was missed since then is played */
  const leftAt = useRef<number | null>(null);
  const [catching, setCatching] = useState(0);
  const [away, setAway] = useState<AwaySummary | null>(null);
  /** the game and the moment it was left, always together */
  const keep = useCallback((s: GameState) => {
    saveToBrowser(s);
    saveClock(gearRef.current);
  }, []);
  /** what has been missed since the page was left is to be played */
  const comeBack = useCallback((loop: GameLoop) => {
    const steps = missedSteps(readClock(), Date.now());
    if (steps < 1 || loop.state.winner !== null) return;
    leftAt.current ??= loop.state.tick;
    loop.behind += steps;
    saveClock(gearRef.current);
  }, []);
  const [selection, setSelection] = useState<Selection>(NONE);
  /** the choice that means the whole country, not the capital it points at; any other choice ends it */
  const [country, setCountry] = useState<Selection | null>(null), whole = country !== null && country === selection;
  const [focus, setFocus] = useState(0);
  const [searching, setSearching] = useState(false);
  const [place, setPlace] = useState<MapPlace | null>(null);
  /** goes up when the stores in the top bar are clicked: the country file opens at its economy */
  const [economy, setEconomy] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [dayProgress, setDayProgress] = useState(0);
  const [endSeen, setEndSeen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [heroesOpen, setHeroesOpen] = useState(false);
  const [toDoOpen, setToDoOpen] = useState(false);
  /** several own armies chosen with a box */
  const [group, setGroup] = useState<readonly number[]>([]);
  const [jump, setJump] = useState<Jump | null>(null);
  const [preferTracks, setPreferTracks] = useState(false);
  const phone = useIsPhone();
  const [papers, setPapers] = useState<Newspaper[]>([]);
  /** the day of the paper on show */
  const [paperDay, setPaperDay] = useState<number | null>(null);
  const [missionSeen, setMissionSeen] = useState(false);
  /** the first step that waits to be done, while the first steps are shown */
  const [nextStep, setNextStep] = useState<Step | null>(null);
  // on a phone the province's file lies over the army that is to be shown next: it is put away, once what was ordered has been seen
  useEffect(() => {
    if (nextStep !== 'march' || !phone) return;
    const t = window.setTimeout(() => {
      setSelection((s) => (s.province === null ? s : NONE));
      setFocus((n) => n + 1);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [nextStep, phone]);
  /** the phone: goes up to bring the stores forward */
  const [showStores, setShowStores] = useState(0);

  const flash = useCallback((text: string) => {
    setNote(text);
    window.setTimeout(() => setNote((n) => (n === text ? null : n)), 3500);
  }, []);

  const start = useCallback(
    (state: GameState, resume = false) => {
      loopRef.current = new GameLoop(state, { onRejected: (_o, reason) => flash(reason), onDay: (s, events, yesterday) => {
        keep(s);
        setPapers((all) => {
          const next = addPaper(all, s, events, yesterday);
          savePapers(s.seed, next);
          return next;
        });
      } });
      setPapers(resume ? readPapers(state.seed) : []);
      setPaperDay(null);
      meRef.current = humanOf(state);
      setView(viewFor(state, meRef.current));
      setSelection(NONE);
      setAway(null);
      const clock = resume ? readClock() : null;
      if (clock) comeBack(loopRef.current);
      gearRef.current = clock?.gear ?? 0;
      setGear(gearRef.current);
      keep(state);
      setEndSeen(false);
      setScoreOpen(false);
      setPhase('play');
      setFocus((f) => f + 1);
    },
    [flash, keep, comeBack],
  );

  const toMenu = () => {
    const loop = loopRef.current;
    if (loop) {
      loop.speed = 0;
      if (loop.state.winner === null) keep(loop.state);
    }
    loopRef.current = null;
    setGear(0);
    setSaved(readSave());
    setChoice(loop ? meRef.current : SWEDEN);
    setPhase('start');
  };

  // the clock
  useEffect(() => {
    const loop = loopRef.current;
    if (!loop) return;
    loop.speed = gear === 0 ? 0 : UI_SPEEDS[gear];
    if (loop.state.winner === null) keep(loop.state);
  }, [gear, phase, keep]);

  useEffect(() => {
    if (phase !== 'play') return;
    let raf = 0, prev = performance.now();
    const throttle = new ViewThrottle(VIEW_EVERY_MS);
    let drew = false;
    const frame = (now: number) => {
      const loop = loopRef.current;
      if (drew) throttle.took(now - prev);
      drew = false;
      try {
        if (loop) {
          const behind = loop.behind > 0;
          const ran = behind ? loop.catchUp(30) : loop.advance(now - prev, STEP_BUDGET_MS);
          if (behind) {
            setCatching(loop.behind);
            if (loop.behind === 0) {
              const v = viewFor(loop.state, meRef.current), since = leftAt.current ?? loop.state.tick;
              leftAt.current = null;
              dirty.current = true;
              setAway({ since, events: v.events.filter((e) => e.tick >= since && concernsMe(v, e, nearbyNations(v))) });
              if (loop.state.winner === null) keep(loop.state);
            }
          }
          if (throttle.due(now, ran, dirty.current)) {
            dirty.current = false;
            drew = true;
            setView(viewFor(loop.state, meRef.current));
            setDayProgress((loop.state.tick % STEPS_PER_DAY) / STEPS_PER_DAY);
          }
        }
      } catch (error) {
        // a game that cannot be run is dropped with its save, and a new one offered
        console.error(error);
        loopRef.current = null;
        clearSave();
        setSaved(null);
        setMessage(GAME_BROKE);
        setPhase('start');
        return;
      }
      prev = now;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onHide = () => {
      const loop = loopRef.current;
      if (!loop || loop.state.winner !== null) return;
      if (document.hidden) keep(loop.state);
      else {
        prev = performance.now(); // the time away is counted by the clock on the wall, not by the frame that did not come
        comeBack(loop);
      }
    };
    const onLeave = () => {
      const loop = loopRef.current;
      if (loop && loop.state.winner === null && !document.hidden) keep(loop.state);
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [phase, keep, comeBack]);

  const canOrder = !!view && view.winner === null && !!view.nations[view.me]?.alive;
  const send = useCallback((o: Order): boolean => {
    const loop = loopRef.current;
    if (!loop) return false;
    dirty.current = true;
    return loop.submit(o).ok;
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closePaper = useCallback(() => setPaperDay(null), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const { order, dialog: surprise } = useSurprise(view, useSounds(view, send), false, () => setSelection(NONE));

  /** lets go of what is chosen; with nothing chosen it closes the list that is open. A dialog on top takes its own Escape. */
  const escape = useRef(() => {});
  escape.current = () => {
    if (selection.army !== null || selection.province !== null) return setSelection(NONE);
    if (document.querySelector('[role=dialog], [role=alertdialog]')) return;
    setToDoOpen(false);
    setHeroesOpen(false);
    setScoreOpen(false);
  };

  // keys: space pauses and resumes, Escape lets go of what is selected
  useEffect(() => {
    if (phase !== 'play') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.target instanceof HTMLButtonElement) e.target.blur();
        setGear((g) => {
          if (g !== 0) lastGear.current = g;
          return g === 0 ? lastGear.current : 0;
        });
      } else if (e.code === 'Escape' && !e.defaultPrevented) escape.current(); // an open phone sheet takes Escape first
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  // ---- what the map shows ----
  const ownerKey = view ? view.provinces.map((p) => p.owner).join(',') : '';
  const owners = useMemo(() => (view ? view.provinces.map((p) => p.owner) : worldOf(mapId).provinces.map((p) => p.nation)), [ownerKey, mapId]); // eslint-disable-line react-hooks/exhaustive-deps
  const startLand = useMemo(() => startOwners(mapId), [mapId]);
  const worldColors = useMemo(() => colorNations(worldOf(mapId), layoutOf(mapId).owners).map((c, n) => (layoutOf(mapId).sizes[n] ? c : OUTSIDE_COLOR)), [mapId]);
  const colors = useMemo(() => (view ? view.nations.map((n) => n.color) : worldColors), [view?.nations.length, worldColors]); // eslint-disable-line react-hooks/exhaustive-deps
  const sideKey = view ? view.nations.map((n) => n.relation ?? '-').join(',') + '/' + view.me : '';
  const sides = useMemo(() => (view ? nationSides(view) : undefined), [sideKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // the land never changes in a match: the terrain decoration is made once
  const terrainKey = view ? view.provinces.map((p) => p.terrain[0]).join('') : '';
  const terrain = useMemo(() => (view ? view.provinces.map((p) => p.terrain) : undefined), [terrainKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const marksKey = view ? provinceMarksKey(view) : '';
  const provMarks = useMemo(() => (view ? provinceMarks(view) : undefined), [marksKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // the harbours standing by the capitals follow the buildings, so they change with the marks and not with every step
  const harbours = useMemo(() => (view ? harbourProvinces(view) : undefined), [marksKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const fogKey = view ? view.provinces.filter((p) => !p.visible).map((p) => p.id).join(',') : '';
  const fogged = useMemo(() => new Set(fogKey ? fogKey.split(',').map(Number) : []), [fogKey]);
  const selectedArmy = view && selection.army !== null ? (view.armies.find((a) => a.id === selection.army) ?? null) : null;

  useEffect(() => {
    if (selection.army !== null && view && !selectedArmy) setSelection(NONE);
  }, [selection.army, view, selectedArmy]);

  // march and building times are told in real time at this speed; paused as at the slow one, like the countdown
  const dayMs = realDayMs(UI_SPEEDS[gear === 0 ? 1 : gear]);
  setDayLength(dayMs);
  const markers = useMemo<ArmyMarker[]>(() => {
    if (!view) return [];
    return view.armies.map((a) => ({ ...armyMarker(view, a, { selected: a.id === selection.army, canOrder }), ...(group.includes(a.id) ? { chosen: true as const } : {}) }));
  }, [view, selection.army, canOrder, group, dayMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const grouped = useMemo(() => (view ? view.armies.filter((a) => a.owner === view.me && group.includes(a.id)) : []), [view, group]);
  const onBox = (ids: number[]) => {
    pick.end();
    setGroup(ids.length > 1 ? ids : []);
    setSelection(ids.length === 1 ? { army: ids[0], province: null } : NONE);
  };
  // choosing something else lets go of them
  useEffect(() => {
    if (selection.army !== null || selection.province !== null) setGroup([]);
  }, [selection.army, selection.province]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setGroup([]);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const sent = useSent(view);
  /** opens a list at the right, or closes it when it is the one in sight; a country open over it is put aside */
  const show = (what: 'toDo' | 'heroes' | 'score') => {
    const behind = selection.province !== null;
    setToDoOpen((o) => what === 'toDo' && (!o || behind));
    setHeroesOpen((o) => what === 'heroes' && (!o || behind));
    setScoreOpen((o) => what === 'score' && (!o || behind));
    setSelection(NONE);
  };
  const [keysOpen, setKeysOpen] = useState(false);
  const closeKeys = useCallback(() => setKeysOpen(false), []);
  const keys: KeyActions = {
    c: () => onFocusHome(),
    ...(canOrder ? { t: () => show('toDo') } : {}),
    ...(hasHeroes(eraNow()) ? { h: () => show('heroes') } : {}),
    p: () => show('score'),
    n: () => openPaper(),
    1: () => onSpeed(1), 2: () => onSpeed(2), 3: () => onSpeed(3), 4: () => onSpeed(4),
    f: () => setSearching(true),
    '?': () => setKeysOpen(true),
  };
  useKeys(keys, !phone && phase === 'play');
  const pick = usePick(view, selectedArmy, canOrder, order);

  /** the chosen army, or armies, are to go to a province; with nobody chosen it is opened */
  const goTo = (p: number | null) => {
    if (!view) return;
    if (grouped.length > 1) {
      // each goes its own way there; those in battle or already there stay
      if (p !== null && canOrder) {
        const orders = grouped.filter((a) => !a.inBattle && !a.retreating && (a.at !== p || a.path.length)).map((a) => marchOrders(view.me, a, p, preferTracks)[0]);
        sent.note(...orders);
        for (const o of orders) void order(o);
      }
      setGroup([]);
      return;
    }
    // aiming a special order: this click is its target (or ends the aim); nothing else happens
    if (pick.picking) {
      const r = p === null ? (pick.end(), null) : pick.click(p);
      if (r?.order && order(r.order) && r.order.type === 'sail') setSelection(NONE);
      return;
    }
    if (p !== null && selectedArmy && selectedArmy.owner === view.me && canOrder) {
      // a march order given is done with: let go of the army, so the next click opens a country again
      const o = marchOrders(view.me, selectedArmy, p, preferTracks)[0];
      sent.note(o);
      if (order(o)) setSelection(NONE);
      return;
    }
    setSelection(p === null ? NONE : { army: null, province: p });
    if (p !== null) setScoreOpen(false), setHeroesOpen(false), setToDoOpen(false);
  };

  /** a click on a track line: march to the province at its far end, the first new step by the track */
  const onTrack = (to: number) => {
    if (pick.picking) return pick.end();
    if (!view || !selectedArmy || selectedArmy.owner !== view.me || !canOrder || selectedArmy.inBattle) return;
    const [move, route] = trackMarchOrders(view.me, selectedArmy, to, preferTracks);
    sent.note(move);
    if (!order(move)) return;
    order(route);
    setSelection(NONE);
  };

  const goToArmy = (id: number) => {
    if (!view) return;
    // several are chosen: the place this one stands at is where they are to go
    if (grouped.length > 1) return goTo(view.armies.find((a) => a.id === id)?.at ?? null);
    // aiming: an enemy army is a click on its coast, never a march; an own army only ends the aim and is selected
    const clicked = view.armies.find((a) => a.id === id);
    if (pick.picking && clicked && clicked.owner !== view.me) {
      const r = pick.clickArmy(clicked);
      if (r?.order) {
        const o = r.order;
        const sail = o.type === 'sail';
        const sent = order(o);
        if (sail) Promise.resolve(sent).then((ok) => ok && setSelection(NONE));
      }
      return;
    }
    pick.end();
    const o = marchToArmy(view, selection, id, canOrder);
    if (!o) return setSelection({ army: id, province: null });
    sent.note(o);
    if (order(o)) setSelection(NONE);
  };

  /** the right mouse button gives the order; the left one only chooses, unless a special order is being aimed */
  const onOrder = (aim: Aim) => (aim.army !== undefined ? goToArmy(aim.army) : aim.track !== undefined ? onTrack(aim.track) : goTo(aim.province ?? null));
  const onProvince = (p: number | null) => {
    if (pick.picking) return goTo(p);
    setGroup([]);
    setSelection(p === null ? NONE : { army: null, province: p });
    if (p !== null) setScoreOpen(false), setHeroesOpen(false), setToDoOpen(false);
  };
  const onArmy = (id: number) => {
    if (pick.picking) return goToArmy(id);
    setGroup([]);
    setSelection({ army: id, province: null });
  };

  /** a place from the search: the map goes there, and its country is opened */
  const onFind = (f: Found) => {
    pick.end();
    setScoreOpen(false);
    setHeroesOpen(false);
    setToDoOpen(false);
    setSelection({ army: null, province: f.province });
    setPlace((p) => ({ province: f.province, country: f.kind === 'country', n: (p?.n ?? 0) + 1 }));
  };

  /** a province chosen in the list of what waits: the map goes there and its orders are shown. The list stays behind the panel. */
  const onToDo = (province: number, to?: 'build' | 'recruit') => {
    pick.end();
    setSelection({ army: null, province });
    setPlace((p) => ({ province, country: false, n: (p?.n ?? 0) + 1 }));
    if (to) setJump({ to, at: Date.now() });
  };
  const onToDoArmy = (army: number) => {
    const at = view?.armies.find((a) => a.id === army)?.at;
    if (at === undefined) return;
    pick.end();
    setSelection({ army, province: null });
    setPlace((p) => ({ province: at, country: false, n: (p?.n ?? 0) + 1 }));
  };

  const onArmyDrop = (o: Order) => {
    pick.end();
    sent.note(o);
    if (order(o)) setSelection(NONE);
  };

  const describe = (p: number): string | undefined => {
    if (!view) return undefined;
    if (pick.picking) return pick.candidates?.has(p) ? PICK_HERE : undefined;
    if (selectedArmy && selectedArmy.owner === view.me && canOrder && !selectedArmy.inBattle) return marchOdds(view, selectedArmy, p, preferTracks)?.text ?? CLICK_TO_MARCH;
    const pv = view.provinces[p];
    const owner = view.nations[pv.owner];
    return provinceHint(relationText(pv.owner === view.me, owner?.relation), TERRAIN_NAME[pv.terrain], STOCK_NAME[pv.resource]);
  };

  // ---- the country panel ----
  const info = useMemo<CountryInfo | null>(
    () => {
      const one = view && selection.province !== null ? countryInfo(view, selection.province, canOrder, order) : null;
      return one && whole ? wholeCountry(one, view!.provinces[selection.province!].name, () => onToDo(selection.province!, 'build')) : one;
    },
    [view, selection.province, whole, canOrder, order, dayMs], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const onDiplomacy = (action: DiplomacyAction, target: number, trade?: Trade, days?: number) => {
    const o = view ? diplomacyOrder(view, action, target, trade, days) : null;
    if (o) void order(o);
  };

  // ---- the start screen ----
  if (phase === 'start' || !view) {
    const savedNation = saved ? saved.nations[humanOf(saved)] : null;
    return (
      <div className="flex h-full flex-col">
        <main className="relative min-h-0 flex-1 overflow-hidden">
          <WorldMap
            map={mapId}
            world={worldOf(mapId)}
            owners={startLand}
            colors={worldColors}
            player={choice}
            selectedNation={choice}
            selectedProvince={null}
            onSelect={(p) => {
              if (p === null || !playableOn(startLand[p], mapId)) return;
              setChoice(startLand[p]);
              setStartFocus((f) => f + 1);
            }}
            focusPlayer={startFocus}
            touch={phone}
            describe={(p) => (startLand[p] === layoutOf(mapId).nowhere ? undefined : !playableOn(startLand[p], mapId) ? COMPUTER_ONLY : provincesToChoose(layoutOf(mapId).sizes[startLand[p]]))}
          />
          <StartScreen
            map={mapId}
            onMap={(m) => {
              setMapId(m);
              setChoice(leadOf(m));
            }}
            choice={choice}
            onChoose={(n) => {
              setChoice(n);
              setStartFocus((f) => f + 1);
            }}
            challenge={challenge}
            onChallenge={setChallenge}
            onStart={() => {
              setMessage(null);
              start(createWorldGame(worldOf(mapId), { seed: Date.now() >>> 0, human: choice, rules: challenge ? CHALLENGE_RULES : SOLO_RULES, map: mapId }));
            }}
            saved={savedNation && saved ? { nation: savedNation.name, date: calendarDate(saved.tick, saved.map), begun: saved.tick > 0 } : null}
            onContinue={() => {
              if (!saved) return;
              setMessage(null);
              start(saved, true);
            }}
            message={message}
          />
        </main>
      </div>
    );
  }

  // ---- the game ----
  const me = view.nations[view.me];
  const over = view.winner !== null || !me?.alive;
  const onSpeed = (g: GameSpeed) => {
    if (g !== 0) lastGear.current = g;
    setGear(g);
  };
  const onFocusHome = () => {
    setFocus((f) => f + 1);
    setScoreOpen(false);
    if (!me) return;
    const home = { army: null, province: me.capital };
    setSelection(home);
    setCountry(home);
  };
  const onMarket: OnMarket = (good, amount) => order({ type: 'market', nation: view.me, good, amount });
  const onAutoFood = (on: boolean) => order({ type: 'autoFood', nation: view.me, on });
  const onStores = () => {
    onFocusHome();
    setEconomy((n) => n + 1);
  };
  const guide = guideFor(canOrder ? nextStep : null, view, selection, phone);
  const mapProps: WorldMapProps = gameMapProps(view, {
    world: worldOf(view.map), owners, colors, sides, marks: provMarks, harbours, terrain, fogged, selection, focus, place, markers, describe, candidates: pick.candidates,
    onSelect: onProvince, onArmyClick: onArmy, onOrder, onArmyDrop, onBox, preferTracks, guide: guide.map,
  });
  // four real hours at the slow speed; paused it stands still
  const countdown = !over && <Countdown left={() => loopRef.current?.untilNewDay(UI_SPEEDS[gear === 0 ? 1 : gear]) ?? 0} />;
  const ribbon = gear === 0 && !over && (
    <div className={`pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 ${phone ? 'top-2' : 'top-3'}`} role="status">
      <div className={`pause-ribbon font-display font-semibold tracking-[0.2em] text-amber-50 ${phone ? 'px-7 py-0.5 text-[13px]' : 'px-10 py-1 text-[17px]'}`}>{PAUSED}</div>
    </div>
  );
  const awayDialog = catching > 0 ? (
    <div role="status" className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
      Playing what happened while you were away… {inTime(catching / 6)} left
    </div>
  ) : away && <AwayDialog view={view} away={away} onClose={() => setAway(null)} onGo={onToDo} />;
  const firstHint = gear === 0 && view.tick === 0 && selection.province === null && selection.army === null;
  const finale = view.finale && !endSeen ? <FinalePage view={view} finale={view.finale} onClose={() => setEndSeen(true)} /> : null;
  const nameOf = (id: number) => view.nations[id]?.name ?? UNKNOWN_NATION;
  const openPaper = () => (view.finale ? setEndSeen(false) : latest ? setPaperDay((d) => (d === null ? latest.day : null)) : flash(FIRST_PAPER_COMES));
  const latest = papers.at(-1), paper = papers.find((p) => p.day === paperDay) ?? latest;
  const paperProps = paper && latest && { paper, nameOf, latestDay: latest.day, loading: false, distance: distanceFrom(view), onDay: (d: number) => (papers.some((p) => p.day === d) ? setPaperDay(d) : flash(NO_PAPER_THAT_DAY)) };
  const onStep = (s: Step) => {
    if (s === 'time') return; // the ring stands on the button
    if (s === 'mission') setMissionSeen(true);
    if (s === 'march') setSelection(NONE), setFocus((f) => f + 1);
    else {
      onFocusHome();
      setCountry(null); // the capital itself
      setJump({ to: s, at: Date.now() });
    }
  };
  const firstSteps = canOrder && <FirstSteps view={view} looked={missionSeen || scoreOpen} onStep={onStep} onNext={setNextStep} started={gear !== 0} compact={phone} />;
  const endDialog = finale ?? (over && !endSeen && !view.finale && (
    <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/45 p-4">
      <section role="dialog" aria-label={END_LABEL} className="wood-frame max-h-full w-[min(92vw,420px)] overflow-y-auto rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="parchment rounded-[2px] p-5 text-center text-ink">
          <h2 className="font-display text-[28px] font-bold">
            {endTitle(view.winner === null ? 'out' : view.winner === view.me || me?.alliedWith.includes(view.winner) ? 'won' : 'lost', view.winner === null ? '' : view.nations[view.winner].name)}
          </h2>
          <p className="mt-2 font-body text-[16px]">
            {endBody(...endFacts(view))}
          </p>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => setEndSeen(true)} className="h-11 flex-1 rounded-sm border border-ink/40 font-display text-[14px] font-semibold hover:bg-ink/10">
              {LOOK_AT_MAP}
            </button>
            <button
              type="button"
              onClick={() => {
                clearSave();
                loopRef.current = null;
                setSaved(null);
                setPhase('start');
              }}
              className="h-11 flex-1 rounded-sm seal font-display text-[14px] font-semibold text-amber-50"
            >
              {NEW_GAME}
            </button>
          </div>
        </div>
      </section>
    </div>
  ));

  if (phone) {
    return (
      <MobileShell
        view={view}
        world={worldOf(view.map)}
        mapProps={mapProps}
        selection={selection}
        onSelection={setSelection}
        grouped={grouped}
        onUngroup={() => setGroup([])}
        onFind={onFind}
        onToDo={onToDo}
        leaveNote="It is saved"
        showStores={showStores}
        jump={jump}
        onSettings={() => setSettingsOpen(true)}
        order={order}
        canOrder={canOrder}
        countryInfo={countryInfo}
        onDiplomacy={onDiplomacy}
        onMarket={onMarket}
        onAutoFood={onAutoFood}
        topBar={{
          date: calendarDate(view.tick, view.map),
          countdown,
          dayProgress,
          gold: view.stock.money,
          speed: gear,
          onSpeed,
          onMenu: toMenu,
          onFocusHome,
        }}
        tabs={['map', 'armies', 'realm', 'paper', 'post']}
        extraTabs={{
          noPaper: !paperProps,
          paper: paperProps ? <div className="-mx-3 flex flex-col text-ink"><NewspaperBody {...paperProps} /></div> : <p className="pt-1 font-body text-[15px] italic text-ink/75">{FIRST_PAPER_COMES}</p>,
          realmTabs: [
            ...(hasHeroes(eraNow()) ? [{ id: 'heroes', label: 'Heroes', body: <HeroesBody view={view} order={canOrder ? order : undefined} /> }] : []),
            { id: 'score', label: 'Score', body: <ScoreBody view={view} /> },
          ],
        }}
        overlay={
          <>
            <div className="hidden group-data-[sheet=closed]:block">{ribbon}</div>
            <div className="absolute inset-x-0 top-10 z-20 flex flex-col items-center gap-2 px-3">
              <div className="w-full max-w-[480px] space-y-2 group-data-[sheet=full]:hidden">{canOrder && <LowStores view={view} onMarket={onMarket} onStores={() => setShowStores((n) => n + 1)} />}{firstSteps}</div>
              {guide.ring && <GuideRing ring={guide.ring} />}
              {firstHint && (
                <div className="hidden parchment w-full group-data-[sheet=full]:hidden max-w-[480px] rounded-sm border border-amber-600/50 px-4 py-3 font-body text-[15px] text-ink shadow-xl">
                  {YOU_LEAD} <b>{me ? theNation(me.name) : ''}</b>. {hasHeroes(eraNow()) ? HINT_PHONE : HINT_PHONE.replace(HINT_HERO, '')}
                </div>
              )}
              {note && (
                <div role="status" className="rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
                  {note}
                </div>
              )}
            </div>
            {awayDialog}
            {endDialog}
            {surprise}
        <BattleReports view={view} />
            {settingsOpen && <SettingsDialog onClose={closeSettings} />}
          </>
        }
      />
    );
  }

  return (
    <div className="flex h-full flex-col">
      <TopBar
        date={calendarDate(view.tick, view.map)}
        countdown={countdown}
        dayProgress={dayProgress}
        nationName={me?.name ?? null}
        gold={view.stock.money}
        goldPerDay={view.income.money}
        goods={goodsStatus(view)}
        speed={gear}
        onSpeed={onSpeed}
        onFocusHome={onFocusHome}
        onStores={onStores}
        right={
          <>
            <SearchButton open={searching} onClick={() => setSearching((o) => !o)} />
            {canOrder && <ToDoButton view={view} open={toDoOpen} onClick={() => show('toDo')} />}
            {hasHeroes(eraNow()) && <HeroesButton
              view={view}
              open={heroesOpen}
              onClick={() => show('heroes')}
            />}
            <button
              type="button"
              onClick={() => show('score')}
              aria-label={SCOREBOARD}
              title={SCOREBOARD}
              aria-pressed={scoreOpen}
              className={`flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light ${scoreOpen ? 'text-amber-400' : 'text-amber-100/90'}`}
            >
              <Trophy className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>Points</span>
            </button>
            <button type="button" onClick={openPaper} aria-label={THE_PAPER} title={THE_PAPER} aria-pressed={paperDay !== null} className={`flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light ${paperDay !== null ? 'text-amber-400' : 'text-amber-100/90'}`}>
              <PaperIcon className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>Paper</span>
            </button>
            <TellUsButton />
            <SettingsButton onClick={() => setSettingsOpen(true)} />
            <button type="button" onClick={toMenu} aria-label={MENU} title={MENU} className="flex h-11 w-11 items-center justify-center rounded-sm text-amber-100/90 hover:bg-wood-light">
              <Menu className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>Leave</span>
            </button>
          </>
        }
      />
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <WorldMap {...mapProps} />
        {searching && <div className="absolute left-1/2 top-3 z-30 w-[380px] -translate-x-1/2"><MapSearch view={view} onFind={onFind} onClose={() => setSearching(false)} /></div>}
        <LeftColumn>
          <Inbox view={view} onRespond={(proposal, accept) => order({ type: 'respond', nation: view.me, proposal, accept })} top={<>{canOrder && <LowStores view={view} onMarket={onMarket} onStores={onStores} />}{firstSteps}</>} />
          {grouped.length > 1 && <GroupCard view={view} armies={grouped} order={order} onClose={() => setGroup([])} onPick={(id) => setSelection({ army: id, province: null })} />}
          {selectedArmy && (
            <ArmyCard
              view={view}
              army={selectedArmy}
              preferTracks={preferTracks}
              onPreferTracks={setPreferTracks}
              actions={pick.actions}
              onAction={pick.onAction}
              picking={pick.picking}
              order={canOrder ? order : undefined}
              onHalt={() => order({ type: 'halt', nation: view.me, army: selectedArmy.id })}
              onSplit={(units) => order({ type: 'split', nation: view.me, army: selectedArmy.id, units })}
              onMerge={(into) => {
                order({ type: 'merge', nation: view.me, army: selectedArmy.id, into });
                setSelection({ army: into, province: null });
              }}
              onClose={() => setSelection(NONE)}
            />
          )}
        </LeftColumn>
        {guide.ring && <GuideRing ring={guide.ring} />}
        <BottomLine view={view} sent={sent.sent} order={order} onDone={sent.clear} />
        <CountryPanel
          info={info}
          onClose={() => setSelection(NONE)}
          onMarket={onMarket}
          onAutoFood={onAutoFood}
          showEconomy={economy}
          jump={jump}
          onDiplomacy={onDiplomacy}
        />
        {toDoOpen && canOrder && selection.province === null && <ToDoPanel view={view} order={(o) => void order(o)} onProvince={onToDo} onArmy={onToDoArmy} onClose={() => setToDoOpen(false)} />}
        {heroesOpen && selection.province === null && <HeroesPanel view={view} order={canOrder ? order : () => undefined} onClose={() => setHeroesOpen(false)} />}
        {scoreOpen && selection.province === null && <ScorePanel view={view} onClose={() => setScoreOpen(false)} />}
        {ribbon}
        <div className="pointer-events-none absolute bottom-20 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2">
        {firstHint && !nextStep && !sent.sent.length && !toDoOpen && !heroesOpen && !scoreOpen && (
          <div className="parchment w-[min(92vw,480px)] rounded-sm border border-amber-600/50 px-4 py-3 font-body text-[15px] text-ink shadow-xl">
            {YOU_LEAD} <b>{me ? theNation(me.name) : ''}</b>. {hasHeroes(eraNow()) ? HINT_DESKTOP : HINT_DESKTOP.replace(HINT_HERO, '')}
          </div>
        )}
        {note && (
          <div role="status" className="rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
            {note}
          </div>
        )}
        </div>
        {paperDay !== null && paperProps && <PaperPage {...paperProps} onClose={closePaper} />}
        {awayDialog}
        {endDialog}
        {surprise}
        <BattleReports view={view} />
        {settingsOpen && <SettingsDialog onClose={closeSettings} onKeys={() => { closeSettings(); setKeysOpen(true); }} />}
        {keysOpen && <KeysDialog actions={keys} onClose={closeKeys} />}
      </main>
    </div>
  );
}
