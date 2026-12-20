// A match on the server: the same map and panels as the single-player game, fed with the views the
// server sends for the player's own nation. Orders go to the server; no pause, no speeds, no browser save.
import { Home, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Newspaper } from '../match/newspaper';
import type { AwaySummary, Clock, MatchInfo } from '../match/protocol';
import { MatchConnection, type ConnectionStatus } from '../net/connection';
import { colorNations, project, STEPS_PER_DAY, type NationId, type NationView, type Order, type Trade } from '../sim';
import { WORLD } from '../world/world';
import { clockText } from './clockText';
import { actionsFor, armyStance, type DiplomacyAction } from './diplomacy';
import { armyClicked, type Selection } from './input';
import { armyPoint, calendarDate, stateContext, TERRAIN_NAME } from './text';
import { ArmyCard } from './ui/ArmyCard';
import { CountryPanel, type CountryInfo, type DiplomacyRow, type Relation } from './ui/CountryPanel';
import { Inbox } from './ui/Inbox';
import { ProvinceSection } from './ui/ProvinceSection';
import { TopBar } from './ui/TopBar';
import { WorldMap, type ArmyMarker } from './WorldMap';
import { STOCK_NAME } from './words';

const NONE: Selection = { army: null, province: null };

function socketUrl(): string {
  return `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;
}

/** "Frankrike", "Frankrike och Italien", "Frankrike, Italien och Spanien" */
function namesText(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} och ${names.at(-1)}`;
}

