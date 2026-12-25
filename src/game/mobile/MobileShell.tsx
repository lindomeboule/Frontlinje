// The phone layout: the map between a slim top bar and a tab bar, with a sheet that slides up from below.
// It owns only what is on screen (tab, sheet stop, target mode); the game, the selection and orders stay with the caller.
import { CHOOSE_SEVERAL } from '../screenText';
import { GroupCard } from '../ui/GroupCard';
import { BoxSelect, Crosshair, DoorOpen, Eye, Home, Layers, MessageCircle, Search, Settings } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ArmyId, ArmyView, NationView, Order, Trade } from '../../sim';
import type { World } from '../../world/world';
import type { DiplomacyAction } from '../diplomacy';
import type { Selection } from '../input';
import { ArmyCardBody } from '../ui/ArmyCard';
import { Flag } from '../art/flags';
import { CountryPanelBody, scrollToStores, countrySubtitle, type CountryInfo, type ExtraTab, type CountryPanelProps } from '../ui/CountryPanel';
import { InboxList } from '../ui/Inbox';
import { FIND, MapSearch } from '../ui/MapSearch';
import type { Found } from '../mapSearch';
import { inboxCount, postBadgeCount } from '../ui/inboxCount';
import { ACTION_LABEL, armyActions, plainOrder, targetsOf, type ArmyAction, isPlain } from '../map/armyActions';
import { etaLabel } from '../map/marks';
import { marchOdds } from '../map/odds';
import type { Odds } from '../../sim';
import { InfoDot } from '../ui/InfoDot';
import { isFresh, type Jump } from '../ui/jump';
import { unitsText } from '../words';
import { ToDoBody } from '../ui/ToDo';
import { readyCount } from '../toDo';
import { MAP_MODE_LABEL, MAP_MODES, type MapMode } from '../map/relations';
import { marchOrders, trackMarchOrders } from '../map/routeOrders';
import { PREFER_TRACKS } from '../screenText';
import { WorldMap, type WorldMapProps } from '../WorldMap';
import { BottomSheet } from './BottomSheet';
import { openTellUs, TELL_US } from '../ui/TellUs';
import { RoomContext } from './room';
import { wholeCountry } from '../ui/WholeCountry';
import { goodsStatus } from '../goods';
import { MobileTopBar, topBarHeight, type MobileTopBarProps } from './MobileTopBar';
import { hasTrack, lowGoods, preferTracksChoice, routeChoices, targetStep, type TargetMode } from './rules';
import { CHOOSING_PEEK_H, peekFor, PROVINCE_PEEK_H, sheetHeights, TARGET_PEEK_H, type SheetStop } from './sheet';
import { useBackCloses } from './useBackCloses';
import { armiesHere, armyLine, armyPeekNeed, armyTitle, homeProvince, mayChooseTarget, routeTap, sentBy, sentLine, type MapTap, type Sent } from './shell';
import { TAB_BAR_H, TabBar, type MobileTab } from './TabBar';
import { SHEET, TAB_LABEL } from './text';

export type { MobileTab } from './TabBar';

const NONE: Selection = { army: null, province: null };
/** the colour of the odds, on parchment */
const ODDS_TONE: Record<Odds, string> = { free: 'text-good', good: 'text-good', even: 'text-brass', poor: 'text-bad', unknown: 'text-ink/70' };
const OFF: TargetMode = { kind: 'off' };
/** how long the line about an army just sent stays, in ms */
const SENT_MS = 7000;
const TITLE: Record<Exclude<MobileTab, 'map'>, string> = { armies: TAB_LABEL.armies, realm: TAB_LABEL.realm, paper: TAB_LABEL.paper, post: TAB_LABEL.post };

