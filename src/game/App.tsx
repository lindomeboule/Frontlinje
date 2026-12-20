// The game screen: the world map with its armies, the top bar, the country panel and the start screen.
// It reads the game only through viewFor and changes it only through orders given to the loop.
import { Menu } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameLoop, UI_SPEEDS } from '../app/loop';
import { clearSave, loadFromBrowser, saveToBrowser } from '../app/save';
import {
  createWorldGame, colorNations, project, STEPS_PER_DAY, viewFor,
  type GameState, type NationView, type Order, type Trade,
} from '../sim';
import { WORLD } from '../world/world';
import { actionsFor, armyStance, type DiplomacyAction } from './diplomacy';
import { armyClicked, type Selection } from './input';
import { StartScreen } from './StartScreen';
import { armyPoint, calendarDate, stateContext, TERRAIN_NAME } from './text';
import { ViewThrottle } from './refresh';
import { ArmyCard } from './ui/ArmyCard';
import { CountryPanel, type CountryInfo, type DiplomacyRow, type Relation } from './ui/CountryPanel';
import { Inbox } from './ui/Inbox';
import { ProvinceSection } from './ui/ProvinceSection';
import { TopBar, type GameSpeed } from './ui/TopBar';
import { WorldMap, type ArmyMarker } from './WorldMap';
import { STOCK_NAME } from './words';

const SWEDEN = Math.max(0, WORLD.nations.findIndex((n) => n.name === 'Sverige'));
/** the screen is redrawn at most this often while time runs; orders and clicks redraw at once */
const VIEW_EVERY_MS = 150;
const NONE: Selection = { army: null, province: null };

const isWorldGame = (s: GameState) => s.provinces.length === WORLD.provinces.length && s.nations.length === WORLD.nations.length;
const humanOf = (s: GameState) => s.nations.find((n) => n.isHuman)?.id ?? 0;

function readSave(): GameState | null {
  const s = loadFromBrowser();
  return s && isWorldGame(s) && s.winner === null ? s : null;
}

