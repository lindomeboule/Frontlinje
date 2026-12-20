// Dev-only page (/world.html): the new look on its own — map, top bar and country panel with the statecraft
// rules running for every nation. Not the real game: armies, economy and diplomacy are joined in later.
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  GOVERNMENTS, START_STATECRAFT, checkPolicy, checkReform, dailyStatecraft, project, reform,
  type Government, type StateContext, type Statecraft,
} from '../sim/statecraft';
import { WORLD } from '../world/world';
import { nationColors } from './mapModel';
import { CountryPanel, type CountryInfo, type DiplomacyRow, type Relation } from './ui/CountryPanel';
import { TopBar, type GameSpeed } from './ui/TopBar';
import { WorldMap } from './WorldMap';
import './styles.css';

const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const DAYS_IN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function dateOf(day: number): string {
  let year = 1910, d = day;
  while (d >= 365) (d -= 365), year++;
  let m = 0;
  while (d >= DAYS_IN[m]) (d -= DAYS_IN[m]), m++;
  return `${d + 1} ${MONTHS[m]} ${year}`;
}
const MS_PER_DAY: Record<GameSpeed, number> = { 0: Infinity, 1: 2400, 2: 1200, 3: 500 };
const govs = Object.keys(GOVERNMENTS) as Government[];