export interface MobileShellProps {
  view: NationView;
  world: World;
  /** the map props the desktop layout uses; the shell takes over the tap callbacks */
  mapProps: WorldMapProps;
  selection: Selection;
  onSelection(s: Selection): void;
  /** a country or town chosen in the search */
  onFind(place: Found): void;
  onSettings(): void;
  /** what becomes of the game when it is left */
  leaveNote: string;
  order(o: Order): boolean;
  canOrder: boolean;
  countryInfo(view: NationView, province: number, canOrder: boolean, order: (o: Order) => unknown): CountryInfo | null;
  onDiplomacy(action: DiplomacyAction, target: number, trade?: Trade, days?: number): void;
  onMarket?: CountryPanelProps['onMarket'];
  onAutoFood?: CountryPanelProps['onAutoFood'];
  /** several own armies chosen with a box: the next tap is where they all go */
  grouped: ArmyView[];
  onUngroup(): void;
  topBar: MobileTopBarProps;
  tabs: MobileTab[];
  /** what a match adds: the newspaper tab, more tabs under Realm, and extra content under Post */
  extraTabs?: { paper?: ReactNode; /** no paper has come yet */ noPaper?: boolean; realmTabs?: ExtraTab[]; /** the first thing under Post */ postTop?: ReactNode; postExtra?: ReactNode };
  /** hint, ribbon, toasts and end dialog: laid between the bars, above the sheet. The wrapper is a Tailwind
   *  `group` with data-sheet set to the sheet stop, so a part can hide under a full sheet. */
  overlay?: ReactNode;
  /** a match: an away summary waits in Post and counts as one more item on its badge */
  awayPending?: boolean;
  /** a match: letters not opened yet, counted on the same badge */
  unread?: number;
  /** the selected province is to be shown with one part of it in view */
  jump?: Jump | null;
  /** a province chosen in the To do tab */
  onToDo(id: number, to: 'build' | 'recruit'): void;
  /** goes up to bring the Post tab forward */
  showPost?: number;
  /** goes up to bring the stores forward */
  showStores?: number;
}