export function MatchApp({ code, playerKey }: { code: string; playerKey: string }) {
  const connRef = useRef<MatchConnection | null>(null);
  const [view, setView] = useState<NationView | null>(null);
  const [clock, setClock] = useState<Clock | null>(null);
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  /** why the connection stopped for good */
  const [stopped, setStopped] = useState<string | null>(null);
  // kept for the scoreboard, newspaper and away summary (Task 14)
  const [, setPaper] = useState<Newspaper | null>(null);
  const [, setAway] = useState<AwaySummary | null>(null);
  const [over, setOver] = useState<{ winner: NationId | null; allies: NationId[] } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const [selection, setSelection] = useState<Selection>(NONE);
  const [focus, setFocus] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const firstView = useRef(true);

  const flash = useCallback((text: string) => {
    setNote(text);
    window.setTimeout(() => setNote((n) => (n === text ? null : n)), 3500);
  }, []);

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
      onPaper: setPaper,
      onOver: (winner, allies) => setOver({ winner, allies }),
      onError: (message, final) => (final ? setStopped(message) : flash(message)),
      onStatus: setStatus,
    });
    connRef.current = conn;
    return () => {
      conn.close();
      if (connRef.current === conn) connRef.current = null;
    };
  }, [playerKey, attempt, flash]);

  // the clock text counts down with real time
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const canOrder = !!view && view.winner === null && !over && !!view.nations[view.me]?.alive && match?.status !== 'waiting';
  const order = useCallback(
    async (o: Order): Promise<boolean> => {
      const conn = connRef.current;
      if (!conn) return false;
      const r = await conn.submit(o);
      if (!r.ok) flash(r.reason);
      return r.ok;
    },
    [flash],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') setSelection(NONE);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- what the map shows ----
  const worldColors = useMemo(() => colorNations(WORLD), []);
  const ownerKey = view ? view.provinces.map((p) => p.owner).join(',') : '';
  const owners = useMemo(() => (view ? view.provinces.map((p) => p.owner) : WORLD.provinces.map((p) => p.nation)), [ownerKey]); // eslint-disable-line react-hooks/exhaustive-deps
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
      const army = selectedArmy.id;
      void order({ type: 'move', nation: view.me, army, to: p }).then((ok) => ok && setSelection((s) => (s.army === army ? NONE : s)));
      return;
    }
    setSelection(p === null ? NONE : { army: null, province: p });
  };

  const onArmy = (id: number) => {
    if (!view) return;
    const r = armyClicked(view, selection, id, canOrder);
    if (r.order) {
      const army = selection.army;
      void order(r.order).then((ok) => ok && setSelection((s) => (s.army === army ? NONE : s)));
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
          onBuild={(building) => void order({ type: 'build', nation: view.me, province: pv.id, building })}
          onRecruit={(unit) => void order({ type: 'recruit', nation: view.me, province: pv.id, unit })}
        />
      ),
    };
  }, [view, selection.province, canOrder, order]);

  const onDiplomacy = (action: DiplomacyAction, target: number, trade?: Trade) => {
    if (!view) return;
    const nation = view.me;
    if (action === 'declareWar') void order({ type: 'declareWar', nation, target });
    else if (action === 'cancelTreaty') void order({ type: 'cancelTreaty', nation, target });
    else if (action === 'trade') {
      if (trade) void order({ type: 'propose', nation, target, kind: 'trade', trade });
    } else void order({ type: 'propose', nation, target, kind: action });
  };

  const me = view ? view.nations[view.me] : undefined;
  const sc = view?.statecraft;
  const proj = view && sc ? project(sc, stateContext(view)) : null;
  const winner = over ? over.winner : (view?.winner ?? null);
  const ended = !!over || (view !== null && view.winner !== null);
  const winnerNames = view && winner !== null ? namesText([winner, ...(over?.allies ?? [])].map((id) => view.nations[id]?.name ?? 'Okänt land')) : null;

  return (
    <div className="flex h-full flex-col">
      <TopBar
        date={view ? calendarDate(view.tick) : (match?.name ?? `Match ${code}`)}
        dayProgress={view ? (view.tick % STEPS_PER_DAY) / STEPS_PER_DAY : 0}
        nationName={me?.name ?? null}
        gold={view?.stock.money ?? 0}
        goldPerDay={view?.income.money ?? 0}
        stability={sc?.stability ?? 0}
        stabilityTrend={proj && sc ? Math.sign(proj.stabilityTarget - sc.stability) : 0}
        influence={sc?.influence ?? 0}
        influencePerDay={proj?.influence ?? 0}
        clock={clock ? clockText(clock, now) : 'Ansluter…'}
        onFocusHome={() => {
          setFocus((f) => f + 1);
          if (me) setSelection({ army: null, province: me.capital });
        }}
        right={
          <a href="/" aria-label="Till startsidan" title="Till startsidan" className="flex h-11 w-11 items-center justify-center rounded-sm text-amber-100/90 hover:bg-wood-light">
            <Home className="h-5 w-5" aria-hidden />
          </a>
        }
      />
      <main className="relative min-h-0 flex-1">
        <WorldMap
          world={WORLD}
          owners={owners}
          colors={colors}
          player={view?.me ?? null}
          enemies={enemies}
          fogged={fogged}
          selectedNation={selection.province === null ? null : owners[selection.province]}
          selectedProvince={selection.province}
          onSelect={onProvince}
          focusPlayer={focus}
          describe={describe}
          nationNames={view?.nations.map((n) => n.name)}
          armies={markers}
          selectedArmy={selection.army}
          onArmyClick={onArmy}
        />
        {view && <Inbox view={view} onRespond={(proposal, accept) => void order({ type: 'respond', nation: view.me, proposal, accept })} />}
        <CountryPanel
          info={info}
          onClose={() => setSelection(NONE)}
          onPolicy={(p) => view && void order({ type: 'setPolicy', nation: view.me, ...p })}
          onReform={(government) => view && void order({ type: 'reform', nation: view.me, government })}
          onDiplomacy={onDiplomacy}
        />
        {view && selectedArmy && (
          <div className="absolute bottom-4 left-20 z-20">
            <ArmyCard
              view={view}
              army={selectedArmy}
              onHalt={() => void order({ type: 'halt', nation: view.me, army: selectedArmy.id })}
              onSplit={(units) => void order({ type: 'split', nation: view.me, army: selectedArmy.id, units })}
              onMerge={(into) => {
                void order({ type: 'merge', nation: view.me, army: selectedArmy.id, into });
                setSelection({ army: into, province: null });
              }}
              onClose={() => setSelection(NONE)}
            />
          </div>
        )}
        {ended && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2" role="status">
            <div className="pause-ribbon px-10 py-1 font-display text-[17px] font-semibold tracking-[0.12em] text-amber-50">
              {winnerNames ? `Matchen är slut – ${winnerNames} vinner` : 'Matchen är slut – ingen vinner'}
            </div>
          </div>
        )}
        {stopped ? (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/45 p-4">
            <section role="dialog" aria-label="Frånkopplad" className="wood-frame w-[min(92vw,420px)] rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
              <div className="parchment rounded-[2px] p-5 text-center text-ink">
                <h2 className="font-display text-[24px] font-bold">Frånkopplad</h2>
                <p className="mt-2 font-body text-[16px]">{stopped}</p>
                <button
                  type="button"
                  onClick={() => setAttempt((a) => a + 1)}
                  className="mt-4 h-11 w-full rounded-sm bg-[#7a231d] font-display text-[14px] font-semibold text-amber-50 hover:bg-[#8e2a22]"
                >
                  Spela här i stället
                </button>
              </div>
            </section>
          </div>
        ) : (
          status !== 'open' && (
            <div role="status" className="absolute left-1/2 top-14 z-30 flex -translate-x-1/2 items-center gap-2 rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
              <WifiOff className="h-4 w-4" aria-hidden />
              {view ? 'Kontakten med servern bröts – försöker igen…' : 'Ansluter till matchen…'}
            </div>
          )
        )}
        {note && (
          <div role="status" className="absolute bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
            {note}
          </div>
        )}
      </main>
    </div>
  );
}