export function App({ onPlayWithFriends }: { onPlayWithFriends?(): void } = {}) {
  const [phase, setPhase] = useState<'start' | 'play'>('start');
  const [saved, setSaved] = useState<GameState | null>(readSave);
  const [choice, setChoice] = useState(SWEDEN);
  const [startFocus, setStartFocus] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  const loopRef = useRef<GameLoop | null>(null);
  const meRef = useRef(0);
  const dirty = useRef(true);
  const [view, setView] = useState<NationView | null>(null);
  const [gear, setGear] = useState<GameSpeed>(0);
  const lastGear = useRef<GameSpeed>(1);
  const [selection, setSelection] = useState<Selection>(NONE);
  const [focus, setFocus] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [dayProgress, setDayProgress] = useState(0);
  const [endSeen, setEndSeen] = useState(false);

  const flash = useCallback((text: string) => {
    setNote(text);
    window.setTimeout(() => setNote((n) => (n === text ? null : n)), 3500);
  }, []);

  const start = useCallback(
    (state: GameState) => {
      loopRef.current = new GameLoop(state, { onRejected: (_o, reason) => flash(reason), onDay: (s) => saveToBrowser(s) });
      meRef.current = humanOf(state);
      saveToBrowser(state);
      setView(viewFor(state, meRef.current));
      setSelection(NONE);
      setGear(0);
      setEndSeen(false);
      setPhase('play');
      setFocus((f) => f + 1);
    },
    [flash],
  );

  const toMenu = () => {
    const loop = loopRef.current;
    if (loop) {
      loop.speed = 0;
      if (loop.state.winner === null) saveToBrowser(loop.state);
    }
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
    if (gear === 0 && loop.state.winner === null) saveToBrowser(loop.state);
  }, [gear, phase]);

  useEffect(() => {
    if (phase !== 'play') return;
    let raf = 0, prev = performance.now();
    const throttle = new ViewThrottle(VIEW_EVERY_MS);
    const frame = (now: number) => {
      const loop = loopRef.current;
      try {
        if (loop) {
          const ran = loop.advance(now - prev);
          if (throttle.due(now, ran, dirty.current)) {
            dirty.current = false;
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
        setMessage('Spelet råkade ut för ett fel och kunde inte fortsätta. Starta ett nytt.');
        setPhase('start');
        return;
      }
      prev = now;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onHide = () => {
      const loop = loopRef.current;
      if (document.hidden && loop && loop.state.winner === null) saveToBrowser(loop.state);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [phase]);

  const canOrder = !!view && view.winner === null && !!view.nations[view.me]?.alive;
  const order = useCallback((o: Order): boolean => {
    const loop = loopRef.current;
    if (!loop) return false;
    dirty.current = true;
    return loop.submit(o).ok;
  }, []);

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
      } else if (e.code === 'Escape') setSelection(NONE);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  // ---- what the map shows ----
  const ownerKey = view ? view.provinces.map((p) => p.owner).join(',') : '';
  const owners = useMemo(() => (view ? view.provinces.map((p) => p.owner) : WORLD.provinces.map((p) => p.nation)), [ownerKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const worldColors = useMemo(() => colorNations(WORLD), []);
  const colors = useMemo(() => (view ? view.nations.map((n) => n.color) : worldColors), [view?.nations.length, worldColors]); // eslint-disable-line react-hooks/exhaustive-deps
  const enemyKey = view ? view.nations.filter((n) => n.relation === 'war').map((n) => n.id).join(',') : '';
  const enemies = useMemo(() => new Set(enemyKey ? enemyKey.split(',').map(Number) : []), [enemyKey]);
  const fogKey = view ? view.provinces.filter((p) => !p.visible).map((p) => p.id).join(',') : '';
  const fogged = useMemo(() => new Set(fogKey ? fogKey.split(',').map(Number) : []), [fogKey]);
  const selectedArmy = view && selection.army !== null ? (view.armies.find((a) => a.id === selection.army) ?? null) : null;

  useEffect(() => {
    if (selection.army !== null && view && !selectedArmy) setSelection(NONE);
  }, [selection.army, view, selectedArmy]);

  const markers = useMemo<ArmyMarker[]>(() => {
    if (!view) return [];
    return view.armies.map((a) => {
      const [x, y] = armyPoint(view, a);
      const owner = view.nations[a.owner];
      const route = a.id === selection.army && a.owner === view.me && a.path.length ? [[x, y] as [number, number], ...a.path.map((p) => view.provinces[p].center)] : undefined;
      return {
        id: a.id,
        x,
        y,
        color: owner?.color ?? '#888',
        units: a.units,
        stance: armyStance(view, a.owner),
        inBattle: a.inBattle,
        route,
        title: `${a.owner === view.me ? 'Din armé' : (owner?.name ?? 'Okänd')}: ${a.units} enheter`,
      };
    });
  }, [view, selection.army]);

  const onProvince = (p: number | null) => {
    if (!view) return;
    if (p !== null && selectedArmy && selectedArmy.owner === view.me && canOrder) {
      // a march order given is done with: let go of the army, so the next click opens a country again
      if (order({ type: 'move', nation: view.me, army: selectedArmy.id, to: p })) setSelection(NONE);
      return;
    }
    setSelection(p === null ? NONE : { army: null, province: p });
  };

  const onArmy = (id: number) => {
    if (!view) return;
    const r = armyClicked(view, selection, id, canOrder);
    if (r.order) {
      if (order(r.order)) setSelection(NONE);
    } else setSelection(r.selection);
  };

  const describe = (p: number): string | undefined => {
    if (!view) return undefined;
    if (selectedArmy && selectedArmy.owner === view.me && canOrder && !selectedArmy.inBattle) return 'Klicka för att marschera hit.';
    const pv = view.provinces[p];
    const owner = view.nations[pv.owner];
    const rel = pv.owner === view.me ? 'Ditt rike' : owner?.relation === 'war' ? 'I krig med dig' : owner?.relation === 'alliance' ? 'Allierad' : null;
    return [rel, TERRAIN_NAME[pv.terrain], STOCK_NAME[pv.resource]].filter(Boolean).join(' · ');
  };

  // ---- the country panel ----
  const info = useMemo<CountryInfo | null>(() => {
    if (!view || selection.province === null) return null;
    const pv = view.provinces[selection.province];
    const n = view.nations[pv.owner];
    if (!n) return null;
    const isPlayer = n.id === view.me;
    const around = new Map<number, boolean>();
    for (const p of view.provinces)
      if (p.owner === n.id)
        for (const l of WORLD.provinces[p.id].links) {
          const o = view.provinces[l.to].owner;
          if (o !== n.id) around.set(o, (around.get(o) ?? false) || !l.sea);
        }
    const rows: DiplomacyRow[] = [...around].map(([o, land]) => {
      const other = view.nations[o];
      const relation: Relation = isPlayer
        ? (other.relation ?? 'peace')
        : o === view.me
          ? (n.relation ?? 'peace')
          : n.atWarWith.includes(o) ? 'war' : n.alliedWith.includes(o) ? 'alliance' : 'peace';
      return { nation: o, name: other.name, color: other.color, relation, neighbour: land, opinion: isPlayer ? other.opinionOfMe : undefined };
    });
    rows.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    const theirs = view.armies.filter((a) => a.owner === n.id);
    return {
      id: n.id,
      name: n.name,
      color: n.color,
      isPlayer,
      alive: n.alive,
      provinces: n.provinces,
      government: n.government,
      stability: n.stability,
      discontent: n.discontent,
      own:
        isPlayer && view.statecraft
          ? { statecraft: view.statecraft, context: stateContext(view), stock: view.stock, income: view.income, upkeep: view.upkeep }
          : null,
      armies: theirs.length,
      units: theirs.reduce((s, a) => s + a.units, 0),
      day: Math.floor(view.tick / STEPS_PER_DAY),
      relationToPlayer: isPlayer ? null : n.relation,
      opinionOfMe: isPlayer ? undefined : n.opinionOfMe,
      actions: canOrder ? actionsFor(view, n.id) : [],
      diplomacy: rows,
      province: (
        <ProvinceSection
          province={pv}
          ownerName={n.name}
          isCapital={n.capital === pv.id}
          stock={isPlayer && canOrder ? view.stock : null}
          tick={view.tick}
          onBuild={(building) => order({ type: 'build', nation: view.me, province: pv.id, building })}
          onRecruit={(unit) => order({ type: 'recruit', nation: view.me, province: pv.id, unit })}
        />
      ),
    };
  }, [view, selection.province, canOrder, order]);

  const onDiplomacy = (action: DiplomacyAction, target: number, trade?: Trade) => {
    if (!view) return;
    const nation = view.me;
    if (action === 'declareWar') order({ type: 'declareWar', nation, target });
    else if (action === 'cancelTreaty') order({ type: 'cancelTreaty', nation, target });
    else if (action === 'trade') {
      if (trade) order({ type: 'propose', nation, target, kind: 'trade', trade });
    } else order({ type: 'propose', nation, target, kind: action });
  };

  // ---- the start screen ----
  if (phase === 'start' || !view) {
    const savedNation = saved ? saved.nations[humanOf(saved)] : null;
    return (
      <div className="flex h-full flex-col">
        <main className="relative min-h-0 flex-1">
          <WorldMap
            world={WORLD}
            owners={WORLD.provinces.map((p) => p.nation)}
            colors={worldColors}
            player={choice}
            selectedNation={choice}
            selectedProvince={null}
            onSelect={(p) => {
              if (p === null) return;
              setChoice(WORLD.provinces[p].nation);
              setStartFocus((f) => f + 1);
            }}
            focusPlayer={startFocus}
            describe={(p) => `${WORLD.nations[WORLD.provinces[p].nation].provinces.length} provinser · klicka för att välja`}
          />
          <StartScreen
            names={WORLD.nations.map((n) => n.name)}
            provinces={WORLD.nations.map((n) => n.provinces.length)}
            choice={choice}
            onChoose={(n) => {
              setChoice(n);
              setStartFocus((f) => f + 1);
            }}
            onStart={() => {
              setMessage(null);
              start(createWorldGame(WORLD, { seed: Date.now() >>> 0, human: choice }));
            }}
            saved={savedNation && saved ? { nation: savedNation.name, date: calendarDate(saved.tick) } : null}
            onContinue={() => {
              if (!saved) return;
              setMessage(null);
              if (loopRef.current?.state === saved) {
                setPhase('play');
                dirty.current = true;
              } else start(saved);
            }}
            message={message}
            onFriends={onPlayWithFriends}
          />
        </main>
      </div>
    );
  }

  // ---- the game ----
  const me = view.nations[view.me];
  const sc = view.statecraft;
  const proj = sc ? project(sc, stateContext(view)) : null;
  const over = view.winner !== null || !me?.alive;
  return (
    <div className="flex h-full flex-col">
      <TopBar
        date={calendarDate(view.tick)}
        dayProgress={dayProgress}
        nationName={me?.name ?? null}
        gold={view.stock.money}
        goldPerDay={view.income.money}
        stability={sc?.stability ?? 0}
        stabilityTrend={proj ? Math.sign(proj.stabilityTarget - (sc?.stability ?? 0)) : 0}
        influence={sc?.influence ?? 0}
        influencePerDay={proj?.influence ?? 0}
        speed={gear}
        onSpeed={(g) => {
          if (g !== 0) lastGear.current = g;
          setGear(g);
        }}
        onFocusHome={() => {
          setFocus((f) => f + 1);
          if (me) setSelection({ army: null, province: me.capital });
        }}
        right={
          <button type="button" onClick={toMenu} aria-label="Meny" title="Meny" className="flex h-11 w-11 items-center justify-center rounded-sm text-amber-100/90 hover:bg-wood-light">
            <Menu className="h-5 w-5" aria-hidden />
          </button>
        }
      />
      <main className="relative min-h-0 flex-1">
        <WorldMap
          world={WORLD}
          owners={owners}
          colors={colors}
          player={view.me}
          enemies={enemies}
          fogged={fogged}
          selectedNation={selection.province === null ? null : owners[selection.province]}
          selectedProvince={selection.province}
          onSelect={onProvince}
          focusPlayer={focus}
          describe={describe}
          nationNames={view.nations.map((n) => n.name)}
          armies={markers}
          selectedArmy={selection.army}
          onArmyClick={onArmy}
        />
        <Inbox view={view} onRespond={(proposal, accept) => order({ type: 'respond', nation: view.me, proposal, accept })} />
        <CountryPanel
          info={info}
          onClose={() => setSelection(NONE)}
          onPolicy={(p) => order({ type: 'setPolicy', nation: view.me, ...p })}
          onReform={(government) => order({ type: 'reform', nation: view.me, government })}
          onDiplomacy={onDiplomacy}
        />
        {selectedArmy && (
          <div className="absolute bottom-4 left-20 z-20">
            <ArmyCard
              view={view}
              army={selectedArmy}
              onHalt={() => order({ type: 'halt', nation: view.me, army: selectedArmy.id })}
              onSplit={(units) => order({ type: 'split', nation: view.me, army: selectedArmy.id, units })}
              onMerge={(into) => {
                order({ type: 'merge', nation: view.me, army: selectedArmy.id, into });
                setSelection({ army: into, province: null });
              }}
              onClose={() => setSelection(NONE)}
            />
          </div>
        )}
        {gear === 0 && !over && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2" role="status">
            <div className="pause-ribbon px-10 py-1 font-display text-[17px] font-semibold tracking-[0.2em] text-amber-50">PAUSAT</div>
          </div>
        )}
        {gear === 0 && view.tick === 0 && selection.province === null && selection.army === null && (
          <div className="parchment absolute bottom-6 left-1/2 z-20 w-[min(92vw,480px)] -translate-x-1/2 rounded-sm border border-amber-600/50 px-4 py-3 font-body text-[15px] text-ink shadow-xl">
            Du styr <b>{me?.name}</b>. Klicka på din armé och sedan på en provins för att marschera. Klicka på ett land för att öppna dess akt. Starta tiden med ▶ eller mellanslag.
          </div>
        )}
        {note && (
          <div role="status" className="absolute bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
            {note}
          </div>
        )}
        {over && !endSeen && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/45 p-4">
            <section role="dialog" aria-label="Spelet är slut" className="wood-frame w-[min(92vw,420px)] rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
              <div className="parchment rounded-[2px] p-5 text-center text-ink">
                <h2 className="font-display text-[28px] font-bold">
                  {view.winner === null ? 'Du är utslagen' : view.winner === view.me || me?.alliedWith.includes(view.winner) ? 'Seger!' : `${view.nations[view.winner].name} har vunnit`}
                </h2>
                <p className="mt-2 font-body text-[16px]">
                  {view.winner === null ? 'Ditt rike finns inte längre.' : `${view.nations[view.winner].name} äger ${view.nations[view.winner].provinces} av ${view.provinces.length} provinser.`}
                </p>
                <div className="mt-4 flex gap-2">
                  <button type="button" onClick={() => setEndSeen(true)} className="h-11 flex-1 rounded-sm border border-ink/40 font-display text-[14px] font-semibold hover:bg-ink/10">
                    Titta på kartan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearSave();
                      loopRef.current = null;
                      setSaved(null);
                      setPhase('start');
                    }}
                    className="h-11 flex-1 rounded-sm bg-[#7a231d] font-display text-[14px] font-semibold text-amber-50 hover:bg-[#8e2a22]"
                  >
                    Nytt spel
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