function Preview() {
  const owners = useMemo(() => WORLD.provinces.map((p) => p.nation), []);
  const colors = useMemo(() => nationColors(WORLD), []);
  const [player, setPlayer] = useState(() => WORLD.nations.findIndex((n) => n.name === 'Sverige'));
  const [states, setStates] = useState<Statecraft[]>(() =>
    WORLD.nations.map((_, i) => ({ ...START_STATECRAFT, budget: { ...START_STATECRAFT.budget }, government: govs[(i * 7) % govs.length] })),
  );
  const [treasury, setTreasury] = useState<number[]>(() => WORLD.nations.map(() => 200));
  const [relations, setRelations] = useState<Map<string, Relation>>(() => new Map());
  const [day, setDay] = useState(0);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState<GameSpeed>(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [focus, setFocus] = useState(0);
  const [note, setNote] = useState<string | null>(null);

  const key = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const relationOf = useCallback((a: number, b: number): Relation => relations.get(key(a, b)) ?? 'peace', [relations]);
  const warsOf = useCallback((n: number) => [...relations].filter(([k, r]) => r === 'war' && k.split('|').map(Number).includes(n)).length, [relations]);
  const context = useCallback((n: number): StateContext => ({ baseMoney: WORLD.nations[n].provinces.length * 8, wars: warsOf(n), starving: false }), [warsOf]);

  // the clock: a day passes every MS_PER_DAY; the thin line in the top bar shows the day running
  const last = useRef(performance.now());
  useEffect(() => {
    let raf = 0;
    const frame = (now: number) => {
      const span = MS_PER_DAY[speed];
      if (Number.isFinite(span)) {
        const t = (now - last.current) / span;
        if (t >= 1) {
          last.current = now;
          setDay((d) => d + 1);
          setStates((all) => all.map((s, n) => { const c = { ...s }; dailyStatecraft(c, context(n)); return c; }));
          setTreasury((all) => all.map((g, n) => g + project(states[n], context(n)).net));
          setProgress(0);
        } else setProgress(t);
      } else last.current = now;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [speed, context, states, progress]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        setSpeed((s) => (s === 0 ? 1 : 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const flash = (text: string) => {
    setNote(text);
    window.setTimeout(() => setNote((n) => (n === text ? null : n)), 3200);
  };

  const enemies = useMemo(() => new Set(WORLD.nations.map((_, n) => n).filter((n) => relationOf(player, n) === 'war')), [player, relationOf]);
  const selNation = selected === null ? null : owners[selected];
  const me = states[player];
  const mine = project(me, context(player));

  const info: CountryInfo | null = useMemo(() => {
    if (selNation === null) return null;
    const around = new Map<number, boolean>();
    for (const p of WORLD.nations[selNation].provinces)
      for (const l of WORLD.provinces[p].links) {
        const o = owners[l.to];
        if (o !== selNation) around.set(o, (around.get(o) ?? false) || !l.sea);
      }
    const rows: DiplomacyRow[] = [...around].map(([n, land]) => ({ nation: n, name: WORLD.nations[n].name, color: colors[n], relation: relationOf(selNation, n), neighbour: land }));
    rows.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    return {
      id: selNation,
      name: WORLD.nations[selNation].name,
      color: colors[selNation],
      isPlayer: selNation === player,
      provinces: WORLD.nations[selNation].provinces.length,
      provinceName: selected === null ? null : WORLD.provinces[selected].name,
      treasury: treasury[selNation],
      armies: 1,
      units: 5,
      statecraft: states[selNation],
      context: context(selNation),
      day,
      relationToPlayer: selNation === player ? undefined : relationOf(player, selNation),
      diplomacy: rows,
    };
  }, [selNation, selected, player, states, treasury, day, colors, owners, relationOf, context]);

  return (
    <div className="flex h-full flex-col">
      <TopBar
        date={dateOf(day)}
        dayProgress={progress}
        nationName={WORLD.nations[player].name}
        gold={treasury[player]}
        goldPerDay={mine.net}
        stability={me.stability}
        stabilityTrend={Math.sign(mine.stabilityTarget - me.stability)}
        influence={me.influence}
        influencePerDay={mine.influence}
        speed={speed}
        onSpeed={setSpeed}
        onFocusHome={() => setFocus((f) => f + 1)}
      />
      <main className="relative min-h-0 flex-1">
        <WorldMap
          world={WORLD}
          owners={owners}
          colors={colors}
          player={player}
          enemies={enemies}
          selectedNation={selNation}
          selectedProvince={selected}
          onSelect={setSelected}
          focusPlayer={focus}
          describe={(p) => (owners[p] === player ? 'Ditt rike' : relationOf(player, owners[p]) === 'war' ? 'I krig med dig' : GOVERNMENTS[states[owners[p]].government].name)}
        />
        <CountryPanel
          info={info}
          onClose={() => setSelected(null)}
          onPolicy={(p) => {
            const why = checkPolicy(p);
            if (why) return flash(why);
            setStates((all) => all.map((s, n) => (n === player ? { ...s, ...p } : s)));
          }}
          onReform={(g) => {
            const why = checkReform(me, g, day);
            if (why) return flash(why);
            setStates((all) => all.map((s, n) => { if (n !== player) return s; const c = { ...s }; reform(c, g, day); return c; }));
            flash(`Riket är nu ${GOVERNMENTS[g].name.toLowerCase()}.`);
          }}
          onDiplomacy={(action, n) => {
            setRelations((r) => new Map(r).set(key(player, n), action));
            flash(action === 'war' ? `Du har förklarat krig mot ${WORLD.nations[n].name}.` : `${WORLD.nations[n].name} gick med på förslaget (prov: alla säger ja).`);
          }}
          onBecome={(n) => {
            setPlayer(n);
            flash(`Du styr nu ${WORLD.nations[n].name}.`);
          }}
        />
        {speed === 0 && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2" role="status">
            <div className="pause-ribbon px-10 py-1 font-display text-[17px] font-semibold tracking-[0.2em] text-amber-50">PAUSAT</div>
          </div>
        )}
        {note && (
          <div role="status" className="absolute bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-sm border border-amber-500/50 bg-wood/95 px-4 py-2 font-body text-[15px] text-amber-50 shadow-lg">
            {note}
          </div>
        )}
        {speed === 0 && day === 0 && selected === null && (
          <div className="parchment absolute bottom-6 left-1/2 z-20 w-[min(92vw,460px)] -translate-x-1/2 rounded-sm border border-amber-600/50 px-4 py-3 font-body text-[15px] text-ink shadow-xl">
            Du styr <b>{WORLD.nations[player].name}</b>. Klicka på ett land för att öppna dess akt. Starta tiden med ▶ eller mellanslag. <i>(Provsida: arméerna kopplas in senare.)</i>
          </div>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