function useViewport(): { w: number; h: number } {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

/** The iPhone home-indicator strip in px (env(safe-area-inset-bottom)), read from a hidden probe; 0 elsewhere. */
function useSafeBottom(): [number, ReactNode] {
  const probe = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(0);
  useEffect(() => {
    const read = () => setPx(probe.current?.offsetHeight ?? 0);
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  const el = <div ref={probe} aria-hidden className="pointer-events-none invisible fixed bottom-0 left-0 w-px" style={{ height: 'env(safe-area-inset-bottom)' }} />;
  return [px, el];
}

export function MobileShell(p: MobileShellProps) {
  const { view, selection, onSelection, order, canOrder } = p;
  const [tab, setTab] = useState<MobileTab>('map');
  const [preferTracks, setPreferTracks] = useState(false);
  const [stop, setStop] = useState<SheetStop>(selection.army !== null || selection.province !== null ? 'peek' : 'closed');
  const [target, setTarget] = useState<TargetMode>(OFF);
  const [focusArmy, setFocusArmy] = useState(0);
  const [sent, setSent] = useState<Sent | null>(null);
  const [mapMode, setMapMode] = useState<MapMode>('nations');
  const [modeMenu, setModeMenu] = useState(false);
  const [boxing, setBoxing] = useState(false);
  const [gameMenu, setGameMenu] = useState(false);
  // a part of a card that was opened takes the whole height, and gives it back
  const before = useRef<SheetStop | null>(null);
  const room = useCallback((more: boolean) => {
    setRoomy(more);
    if (more) setStop((s) => (s === 'full' ? s : ((before.current = s), 'full')));
    else if (before.current) {
      const back = before.current;
      before.current = null;
      setStop((s) => (s === 'full' ? back : s));
    }
  }, []);
  const [roomy, setRoomy] = useState(false);
  const [sheetPx, setSheetPx] = useState(0);
  const many = p.grouped.length > 1;
  const [searching, setSearching] = useState(false);
  const { w: viewportW, h: viewportH } = useViewport();
  const TOP_BAR_H = topBarHeight(viewportW);
  const [safeB, safeProbe] = useSafeBottom();
  const tabH = TAB_BAR_H + safeB;

  // the country's own page: a tap on the stores opens it at them, the tab bar at its first page
  const [realmTab, setRealmTab] = useState('overview');
  const [toStores, setToStores] = useState(0);
  useEffect(() => {
    if (tab !== 'realm') setRealmTab('overview');
  }, [tab]);
  useEffect(() => {
    if (toStores) scrollToStores();
  }, [toStores]);

  // a new selection (from a tap, the army list or 'My country') shows on the map tab, at least at peek
  const selKey = `${selection.army},${selection.province}`;
  useEffect(() => {
    if (selection.army === null && selection.province === null) return;
    setTab('map');
    setStop((s) => (s === 'closed' ? 'peek' : s));
  }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // target mode ends by itself when its army is gone, in battle or no longer ours
  useEffect(() => {
    setTarget((m) => (m.kind === 'off' ? m : targetStep(m, { kind: 'view' }, view).mode));
  }, [view]);

  // the line about an army just sent stays long enough to undo a slip
  useEffect(() => {
    if (!sent) return;
    const t = window.setTimeout(() => setSent(null), SENT_MS);
    return () => window.clearTimeout(t);
  }, [sent]);

  const close = useCallback(() => {
    setStop('closed');
    setTab('map');
    setTarget(OFF);
    onSelection(NONE);
  }, [onSelection]);
  const onStop = useCallback((s: SheetStop) => (s === 'closed' ? close() : setStop(s)), [close]);

  const tap = (t: MapTap) => {
    setModeMenu(false);
    if (many) return t.kind === 'sea' ? p.onUngroup() : p.mapProps.onOrder?.(t.kind === 'army' ? { army: t.army } : { province: t.province });
    const r = routeTap(target, t, view, selectedArmy && mayChooseTarget(view, selectedArmy, canOrder) ? selectedArmy : null, preferTracks);
    setTarget(r.mode);
    if (r.order) {
      setSent(sentBy(view, r.order));
      order(r.order);
    }
    if (r.select) onSelection(r.select);
    if (r.sheet === 'closed') close();
    else if (r.sheet) {
      setTab('map');
      setStop(r.sheet);
    }
  };

  const onTab = (t: MobileTab) => {
    setTarget(OFF);
    setBoxing(false);
    p.onUngroup();
    if (t === 'map') {
      // on the bare map the Map tab opens its menu (the map modes); anywhere else it brings the map back
      const bare = tab === 'map' && shown === 'closed';
      close();
      setModeMenu(bare && !modeMenu);
      return;
    }
    setModeMenu(false);
    setTab(t);
    setStop(t === 'paper' && !p.extraTabs?.noPaper ? 'full' : 'half'); // the paper is read; over a list the map stays in view
  };

  const openStores = () => {
    setTarget(OFF);
    setModeMenu(false);
    setTab('realm');
    setRealmTab('economy');
    setToStores((n) => n + 1);
    setStop('half');
  };
  useEffect(() => {
    if (p.showStores) openStores();
  }, [p.showStores]); // eslint-disable-line react-hooks/exhaustive-deps

  // asked for from outside: a letter is to be written
  useEffect(() => {
    if (!p.showPost) return;
    setTarget(OFF);
    setTab('post');
    setStop('half');
  }, [p.showPost]);

  // asked for from outside: the province, with its orders in view
  useEffect(() => {
    if (!isFresh(p.jump)) return;
    setTarget(OFF);
    setModeMenu(false);
    setTab('map');
    setStop('half');
  }, [p.jump]);

  const pickArmy = (id: ArmyId) => {
    setModeMenu(false);
    onSelection({ army: id, province: null });
    setFocusArmy((f) => f + 1);
    setTab('map');
    setStop('peek');
  };

  /** a button of the army card: orders without a target go at once, the others start target mode */
  const onAction = (army: ArmyView, action: ArmyAction) => {
    if (isPlain(action)) {
      order(plainOrder(view, army, action));
      return;
    }
    const r = targetStep(target, { kind: 'start', army: army.id, action }, view);
    setTarget(r.mode);
    if (r.order) order(r.order);
    if (r.mode.kind !== 'off') setStop('peek');
  };

  // the provinces the order being aimed can end on; one Set per view and aim, so the map is not handed a new one every render
  const aimArmy = target.kind !== 'off' ? target.army : null;
  const aimAction = target.kind !== 'off' ? target.action : undefined;
  const candidates = useMemo(() => {
    const a = aimAction && aimArmy !== null ? view.armies.find((x) => x.id === aimArmy) : undefined;
    return a && aimAction ? new Set(targetsOf(view, a, aimAction)) : undefined;
  }, [view, aimArmy, aimAction]);

  const selectedArmy = selection.army !== null ? (view.armies.find((a) => a.id === selection.army) ?? null) : null;
  const provinceInfo = useMemo(
    () => (selection.province !== null ? p.countryInfo(view, selection.province, canOrder, order) : null),
    [p.countryInfo, view, selection.province, canOrder, order], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const realmInfo = useMemo(
    () => {
      const home = homeProvince(view), info = tab === 'realm' ? p.countryInfo(view, home, canOrder, order) : null;
      // the whole country: a place in it is opened from the map, and the capital from here
      return info && wholeCountry(info, view.provinces[home].name, () => p.onToDo(home, 'build'));
    },
    [p.countryInfo, tab, view, canOrder, order], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const panel = (info: CountryInfo | null, extra?: ExtraTab[], page?: { tab: string; onTab(t: string): void }, glance = false) => (
    <div className="-mx-3 flex flex-col font-body">
      <CountryPanelBody info={info} onMarket={p.onMarket} onAutoFood={p.onAutoFood} onDiplomacy={p.onDiplomacy} jump={p.jump} compact glance={glance} extra={extra} tab={page?.tab} onTab={page?.onTab} />
    </div>
  );

  // ---- what the sheet shows ----
  // the flag and the relation stand in the sheet's title row
  let head: CountryInfo | null = null;
  let title = '';
  let body: ReactNode = null;
  let action: ReactNode = null;
  let armyNeed: number | undefined; // the height of the small army card
  let armyHead: { color?: string; line: string } | null = null;
  const btn = 'flex h-11 flex-1 items-center justify-center rounded-sm font-display text-[15px] font-semibold';
  const choosing = target.kind === 'confirm' ? view.armies.find((a) => a.id === target.army) : undefined;
  const choices = target.kind === 'confirm' && choosing && !target.action ? routeChoices(view, choosing, target.to) : [];
  // "Prefer tracks" is offered when some new step has a track; on, it is one march by track wherever there is one
  const prefer = target.kind === 'confirm' && choosing && !target.action ? preferTracksChoice(view, choosing, target.to) : null;
  const odds = target.kind === 'confirm' && choosing && !target.action ? marchOdds(view, choosing, target.to, prefer !== null && preferTracks) : null;
  if (target.kind !== 'off') {
    title = SHEET.chooseTarget;
    const cancel = (
      <button type="button" onClick={() => setTarget(targetStep(target, { kind: 'cancel' }, view).mode)} className={`${btn} border border-ink/40 hover:bg-ink/10`}>
        {SHEET.cancel}
      </button>
    );
    if (target.kind === 'choosing') action = <div className="flex w-24 shrink-0">{cancel}</div>;
    body = target.kind === 'choosing' ? (
      <div className="flex items-center justify-between gap-2">
        <p role="status" className="text-[16px] leading-snug">{target.hint}</p>
        {!target.action && hasTrack(view, target.army) && (
          <label className="flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 text-[14px]">
            <input type="checkbox" className="h-5 w-5 accent-[#7a231d]" checked={preferTracks} onChange={(e) => setPreferTracks(e.target.checked)} />
            {PREFER_TRACKS}
          </label>
        )}
      </div>
    ) : (
      <div className="space-y-2 pt-1">
        <p className="text-[16px]">{SHEET.target}: <b>{view.provinces[target.to]?.name}</b></p>
        {odds && <p role="status" className={`flex items-center text-[16px] font-semibold ${ODDS_TONE[odds.odds]}`}>{odds.text}<InfoDot about="odds" /></p>}
        {prefer && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[16px]">
            <input type="checkbox" className="h-5 w-5 accent-[#7a231d]" checked={preferTracks} onChange={(e) => setPreferTracks(e.target.checked)} />
            {PREFER_TRACKS}<InfoDot about="tracks" />
          </label>
        )}
        <div className="flex gap-2">
          {target.action ? (
            <button
              type="button"
              onClick={() => {
                const r = targetStep(target, { kind: 'march' }, view);
                setTarget(r.mode);
                if (r.order) order(r.order);
              }}
              className={`${btn} h-12 seal leading-tight text-amber-50`}
            >
              {SHEET[target.action]}
            </button>
          ) : prefer && preferTracks ? (
            <button
              type="button"
              onClick={() => {
                const army = view.armies.find((a) => a.id === target.army);
                setTarget(OFF);
                if (army) order(marchOrders(view.me, army, target.to, true)[0]);
              }}
              className={`${btn} h-12 flex-col seal leading-tight text-amber-50`}
            >
              <span>{SHEET.march}</span>
              <span className="text-[13px] font-normal opacity-90">{etaLabel(prefer.hours)}</span>
            </button>
          ) : (
            choices.map((c, i) => (
              <button
                key={c.route}
                type="button"
                onClick={() => {
                  const army = view.armies.find((a) => a.id === target.army);
                  setTarget(OFF);
                  if (!army) return;
                  if (c.route === 'track') {
                    const [move, route] = trackMarchOrders(view.me, army, target.to);
                    if (order(move)) order(route);
                  } else {
                    const r = targetStep(target, { kind: 'march' }, view);
                    if (r.order) order(r.order);
                  }
                }}
                className={`${btn} h-12 flex-col leading-tight ${i === 0 ? 'seal text-amber-50' : 'border border-ink/30 bg-wood-light text-amber-50'}`}
              >
                <span>{choices.length === 1 ? SHEET.march : c.label}</span>
                <span className="text-[13px] font-normal opacity-90">{etaLabel(c.hours)}</span>
              </button>
            ))
          )}
          {!target.action && (
            <button type="button" aria-label={SHEET.look} title={SHEET.look} onClick={() => { const { to } = target; setTarget(OFF); onSelection({ army: null, province: to }); }} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm border border-ink/40 hover:bg-ink/10">
              <Eye className="h-5 w-5" aria-hidden />
            </button>
          )}
          <button type="button" onClick={() => setTarget(targetStep(target, { kind: 'cancel' }, view).mode)} className={`${btn} h-12 max-w-[88px] border border-ink/40 hover:bg-ink/10`}>
            {SHEET.cancel}
          </button>
        </div>
      </div>
    );
  } else if (tab === 'armies') {
    title = TITLE.armies;
    body = <ToDoBody view={view} order={(o) => void order(o)} onProvince={p.onToDo} onArmy={pickArmy} />;
  } else if (tab === 'realm') {
    title = view.nations[view.me]?.name ?? TITLE.realm;
    head = realmInfo;
    body = panel(realmInfo, p.extraTabs?.realmTabs, { tab: realmTab, onTab: setRealmTab });
  } else if (tab === 'post') {
    title = TITLE.post;
    body = (
      <div className="flex flex-col gap-2 pt-1">
        {p.extraTabs?.postTop}
        {inboxCount(view) === 0 && !p.awayPending && !p.extraTabs?.postExtra && <p className="text-[15px] italic text-ink/75">{SHEET.noProposals}</p>}
        <InboxList part="waiting" view={view} onRespond={(proposal, accept) => order({ type: 'respond', nation: view.me, proposal, accept })} />
        {p.extraTabs?.postExtra}
        <InboxList part="chronicle" view={view} onRespond={() => undefined} />
      </div>
    );
  } else if (tab === 'paper') {
    title = TITLE.paper;
    body = p.extraTabs?.paper ?? null;
  } else if (selectedArmy) {
    const actions = canOrder ? armyActions(view, selectedArmy) : [];
    armyNeed = armyPeekNeed(view, selectedArmy, actions);
    // at a glance only the figures and the orders; drawn up, all there is to know
    const small = stop === 'peek';
    title = small ? armyTitle(view, selectedArmy) : SHEET.army; // short: 'Move' sits beside it in a 375 px handle row
    if (small) armyHead = { color: view.nations[selectedArmy.owner]?.color, line: armyLine(view, selectedArmy) };
    // 'Move' sits in the handle row, so it is in view even at a low peek (a phone on its side)
    if (mayChooseTarget(view, selectedArmy, canOrder)) {
      action = (
        <button
          type="button"
          data-guide="move"
          onClick={() => {
            setTarget(targetStep(target, { kind: 'start', army: selectedArmy.id }, view).mode);
            setStop('peek');
          }}
          className="mr-1 flex h-9 shrink-0 items-center gap-1.5 rounded-sm seal px-3 font-display text-[14px] font-semibold text-amber-50"
        >
          <Crosshair className="h-4 w-4" aria-hidden /> {SHEET.move}
        </button>
      );
    }
    const here = armiesHere(view, selectedArmy);
    body = (
      <>
      {here.length > 1 && (
        <div role="group" aria-label={SHEET.here} className="mb-1.5 flex gap-1.5 overflow-x-auto">
          {here.map((a) => (
            <button key={a.id} type="button" aria-pressed={a.id === selectedArmy.id} onClick={() => onSelection({ army: a.id, province: null })} className={`h-9 shrink-0 rounded-sm border px-3 text-[14px] font-semibold ${a.id === selectedArmy.id ? 'border-[#c98f2b] bg-wood text-amber-50' : 'border-ink/35 hover:bg-ink/10'}`}>{a.name ?? unitsText(a.units ?? 0)}</button>
          ))}
        </div>
      )}
      {!small && !roomy && mayChooseTarget(view, selectedArmy, canOrder) && <p className="pb-1 text-[14px] text-ink/75">{SHEET.tapToMove}</p>}
      <div className={`font-body text-amber-50 ${small || roomy ? '' : 'rounded-sm bg-wood p-2'}`}>
        <ArmyCardBody
          view={view}
          army={selectedArmy}
          hint={selectedArmy.inBattle ? undefined : null}
          order={canOrder ? order : undefined}
          actions={actions}
          focus={roomy}
          onMore={small ? () => setStop('half') : undefined}
          onAction={(a) => onAction(selectedArmy, a)}
          onHalt={() => order({ type: 'halt', nation: view.me, army: selectedArmy.id })}
          onSplit={(units) => order({ type: 'split', nation: view.me, army: selectedArmy.id, units })}
          onMerge={(into) => {
            order({ type: 'merge', nation: view.me, army: selectedArmy.id, into });
            onSelection({ army: into, province: null });
          }}
        />
      </div>
      </>
    );
  } else if (provinceInfo) {
    head = provinceInfo;
    title = provinceInfo.place ?? provinceInfo.name; // in view however far down the list is
    // at a glance an own province shows what can be ordered there; the country's pages come when it is drawn up
    body = panel(provinceInfo, undefined, undefined, stop === 'peek' && provinceInfo.isPlayer);
  }
  const sentText = sent && sentLine(view, sent);
  const heights = sheetHeights(viewportH, TOP_BAR_H, tabH);
  useBackCloses(body !== null && stop !== 'closed' || modeMenu || gameMenu || searching, () => (searching ? setSearching(false) : gameMenu ? setGameMenu(false) : (setModeMenu(false), close())));
  // a phone on its side has no half way
  const shown: SheetStop = body === null ? 'closed' : stop === 'half' && heights.half === undefined ? 'full' : stop;

  // the target being confirmed is drawn as the selected province
  const mapSel = target.kind === 'confirm' ? target.to : p.mapProps.selectedProvince;
  const minPeek = target.kind !== 'off' ? TARGET_PEEK_H : (tab === 'map' && provinceInfo ? Math.min(PROVINCE_PEEK_H, Math.floor((viewportH - TOP_BAR_H - tabH) * 0.45)) : undefined);
  const exactPeek = target.kind === 'choosing' ? CHOOSING_PEEK_H : target.kind === 'off' ? armyNeed : undefined;
  const peekH = exactPeek ?? peekFor(heights, minPeek);
  /** how far up the round buttons over the map must stand */
  const sheetH = shown === 'closed' ? 0 : shown === 'half' ? sheetPx || Math.max(peekH, heights.half ?? heights.full) : peekH;

  return (
    // touch-action: no double-tap zoom anywhere in the shell
    <div className="relative h-full overflow-hidden" style={{ touchAction: 'manipulation' }}>
      <MobileTopBar
        {...p.topBar}
        onMenu={() => { setModeMenu(false); setGameMenu((o) => !o); }}
        height={TOP_BAR_H}
        stock={view.stock}
        low={lowGoods(view)}
        goods={goodsStatus(view)}
        goldPerDay={view.income.money}
        onEconomy={openStores}
      />
      <main className="absolute inset-x-0" style={{ top: TOP_BAR_H, bottom: tabH }}>
        <WorldMap
          {...p.mapProps}
          mapMode={mapMode}
          onMapMode={setMapMode}
          boxing={boxing}
          onBoxing={setBoxing}
          candidates={candidates}
          selectedProvince={mapSel}
          selectedNation={mapSel === null ? null : p.mapProps.owners[mapSel]}
          touch
          onSelect={(province) => tap(province === null ? { kind: 'sea' } : { kind: 'province', province })}
          onArmyClick={(army) => tap({ kind: 'army', army })}
          onTapEmpty={() => tap({ kind: 'sea' })}
          focusArmy={focusArmy}
          covered={sheetH}
        />
      </main>
      <BottomSheet
        content={tab} reading={tab === 'paper' || tab === 'post'}
        stop={shown === 'half' && target.kind !== 'off' ? 'peek' : shown} onStop={onStop} title={title} exactPeek={exactPeek}
        icon={head && <span className="flex shrink-0 items-center gap-1"><Flag nation={head.flag} own={head.banner} width={30} /><span className="h-5 w-1 rounded-full border border-ink/50" style={{ background: head.color }} aria-hidden /></span> || armyHead && <span className="h-7 w-1.5 shrink-0 rounded-full border border-ink/50" style={{ background: armyHead.color }} aria-hidden />}
        sub={armyHead ? armyHead.line : head ? [head.place === title ? head.name : '', countrySubtitle({ ...head, place: undefined })].filter(Boolean).join(' · ') : undefined}
        bottomOffset={tabH} topOffset={TOP_BAR_H} minPeek={minPeek} action={action} onHeight={setSheetPx}
        fit={target.kind === 'off' && (tab === 'post' || tab === 'paper' || tab === 'map' && selectedArmy !== null)}>
        <RoomContext.Provider value={room}>{body}</RoomContext.Provider>
      </BottomSheet>
      {gameMenu && (
        <div className="fixed inset-0 z-50" style={{ top: TOP_BAR_H }} onClick={() => setGameMenu(false)}>
          <div role="group" aria-label={SHEET.menu} className="wood-bar absolute right-2 top-1 flex min-w-[200px] flex-col rounded-sm border border-amber-500/50 font-display text-[15px] text-amber-100 shadow-lg">
            <button type="button" onClick={p.onSettings} className="flex h-11 items-center gap-2.5 px-4 text-left hover:bg-white/10"><Settings className="h-4 w-4" aria-hidden /> {SHEET.settings}</button>
            <button type="button" onClick={openTellUs} className="flex h-11 items-center gap-2.5 border-t border-amber-500/40 px-4 text-left hover:bg-white/10"><MessageCircle className="h-4 w-4" aria-hidden /> {TELL_US}</button>
            <button type="button" onClick={p.topBar.onMenu} className="flex min-h-12 items-center gap-2.5 border-t border-amber-500/40 px-4 py-1.5 text-left hover:bg-white/10"><DoorOpen className="h-4 w-4" aria-hidden /> <span className="leading-tight">{SHEET.leave}<span className="block font-body text-[13px] text-amber-100/75">{p.leaveNote}</span></span></button>
          </div>
        </div>
      )}
      {modeMenu && shown === 'closed' && tab === 'map' && (
        <div
          role="group"
          aria-label={SHEET.mapMode}
          className="wood-bar fixed right-[62px] z-30 flex flex-col overflow-y-auto rounded-sm border border-amber-500/50 shadow-lg"
          style={{ bottom: tabH + 8, maxHeight: viewportH - TOP_BAR_H - tabH - 16 }}
        >
          {MAP_MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mapMode === m}
              onClick={() => {
                setMapMode(m);
                setModeMenu(false);
              }}
              className={`h-11 px-4 text-left font-display text-[15px] ${mapMode === m ? 'bg-amber-500 font-bold text-wood-dark' : 'text-amber-100 hover:bg-white/10'}`}
            >
              {MAP_MODE_LABEL[m]}
            </button>
          ))}
          <div className="flex h-9 items-center px-4 text-[14px] text-amber-100/80">What is this?<InfoDot about="mapModes" dark /></div>
        </div>
      )}
      {sent && sentText && shown !== 'full' && !many && (
        <div role="status" className="wood-bar fixed left-2 right-[64px] z-30 flex h-11 items-center gap-2 rounded-sm border border-amber-500/60 pl-3 pr-1 font-body text-[15px] text-amber-50 shadow-lg" style={{ bottom: tabH + sheetH + 10 }}>
          <span className="min-w-0 flex-1 truncate">{sentText}</span>
          {sent.undo && (
            <button type="button" onClick={() => { order(sent.undo!); setSent(null); }} className="h-9 shrink-0 rounded-sm border border-amber-500/60 px-3 font-semibold text-amber-200 hover:bg-white/10">
              {SHEET.undo}
            </button>
          )}
        </div>
      )}
      {shown !== 'full' && !many && (
        <button
          type="button"
          onClick={() => {
            setTarget(OFF);
            p.topBar.onFocusHome();
          }}
          aria-label={SHEET.myCountry}
          title={SHEET.myCountry}
          className="wood-bar fixed right-3 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/60 text-amber-200 shadow-lg"
          style={{ bottom: tabH + sheetH + 10, transition: 'bottom 160ms ease-out' }}
        >
          <Home className="h-5 w-5" aria-hidden />
        </button>
      )}
      {shown === 'closed' && canOrder && !many && (
        <button
          type="button" aria-label={CHOOSE_SEVERAL} title={CHOOSE_SEVERAL} aria-pressed={boxing}
          onClick={() => { setTarget(OFF); setModeMenu(false); setBoxing((o) => !o); }}
          className={`fixed right-3 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/60 shadow-lg ${boxing ? 'bg-amber-500 text-wood-dark' : 'wood-bar text-amber-200'}`}
          style={{ bottom: tabH + 166 }}
        >
          <BoxSelect className="h-5 w-5" aria-hidden />
        </button>
      )}
      {many && shown === 'closed' && <div className="fixed inset-x-2 z-30" style={{ bottom: tabH + 8 }}><GroupCard touch view={view} armies={p.grouped} order={order} onClose={p.onUngroup} onPick={pickArmy} /></div>}
      {shown === 'closed' && !many && (
        <button
          type="button" aria-label={SHEET.mapMode} title={SHEET.mapMode} aria-expanded={modeMenu}
          onClick={() => { setTarget(OFF); setModeMenu((o) => !o); }}
          className="wood-bar fixed right-3 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/60 text-amber-200 shadow-lg"
          style={{ bottom: tabH + 114 }}
        >
          <Layers className="h-5 w-5" aria-hidden />
        </button>
      )}
      {shown !== 'full' && !searching && !many && (
        <button
          type="button"
          onClick={() => {
            setTarget(OFF);
            setModeMenu(false);
            setSearching(true);
          }}
          aria-label={FIND}
          title={FIND}
          className="wood-bar fixed right-3 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/60 text-amber-200 shadow-lg"
          style={{ bottom: tabH + sheetH + 62, transition: 'bottom 160ms ease-out' }}
        >
          <Search className="h-5 w-5" aria-hidden />
        </button>
      )}
      {searching && (
        <div className="fixed inset-x-2 z-50" style={{ top: TOP_BAR_H + 8 }}>
          <MapSearch
            view={view}
            onClose={() => setSearching(false)}
            onFind={(f) => {
              setTarget(OFF);
              setTab('map');
              setStop('peek');
              p.onFind(f);
            }}
          />
        </div>
      )}
      {p.overlay && (
        // data-sheet lets overlay parts hide under a full sheet (Tailwind: group-data-[sheet=full]:hidden)
        <div data-sheet={shown} className="group pointer-events-none fixed inset-x-0 z-40" style={{ top: TOP_BAR_H, bottom: tabH }}>
          {p.overlay}
        </div>
      )}
      {safeProbe}
      <TabBar tabs={p.tabs} active={tab} onTab={onTab} ready={canOrder ? readyCount(view) : 0} postCount={postBadgeCount(view, !!p.awayPending) + (p.unread ?? 0)} />
    </div>
  );
}
