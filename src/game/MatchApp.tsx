// A match on the server: the same map and panels as the single-player game, fed with the views the
// server sends for the player's own nation. Orders go to the server; no pause, no speeds, no browser save.
import { hasHeroes } from '../world/eras';
import { eraOf } from '../world/scenarios';
import { eraNow, setEra } from './era';
import { setDayLength } from './realTime';
import { Home, Mail, Newspaper as PaperIcon, Trophy, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Newspaper } from '../match/newspaper';
import type { AwaySummary, Clock, MatchInfo } from '../match/protocol';
import { ApiError, rejoin, savedReports } from '../net/api';
import type { SavedReport } from '../match/history';
import { CLOSE_REPLACED, MatchConnection, type ConnectionStatus } from '../net/connection';
import { colorNations, project, STEPS_PER_DAY, type NationId, type NationView, type Order, type Trade } from '../sim';
import { worldOf } from '../world/scenarios';
import { clockText } from './clockText';
import { countryInfo, diplomacyOrder } from './countryInfo';
import { type DiplomacyAction } from './diplomacy';
import { marchToArmy, type Aim, type Selection } from './input';
import { readLastPaper, shouldOpenPaper, storeLastPaper } from './paperDay';
import { eliminatedText, rejoinChoices } from './rejoin';
import { SettingsButton, SettingsDialog } from './ui/SettingsDialog';
import { useSounds } from './useSounds';
import { useSurprise } from './useSurprise';
import { TellUsButton } from './ui/TellUs';
import { guideFor, type Guide } from './guide';
import { GuideRing } from './ui/GuideRing';
import { LowStores } from './ui/LowStores';
import { useSent } from './ui/SentLine';
import { KeysDialog, useKeys, type KeyActions } from './ui/keys';
import { BottomLine, LeftColumn } from './ui/DesktopFrame';
import { wholeCountry } from './ui/WholeCountry';
import { MobileShell } from './mobile/MobileShell';
import { useIsPhone } from './mobile/useIsPhone';
import { calendarDate, distanceFrom, stateContext, TERRAIN_NAME } from './text';
import { marchOrders, trackMarchOrders } from './map/routeOrders';
import { AwaySummary as AwayDialog, AwaySummaryBody } from './ui/AwaySummary';
import { ArmyCard } from './ui/ArmyCard';
import { HeroesBody, HeroesButton, HeroesPanel } from './ui/Heroes';
import { FinalePage } from './ui/FinalePage';
import { FirstSteps, type Step } from './ui/FirstSteps';
import type { Jump } from './ui/jump';
import { ToDoButton, ToDoPanel } from './ui/ToDo';
import { BattleReports } from './ui/BattleReport';
import { GroupCard } from './ui/GroupCard';
import { LettersBody, LettersButton, LettersPanel } from './ui/Letters';
import { useLetters } from './useLetters';
import { useTalks } from './useTalks';
import { mapSigns, SignsHere } from './ui/Signs';
import { usePick } from './map/usePick';
import type { Found, MapPlace } from './mapSearch';
import { MapSearch, SearchButton } from './ui/MapSearch';
import { CountryPanel, type CountryInfo } from './ui/CountryPanel';
import { EliminatedBanner } from './ui/EliminatedBanner';
import { Inbox } from './ui/Inbox';
import { InfoDot } from './ui/InfoDot';
import { Newspaper as PaperPage, NewspaperBody } from './ui/Newspaper';
import { NoticeButton } from './ui/NoticeButton';
import { ScoreBody, ScorePanel } from './ui/ScorePanel';
import { goodsStatus } from './goods';
import { TopBar } from './ui/TopBar';
import { WorldMap, type ArmyMarker, type WorldMapProps } from './WorldMap';
import { armyMarker, provinceMarks, provinceMarksKey } from './map/marks';
import { gameMapProps, harbourProvinces } from './map/mapProps';
import { marchOdds } from './map/odds';
import { nationSides } from './map/relations';
import { STOCK_NAME } from './words';
import {
  CLICK_TO_MARCH, PICK_HERE, CONNECTING, CONNECTING_MATCH, CONNECTION_LOST, DISCONNECTED, FIRST_PAPER_COMES, KEEP_PLAYING, matchOverText, NO_PAPER_THAT_DAY, PLAY_HERE, provinceHint, relationText, SCOREBOARD, SOMETHING_WRONG, THE_PAPER, TO_START, UNKNOWN_NATION,
} from './screenText';

const NOBODY: { nation: number }[] = [];
const NONE: Selection = { army: null, province: null };

const NOT_SENT = Promise.resolve(false);

function socketUrl(): string {
  return `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;
}

/** The clock text, ticking every second on its own so the map is not redrawn with it. */
function MatchClock({ clock, short }: { clock: Clock; short?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <>{clockText(clock, now, short)}</>;
}

/** Runs `onShow` when the phone's Paper tab opens and `onHide` when it closes; the callbacks are read fresh. */
function PaperTab({ day, onShow, onHide, children }: { day: number | null; onShow(): void; onHide(): void; children: ReactNode }) {
  const calls = useRef({ onShow, onHide });
  calls.current = { onShow, onHide };
  // also when the first paper (or a newer one) arrives while the tab is open
  useEffect(() => calls.current.onShow(), [day]);
  useEffect(() => () => calls.current.onHide(), []);
  return <>{children}</>;
}

/** tells when what it holds comes on the screen and goes */
function OnScreen({ onShow, onHide, children }: { onShow(): void; onHide(): void; children: ReactNode }) {
  const calls = useRef({ onShow, onHide });
  calls.current = { onShow, onHide };
  useEffect(() => {
    calls.current.onShow();
    return () => calls.current.onHide();
  }, []);
  return <>{children}</>;
}

export function MatchApp({ code, playerKey }: { code: string; playerKey: string }) {
  const connRef = useRef<MatchConnection | null>(null);
  const [view, setView] = useState<NationView | null>(null);
  setEra(eraOf(view?.map)); // before anything is drawn
  const [clock, setClock] = useState<Clock | null>(null);
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  /** why the connection stopped for good, and its close code */
  const [stopped, setStopped] = useState<{ message: string; code: number } | null>(null);
  /** the newest paper, the one on show (null = closed), and a day asked for while leafing */
  const [latestPaper, setLatestPaper] = useState<Newspaper | null>(null);
  const [shownPaper, setShownPaper] = useState<Newspaper | null>(null);
  const [wantedDay, setWantedDay] = useState<number | null>(null);
  const wantedRef = useRef<number | null>(null);
  const paperTimer = useRef<number | null>(null);
  const [away, setAway] = useState<AwaySummary | null>(null);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [heroesOpen, setHeroesOpen] = useState(false);
  const [toDoOpen, setToDoOpen] = useState(false);
  /** several own armies chosen with a box */
  const [group, setGroup] = useState<readonly number[]>([]);
  const [jump, setJump] = useState<Jump | null>(null);
  const [preferTracks, setPreferTracks] = useState(false);
  const [finaleSeen, setFinaleSeen] = useState(false);
  const closeFinale = useCallback(() => setFinaleSeen(true), []);
  const [missionSeen, setMissionSeen] = useState(false);
  /** the first step that waits to be done, while the first steps are shown */
  const [nextStep, setNextStep] = useState<Step | null>(null);
  /** the phone: goes up to bring the stores forward */
  const [showStores, setShowStores] = useState(0);
  const [over, setOver] = useState<{ winner: NationId | null; allies: NationId[] } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const phone = useIsPhone();
  // on a phone the province's file lies over the army that is to be shown next: it is put away, once what was ordered has been seen
  useEffect(() => {
    if (nextStep !== 'march' || !phone) return;
    const t = window.setTimeout(() => {
      setSelection((s) => (s.province === null ? s : NONE));
      setFocus((n) => n + 1);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [nextStep, phone]);
  /** read by the connection's callbacks, which are made once */
  const phoneRef = useRef(phone);
  phoneRef.current = phone;

  const [selection, setSelection] = useState<Selection>(NONE);
  /** the choice that means the whole country, not the capital it points at; any other choice ends it */
  const [country, setCountry] = useState<Selection | null>(null), whole = country !== null && country === selection;
  const [focus, setFocus] = useState(0);
  const [searching, setSearching] = useState(false);
  const [place, setPlace] = useState<MapPlace | null>(null);
  /** goes up when the stores in the top bar are clicked: the country file opens at its economy */
  const [economy, setEconomy] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const firstView = useRef(true);

  const flash = useCallback((text: string) => {
    setNote(text);
    window.setTimeout(() => setNote((n) => (n === text ? null : n)), 3500);
  }, []);

  const letters = useLetters(connRef, view?.me ?? null, useCallback(() => flash(CONNECTION_LOST), [flash]));
  const lettersRef = useRef(letters);
  lettersRef.current = letters;
  const talks = useTalks(connRef, view, match?.players ?? NOBODY, letters.shown, useCallback(() => flash(CONNECTION_LOST), [flash]));
  const talksRef = useRef(talks);
  talksRef.current = talks;
  const signs = useMemo(() => (view ? mapSigns(talks.signs, view) : []), [talks.signs, view?.nations]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showPost, setShowPost] = useState(0);
  const { setShown: showLetters } = letters;
  // another panel takes the letters' place
  useEffect(() => {
    if (!phone && (selection.province !== null || scoreOpen || heroesOpen)) showLetters(false);
  }, [phone, selection.province, scoreOpen, heroesOpen, showLetters]);
  /** a letter to the player who leads this country */
  const writeTo = (nation: NationId) => {
    setSelection(NONE);
    letters.setOpen(nation);
    talks.setOpen(null);
    if (phone) setShowPost((n) => n + 1);
    else letters.setShown(true);
  };
  const writeRef = useRef(writeTo);
  writeRef.current = writeTo;

  useEffect(() => {
    setStopped(null);
    const conn = new MatchConnection(socketUrl(), playerKey, {
      onWelcome: (m, _nation, away) => {
        setMatch(m);
        setAway(away);
      },
      onView: (v, c) => {
        setView(v);
        setClock(c);
        if (firstView.current) {
          firstView.current = false;
          setFocus((f) => f + 1);
        }
      },
      onPaper: (paper) => {
        setLatestPaper((l) => (!l || paper.day >= l.day ? paper : l));
        if (wantedRef.current === paper.day) {
          wantedRef.current = null;
          setWantedDay(null);
          setShownPaper(paper);
          return;
        }
        // the phone shows a new paper only in its Paper tab, which marks it read itself (PaperTab onShow)
        if (phoneRef.current) return;
        const lastRead = readLastPaper(code);
        if (shouldOpenPaper(paper.day, lastRead)) {
          storeLastPaper(code, paper.day);
          setShownPaper(paper);
        }
      },
      onPlayers: (players) => setMatch((m) => (m ? { ...m, players } : m)),
      onLetters: (l, b) => lettersRef.current.onLetters(l, b),
      onLetter: (l) => lettersRef.current.onLetter(l),
      onTalks: (l) => talksRef.current.onTalks(l),
      onTalk: (l) => talksRef.current.onTalk(l),
      onOver: (winner, allies) => setOver({ winner, allies }),
      onError: (message, code) => (code === null ? flash(message) : setStopped({ message, code })),
      onStatus: setStatus,
    });
    connRef.current = conn;
    return () => {
      conn.close();
      if (connRef.current === conn) connRef.current = null;
    };
  }, [code, playerKey, attempt, flash]);

  // a hidden page hangs up, so the player counts as away and gets notices; back in view it reconnects at once
  useEffect(() => {
    const onVisibility = () => {
      const conn = connRef.current;
      if (!conn) return;
      if (document.hidden) conn.pause();
      else conn.resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  /** takes a new nation; on success the connection starts over so the new nation's view comes */
  const chooseNation = useCallback(
    async (nation: NationId): Promise<string | null> => {
      try {
        await rejoin(code, playerKey, nation);
      } catch (e) {
        return e instanceof ApiError ? e.message : SOMETHING_WRONG;
      }
      firstView.current = true;
      setSelection(NONE);
      setAttempt((a) => a + 1);
      return null;
    },
    [code, playerKey],
  );

  const canOrder = !!view && view.winner === null && !over && !!view.nations[view.me]?.alive && match?.status !== 'waiting';
  const send = useCallback(
    async (o: Order): Promise<boolean> => {
      const conn = connRef.current;
      if (!conn) return false;
      const r = await conn.submit(o);
      if (!r.ok) flash(r.reason);
      return r.ok;
    },
    [flash],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const { order, dialog: surprise } = useSurprise(view, useSounds(view, send), NOT_SENT, () => setSelection(NONE));

  /** the shell wants a sync boolean; always true because a server refusal reaches the player as a toast through flash() */
  const shellOrder = useCallback(
    (o: Order): boolean => {
      void order(o);
      return true;
    },
    [order],
  );

  /** leafs to another day's paper; the server answers through onPaper, or not at all if it has none */
  const askPaperDay = useCallback(
    (day: number) => {
      if (latestPaper && day === latestPaper.day) return setShownPaper(latestPaper);
      wantedRef.current = day;
      setWantedDay(day);
      connRef.current?.askPaper(day);
      if (paperTimer.current !== null) window.clearTimeout(paperTimer.current);
      paperTimer.current = window.setTimeout(() => {
        paperTimer.current = null;
        if (wantedRef.current !== day) return;
        wantedRef.current = null;
        setWantedDay(null);
        flash(NO_PAPER_THAT_DAY);
      }, 4000);
    },
    [latestPaper, flash],
  );
  const openPaper = () => {
    if (view?.finale) return setFinaleSeen(false);
    if (shownPaper) return setShownPaper(null);
    if (!latestPaper) return flash(FIRST_PAPER_COMES);
    if ((readLastPaper(code) ?? -1) < latestPaper.day) storeLastPaper(code, latestPaper.day);
    setShownPaper(latestPaper);
  };
  const closePaper = useCallback(() => setShownPaper(null), []);
  useEffect(
    () => () => {
      if (paperTimer.current !== null) window.clearTimeout(paperTimer.current);
    },
    [],
  );

  /** lets go of what is chosen; with nothing chosen it closes the list that is open, unless something is being written. A dialog on top takes its own Escape. */
  const escape = useRef((_writing: boolean) => {});
  escape.current = (writing) => {
    if (selection.army !== null || selection.province !== null) return setSelection(NONE);
    if (writing || document.querySelector('[role=dialog], [role=alertdialog]')) return;
    setToDoOpen(false);
    setHeroesOpen(false);
    setScoreOpen(false);
    letters.setShown(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.defaultPrevented) escape.current(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement); // an open phone sheet takes Escape first
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- what the map shows ----
  // before the first view the match itself tells which land it is played on
  const world = worldOf(view ? view.map : match?.map);
  const worldColors = useMemo(() => colorNations(world), [world]);
  const ownerKey = view ? view.provinces.map((p) => p.owner).join(',') : '';
  const owners = useMemo(() => (view ? view.provinces.map((p) => p.owner) : world.provinces.map((p) => p.nation)), [ownerKey, world]); // eslint-disable-line react-hooks/exhaustive-deps
  const colorKey = view?.nations.map((n) => n.color).join();
  const colors = useMemo(() => (view ? view.nations.map((n) => n.color) : worldColors), [colorKey, worldColors]); // eslint-disable-line react-hooks/exhaustive-deps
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

  // march and building times are told in real time at the pace of the match
  const dayMs = (clock?.stepMs ?? 0) * STEPS_PER_DAY;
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
  const show = (what: 'toDo' | 'heroes' | 'score' | 'letters') => {
    const behind = selection.province !== null;
    setToDoOpen((o) => what === 'toDo' && (!o || behind));
    setHeroesOpen((o) => what === 'heroes' && (!o || behind));
    setScoreOpen((o) => what === 'score' && (!o || behind));
    letters.setShown(what === 'letters' && !(letters.shown && !behind));
    setSelection(NONE);
  };
  const [keysOpen, setKeysOpen] = useState(false);
  const closeKeys = useCallback(() => setKeysOpen(false), []);
  const keys: KeyActions = {
    c: () => goHome(),
    ...(canOrder ? { t: () => show('toDo') } : {}),
    ...(hasHeroes(eraNow()) ? { h: () => show('heroes') } : {}),
    p: () => show('score'),
    n: () => openPaper(),
    l: () => show('letters'),
    f: () => setSearching(true),
    '?': () => setKeysOpen(true),
  };
  useKeys(keys, !phone && view !== null);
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
      if (r?.order) {
        const army = selectedArmy?.id;
        const sail = r.order.type === 'sail';
        void order(r.order).then((ok) => ok && sail && setSelection((s) => (s.army === army ? NONE : s)));
      }
      return;
    }
    if (p !== null && selectedArmy && selectedArmy.owner === view.me && canOrder) {
      const army = selectedArmy.id;
      const o = marchOrders(view.me, selectedArmy, p, preferTracks)[0];
      sent.note(o);
      void order(o).then((ok) => ok && setSelection((s) => (s.army === army ? NONE : s)));
      return;
    }
    setSelection(p === null ? NONE : { army: null, province: p });
    if (p !== null) setScoreOpen(false), setHeroesOpen(false), setToDoOpen(false);
  };

  /** a click on a track line: march to the province at its far end, the first new step by the track */
  const onTrack = (to: number) => {
    if (pick.picking) return pick.end();
    if (!view || !selectedArmy || selectedArmy.owner !== view.me || !canOrder || selectedArmy.inBattle) return;
    const army = selectedArmy.id;
    const [move, route] = trackMarchOrders(view.me, selectedArmy, to, preferTracks);
    sent.note(move);
    void order(move).then(async (ok) => {
      if (!ok) return;
      await order(route);
      setSelection((s) => (s.army === army ? NONE : s));
    });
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
    const army = selection.army;
    sent.note(o);
    void order(o).then((ok) => ok && setSelection((s) => (s.army === army ? NONE : s)));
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
    void order(o).then((ok) => ok && setSelection(NONE));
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
  // what spies reported before: asked for once a game day, and only while there are or have been any
  const [reports, setReports] = useState<SavedReport[]>([]);
  const today = view ? Math.floor(view.tick / STEPS_PER_DAY) : -1, spying = (view?.spies.length ?? 0) > 0;
  useEffect(() => {
    if (today < 0) return;
    let live = true;
    savedReports(code, playerKey).then((r) => live && setReports(r), () => {});
    return () => {
      live = false;
    };
  }, [code, playerKey, today, spying]);
  const playerKeyList = (match?.players ?? []).map((p) => p.nation).join();
  const infoFor = useCallback<typeof countryInfo>((v, p, can, give) => {
    const file = countryInfo(v, p, can, give, reports);
    const t = talksRef.current;
    const i = file && t.circles.length ? { ...file, signs: <SignsHere key={p} view={v} province={p} circles={t.circles} signs={t.signs} onSet={(c, kind) => void talksRef.current.setSign(c, p, kind)} onTakeDown={(id) => talksRef.current.takeDown(id)} /> } : file;
    if (!i || i.isPlayer || !playerKeyList.split(',').includes(String(i.id))) return i;
    const write = (
      <button type="button" onClick={() => writeRef.current(i.id)} className="flex h-11 w-full items-center justify-center gap-2 rounded-sm seal font-display text-[14px] font-semibold tracking-wide text-amber-50">
        <Mail className="h-4 w-4" aria-hidden /> Write a letter
      </button>
    );
    return { ...i, letter: write };
  }, [reports, playerKeyList, talks.circles, talks.signs]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = useMemo<CountryInfo | null>(
    () => {
      const one = view && selection.province !== null ? infoFor(view, selection.province, canOrder, order) : null;
      return one && whole ? wholeCountry(one, view!.provinces[selection.province!].name, () => onToDo(selection.province!, 'build')) : one;
    },
    [view, selection.province, whole, canOrder, order, infoFor, dayMs], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const onDiplomacy = (action: DiplomacyAction, target: number, trade?: Trade, days?: number) => {
    const o = view ? diplomacyOrder(view, action, target, trade, days) : null;
    if (o) void order(o);
  };

  const me = view ? view.nations[view.me] : undefined;
  const winner = over ? over.winner : (view?.winner ?? null);
  const ended = !!over || (view !== null && view.winner !== null);
  const outOfGame = !!view && !ended && view.nations[view.me]?.alive === false;
  const out = outOfGame && view ? eliminatedText(match?.status === 'over' ? 'over' : 'running', view.tick) : null;
  const overText = matchOverText(view && winner !== null ? [winner, ...(over?.allies ?? [])].map((id) => view.nations[id]?.name ?? UNKNOWN_NATION) : []);

  const stoppedDialog = stopped ? (
    <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/45 p-4">
      <section role="dialog" aria-label={DISCONNECTED} className="wood-frame max-h-full w-[min(92vw,420px)] overflow-y-auto rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="parchment rounded-[2px] p-5 text-center text-ink">
          <h2 className="font-display text-[24px] font-bold">{DISCONNECTED}</h2>
          <p className="mt-2 font-body text-[16px]">{stopped.message}</p>
          {stopped.code === CLOSE_REPLACED ? (
            <button
              type="button"
              onClick={() => setAttempt((a) => a + 1)}
              className="mt-4 h-11 w-full rounded-sm seal font-display text-[15px] font-semibold text-amber-50"
            >
              {PLAY_HERE}
            </button>
          ) : (
            <a href="/" className="mt-4 flex h-11 w-full items-center justify-center rounded-sm seal font-display text-[15px] font-semibold text-amber-50">
              {TO_START}
            </a>
          )}
        </div>
      </section>
    </div>
  ) : null;
  const connectionNotice = (
    <div role="status" className="flex items-center gap-2 rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
      {view ? CONNECTION_LOST : CONNECTING_MATCH}
    </div>
  );

  if (match?.note && !view) {
    // a match from an older map: nothing to draw on this map, only the reason
    return (
      <div className="relative flex h-full flex-col items-center justify-center gap-3 bg-wood p-4">
        <section role="dialog" aria-label={match.name} className="wood-frame w-[min(92vw,420px)] rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
          <div className="parchment rounded-[2px] p-5 text-center text-ink">
            <h2 className="font-display text-[24px] font-bold">{match.name}</h2>
            <p className="mt-2 font-body text-[16px]">{match.note}</p>
            <a href="/" className="mt-4 flex h-11 w-full items-center justify-center rounded-sm seal font-display text-[15px] font-semibold text-amber-50">
              {TO_START}
            </a>
          </div>
        </section>
      </div>
    );
  }

  if (phone && !view) {
    // before the first view there is nothing to put in the shell
    return (
      <div className="relative flex h-full flex-col items-center justify-center gap-3 bg-wood p-4">
        {stoppedDialog || (
          <>
            {connectionNotice}
            <a href="/" className="flex h-11 items-center justify-center rounded-sm border border-amber-500/50 px-4 font-display text-[15px] font-semibold text-amber-100 hover:bg-wood-light">
              {TO_START}
            </a>
          </>
        )}
      </div>
    );
  }

  const goHome = () => {
    setFocus((f) => f + 1);
    setScoreOpen(false);
    if (!me) return;
    const home = { army: null, province: me.capital };
    setSelection(home);
    setCountry(home);
  };
  const onStep = (s: Step) => {
    if (s === 'time') return; // the ring stands on the button
    if (s === 'mission') setMissionSeen(true);
    if (s === 'march') setSelection(NONE), setFocus((f) => f + 1);
    else {
      goHome();
      setCountry(null); // the capital itself
      setJump({ to: s, at: Date.now() });
    }
  };
  const firstSteps = view && canOrder && <FirstSteps view={view} looked={missionSeen || scoreOpen} onStep={onStep} onNext={setNextStep} compact={phone} />;
  const finale = view?.finale && !finaleSeen && <FinalePage view={view} finale={view.finale} names={new Map((match?.players ?? []).map((p) => [p.nation, p.name]))} onClose={closeFinale} />;

  const guide: Guide = view && canOrder ? guideFor(nextStep, view, selection, phone) : {};
  if (phone && view) {
    const mapProps: WorldMapProps = gameMapProps(view, {
      signs, world, owners, colors, sides, marks: provMarks, harbours, terrain, fogged, selection, focus, place, markers, describe, candidates: pick.candidates,
      onSelect: onProvince, onArmyClick: onArmy, onOrder, onArmyDrop, onBox, preferTracks, guide: guide.map,
    });
    const onFocusHome = goHome;
    const shownOrLatest = shownPaper ?? latestPaper;
    const paperTab = (
      <PaperTab
        day={latestPaper?.day ?? null}
        onShow={() => {
          if (!latestPaper) return;
          if ((readLastPaper(code) ?? -1) < latestPaper.day) storeLastPaper(code, latestPaper.day);
          if (!shownPaper) setShownPaper(latestPaper);
        }}
        onHide={closePaper}
      >
        {shownOrLatest ? (
          <div className="-mx-3 flex flex-col text-ink">
            <NewspaperBody
              paper={shownOrLatest}
              nameOf={(id) => view.nations[id]?.name ?? UNKNOWN_NATION}
              latestDay={latestPaper?.day ?? shownOrLatest.day}
              loading={wantedDay !== null}
              distance={distanceFrom(view)}
              onDay={askPaperDay}
            />
          </div>
        ) : (
          <p className="pt-1 font-body text-[15px] italic text-ink/75">{FIRST_PAPER_COMES}</p>
        )}
      </PaperTab>
    );
    return (
      <MobileShell
        view={view}
        world={world}
        mapProps={mapProps}
        selection={selection}
        onSelection={setSelection}
        grouped={grouped}
        onUngroup={() => setGroup([])}
        onFind={onFind}
        onToDo={onToDo}
        leaveNote="It goes on"
        showStores={showStores}
        jump={jump}
        onSettings={() => setSettingsOpen(true)}
        order={shellOrder}
        canOrder={canOrder}
        countryInfo={infoFor}
        onDiplomacy={onDiplomacy}
        onMarket={(good, amount) => void order({ type: 'market', nation: view.me, good, amount })}
        onAutoFood={(on) => void order({ type: 'autoFood', nation: view.me, on })}
        topBar={{
          date: calendarDate(view.tick, view.map),
          dayProgress: (view.tick % STEPS_PER_DAY) / STEPS_PER_DAY,
          gold: view.stock.money,
          clock: clock ? <MatchClock clock={clock} short /> : CONNECTING,
          onMenu: () => window.location.assign('/'),
          onFocusHome,
        }}
        tabs={['map', 'armies', 'realm', 'paper', 'post']}
        awayPending={away !== null}
        unread={letters.unread + talks.unread}
        showPost={showPost}
        extraTabs={{
          paper: paperTab, noPaper: !shownOrLatest,
          realmTabs: [
            ...(hasHeroes(eraNow()) ? [{ id: 'heroes', label: 'Heroes', body: <HeroesBody view={view} order={canOrder ? order : undefined} /> }] : []),
            { id: 'score', label: 'Score', body: <ScoreBody view={view} /> },
          ],
          postTop: away && (
            <div className="flex flex-col border-b border-ink/25 pb-3">
              <AwaySummaryBody view={view} away={away} onGo={onToDo} />
              <button type="button" onClick={() => setAway(null)} className="mt-4 h-11 w-full shrink-0 rounded-sm seal font-display text-[15px] font-semibold text-amber-50">
                {KEEP_PLAYING}
              </button>
            </div>
          ),
          postExtra: (
            <>
              <div className="wood-bar inline-flex self-start rounded-sm empty:hidden">
                <NoticeButton code={code} playerKey={playerKey} onMessage={flash} />
              </div>
              <OnScreen onShow={() => letters.setShown(true)} onHide={() => letters.setShown(false)}>
                <section className="border-t border-ink/25 pt-3">
                  <h3 className="mb-2 font-display text-[17px] font-semibold">Letters<InfoDot about="letters" /></h3>
                  <LettersBody view={view} players={match?.players ?? []} {...letters.props} talk={{ ...talks.props, onShow: onToDo }} />
                </section>
              </OnScreen>
            </>
          ),
        }}
        overlay={
          <>
            {ended && (
              <div className="pointer-events-none absolute left-1/2 top-3 z-20 w-max max-w-[94vw] -translate-x-1/2 group-data-[sheet=full]:hidden" role="status">
                <div className="pause-ribbon px-6 py-1 text-center font-display text-[17px] font-semibold tracking-[0.08em] text-amber-50">
                  {overText}
                </div>
              </div>
            )}
            {out && (
              <div className="pointer-events-auto group-data-[sheet=full]:hidden">
                <EliminatedBanner
                  text={out.text}
                  choices={out.canChoose ? rejoinChoices(view.nations, (match?.players ?? []).map((p) => p.nation), view.map) : null}
                  onChoose={chooseNation}
                />
              </div>
            )}
            {finale}
            {surprise}
        {view && <BattleReports view={view} />}
            {settingsOpen && <SettingsDialog onClose={closeSettings} />}
            {stoppedDialog}
            <div className={`absolute inset-x-0 z-30 flex flex-col items-center gap-2 px-3 ${out ? 'top-40' : 'top-14'}`}>
              <div className="w-full max-w-[480px] space-y-2 group-data-[sheet=full]:hidden">{canOrder && <LowStores view={view} onMarket={(good, amount) => void order({ type: 'market', nation: view.me, good, amount })} onStores={() => setShowStores((n) => n + 1)} />}{firstSteps}</div>
              {guide.ring && <GuideRing ring={guide.ring} />}
              {!stopped && status !== 'open' && connectionNotice}
              {note && (
                <div role="status" className="rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
                  {note}
                </div>
              )}
            </div>
          </>
        }
      />
    );
  }

  return (
    <div className="flex h-full flex-col">
      <TopBar
        date={view ? calendarDate(view.tick, view.map) : (match?.name ?? `Match ${code}`)}
        dayProgress={view ? (view.tick % STEPS_PER_DAY) / STEPS_PER_DAY : 0}
        nationName={me?.name ?? null}
        gold={view?.stock.money ?? 0}
        goldPerDay={view?.income.money ?? 0}
        goods={view ? goodsStatus(view) : undefined}
        clock={clock ? <MatchClock clock={clock} /> : CONNECTING}
        onFocusHome={goHome}
        onStores={() => {
          goHome();
          setEconomy((n) => n + 1);
        }}
        right={
          <>
            {view && <SearchButton open={searching} onClick={() => setSearching((o) => !o)} />}
            {view && canOrder && <ToDoButton view={view} open={toDoOpen} onClick={() => show('toDo')} />}
            {view && hasHeroes(eraNow()) && <HeroesButton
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
            <button
              type="button"
              onClick={openPaper}
              aria-label={THE_PAPER}
              title={THE_PAPER}
              aria-pressed={shownPaper !== null}
              className={`flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light ${shownPaper ? 'text-amber-400' : 'text-amber-100/90'}`}
            >
              <PaperIcon className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>Paper</span>
            </button>
            <LettersButton
              unread={letters.unread + talks.unread}
              open={letters.shown}
              onClick={() => show('letters')}
            />
            <NoticeButton code={code} playerKey={playerKey} onMessage={flash} />
            <TellUsButton />
            <SettingsButton onClick={() => setSettingsOpen(true)} />
            <a href="/" aria-label={TO_START} title={TO_START} className="flex h-11 w-11 items-center justify-center rounded-sm text-amber-100/90 hover:bg-wood-light">
              <Home className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>Leave</span>
            </a>
          </>
        }
      />
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <WorldMap
          {...gameMapProps(view, {
            signs, world, owners, colors, sides, marks: provMarks, harbours, terrain, fogged, selection, focus, place, markers, describe, candidates: pick.candidates,
            onSelect: onProvince, onArmyClick: onArmy, onOrder, onArmyDrop, onBox, preferTracks, guide: guide.map,
          })}
        />
        {view && searching && <div className="absolute left-1/2 top-3 z-30 w-[380px] -translate-x-1/2"><MapSearch view={view} onFind={onFind} onClose={() => setSearching(false)} /></div>}
        {view && (<>
        <LeftColumn>
          <Inbox view={view} onRespond={(proposal, accept) => void order({ type: 'respond', nation: view.me, proposal, accept })} top={<>{canOrder && <LowStores view={view} onMarket={(good, amount) => void order({ type: 'market', nation: view.me, good, amount })} onStores={() => { goHome(); setEconomy((n) => n + 1); }} />}{firstSteps}</>} />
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
              onHalt={() => void order({ type: 'halt', nation: view.me, army: selectedArmy.id })}
              onSplit={(units) => void order({ type: 'split', nation: view.me, army: selectedArmy.id, units })}
              onMerge={(into) => {
                void order({ type: 'merge', nation: view.me, army: selectedArmy.id, into });
                setSelection({ army: into, province: null });
              }}
              onClose={() => setSelection(NONE)}
            />
          )}
        </LeftColumn>
        {guide.ring && <GuideRing ring={guide.ring} />}
        <BottomLine view={view} sent={sent.sent} order={order} onDone={sent.clear} />
        </>)}
        <CountryPanel
          info={info}
          onClose={() => setSelection(NONE)}
          onMarket={(good, amount) => view && void order({ type: 'market', nation: view.me, good, amount })}
          onAutoFood={(on) => view && void order({ type: 'autoFood', nation: view.me, on })}
          showEconomy={economy}
          jump={jump}
          onDiplomacy={onDiplomacy}
        />
        {view && toDoOpen && canOrder && selection.province === null && <ToDoPanel view={view} order={(o) => void order(o)} onProvince={onToDo} onArmy={onToDoArmy} onClose={() => setToDoOpen(false)} />}
        {view && heroesOpen && selection.province === null && <HeroesPanel view={view} order={canOrder ? order : () => undefined} onClose={() => setHeroesOpen(false)} />}
        {view && letters.shown && selection.province === null && <LettersPanel view={view} players={match?.players ?? []} {...letters.props} talk={{ ...talks.props, onShow: onToDo }} onClose={() => letters.setShown(false)} />}
        {view && scoreOpen && selection.province === null && <ScorePanel view={view} onClose={() => setScoreOpen(false)} />}
        {ended && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2" role="status">
            <div className="pause-ribbon px-10 py-1 font-display text-[17px] font-semibold tracking-[0.12em] text-amber-50">
              {overText}
            </div>
          </div>
        )}
        {out && view && (
          <EliminatedBanner
            text={out.text}
            choices={
              out.canChoose
                ? rejoinChoices(
                    view.nations,
                    (match?.players ?? []).map((p) => p.nation),
                    view.map,
                  )
                : null
            }
            onChoose={chooseNation}
          />
        )}
        {view && shownPaper && (
          <PaperPage
            paper={shownPaper}
            nameOf={(id) => view.nations[id]?.name ?? UNKNOWN_NATION}
            latestDay={latestPaper?.day ?? shownPaper.day}
            loading={wantedDay !== null}
            distance={distanceFrom(view)}
            onDay={askPaperDay}
            onClose={closePaper}
          />
        )}
        {view && away && <AwayDialog view={view} away={away} onClose={() => setAway(null)} onGo={onToDo} />}
        {finale}
        {surprise}
        {view && <BattleReports view={view} />}
        {settingsOpen && <SettingsDialog onClose={closeSettings} onKeys={() => { closeSettings(); setKeysOpen(true); }} />}
        {keysOpen && <KeysDialog actions={keys} onClose={closeKeys} />}
        {stoppedDialog ?? (
          status !== 'open' && <div className="absolute left-1/2 top-14 z-30 -translate-x-1/2">{connectionNotice}</div>
        )}
        <div className="pointer-events-none absolute bottom-20 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2">
          {note && (
            <div role="status" className="rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
              {note}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
