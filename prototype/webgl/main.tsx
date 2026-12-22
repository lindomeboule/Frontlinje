import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WorldMap } from '../../src/game/WorldMap';
import '../../src/game/styles.css';
import { createGlMap, type GlMap, type Hit } from './glMap';
import { capitals, colors, makeArmies, markers, owners, PLAYER, sides, terrain, world } from './scene';

type Kind = 'webgl' | 'current';
interface Result {
  fps: number;
  /** one frame in twenty is slower than this, ms */
  slow: number;
  worst: number;
}
const RESULTS = 'frontlinje.prototype.webgl';
const readResults = (): Partial<Record<Kind, Result>> => {
  try {
    return JSON.parse(localStorage.getItem(RESULTS) ?? '{}');
  } catch {
    return {};
  }
};

/** Ten seconds of the same wheel steps and drags, sent to whichever map is on the page, with every frame timed. */
async function measure(): Promise<Result> {
  const w = window.innerWidth, h = window.innerHeight, x = w * 0.53, y = h * 0.3;
  const el = document.elementFromPoint(x, y)!;
  const mouse = (type: string, cx: number, cy: number, to: EventTarget = window) =>
    to.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy, button: 0, buttons: type === 'mouseup' ? 0 : 1 }));
  const wheel = (delta: number) => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, deltaY: delta }));
  const frames: number[] = [];
  await new Promise<void>((done) => {
    let start = 0, last = 0, step = 0, held = false;
    const tick = (now: number) => {
      if (!start) start = now;
      else frames.push(now - last);
      last = now;
      const t = (now - start) / 1000;
      // by the clock, not by the frame, and at most one event a frame: a browser joins real wheel and mouse events the same way
      let turn = 0, moved: number | null = null;
      for (const due = Math.floor(t * 30); step < due; step++) {
        const s = step / 30;
        if (s < 2.5) turn -= 32;
        else if (s < 6) moved = (s - 2.5) * 1.8;
        else turn += s < 8 ? 38 : -38;
      }
      if (moved !== null) {
        if (!held) (held = true), mouse('mousedown', x, y, el);
        mouse('mousemove', x + Math.sin(moved) * w * 0.3, y + (1 - Math.cos(moved)) * h * 0.25);
      } else if (held) (held = false), mouse('mouseup', x, y);
      if (turn) wheel(turn);
      if (t < 10) requestAnimationFrame(tick);
      else done();
    };
    requestAnimationFrame(tick);
  });
  const total = frames.reduce((a, b) => a + b, 0), sorted = [...frames].sort((a, b) => b - a);
  return { fps: (frames.length / total) * 1000, slow: sorted[Math.floor(frames.length * 0.05)], worst: sorted[0] };
}

function Fps() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let n = 0, from = performance.now(), raf = 0;
    const tick = (now: number) => {
      n++;
      if (now - from > 500) {
        if (ref.current) ref.current.textContent = `${Math.round((n * 1000) / (now - from))} bilder/s`;
        n = 0;
        from = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <span ref={ref} className="fps" />;
}

function GlView() {
  const canvas = useRef<HTMLCanvasElement>(null), tip = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let map: GlMap | null = null, gone = false, shown = '';
    const hover = (hit: Hit, x: number, y: number) => {
      const el = tip.current;
      if (!el) return;
      const nation = hit.army ? hit.army.owner : hit.province === null ? null : owners[hit.province];
      const line = hit.army ? `Armé, ${hit.army.units} förband` : hit.province === null ? '' : world.provinces[hit.province].name;
      if (shown !== `${nation}|${line}`) {
        shown = `${nation}|${line}`;
        el.style.display = nation === null ? 'none' : 'block';
        if (nation !== null) el.replaceChildren(Object.assign(document.createElement('b'), { textContent: world.nations[nation].name }), line);
      }
      if (nation !== null) el.style.transform = `translate(${Math.min(x + 16, window.innerWidth - 220)}px, ${Math.min(y + 16, window.innerHeight - 70)}px)`;
    };
    createGlMap(canvas.current!, hover).then(
      (m) => {
        if (gone) return m.destroy();
        map = m;
        console.info(`WebGL-kartan: ${Math.round(m.loadMs)} ms till första bilden, ${m.renderer}`);
      },
      (e: Error) => setError(e.message),
    );
    return () => {
      gone = true;
      map?.destroy();
    };
  }, []);
  return (
    <>
      <canvas ref={canvas} className="glmap" tabIndex={0} aria-label="Världskarta" />
      <div ref={tip} className="tip" style={{ left: 0, top: 0, display: 'none' }} />
      {error && <div className="card result">Kartan kunde inte startas: {error}</div>}
    </>
  );
}

function CurrentView() {
  const armies = useMemo(() => markers(makeArmies()), []);
  const [province, setProvince] = useState<number | null>(null);
  const [army, setArmy] = useState<number | null>(null);
  return (
    <WorldMap
      world={world}
      owners={owners}
      colors={colors}
      player={PLAYER}
      sides={sides}
      terrain={terrain}
      nationCapitals={capitals}
      armies={armies}
      selectedNation={null}
      selectedProvince={province}
      onSelect={(p) => {
        setProvince(p);
        setArmy(null);
      }}
      selectedArmy={army}
      onArmyClick={setArmy}
    />
  );
}

function Page() {
  const kind: Kind = new URLSearchParams(window.location.search).get('map') === 'current' ? 'current' : 'webgl';
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState(readResults);
  const go = (k: Kind) => {
    window.location.search = k === 'current' ? '?map=current' : '';
  };
  const run = async () => {
    setRunning(true);
    const all = { ...readResults(), [kind]: await measure() };
    localStorage.setItem(RESULTS, JSON.stringify(all));
    setResults(all);
    setRunning(false);
  };
  return (
    <>
      {kind === 'webgl' ? <GlView /> : <CurrentView />}
      <div className="bar">
        <button type="button" aria-pressed={kind === 'webgl'} onClick={() => go('webgl')}>Ny karta</button>
        <button type="button" aria-pressed={kind === 'current'} onClick={() => go('current')}>Dagens karta</button>
        <button type="button" onClick={run} disabled={running}>{running ? 'Mäter i 10 sekunder …' : 'Mät flytet'}</button>
        <Fps />
      </div>
      {(results.webgl || results.current) && !running && (
        <div className="card result">
          <table>
            <thead>
              <tr><th /><th>Bilder/s</th><th>Långsamma bilder</th><th>Längsta hacket</th></tr>
            </thead>
            <tbody>
              {(['webgl', 'current'] as const).map((k) => {
                const r = results[k];
                return (
                  <tr key={k}>
                    <td>{k === 'webgl' ? 'Ny karta' : 'Dagens karta'}</td>
                    <td>{r ? Math.round(r.fps) : 'ej mätt'}</td>
                    <td>{r ? `${Math.round(r.slow)} ms` : ''}</td>
                    <td>{r ? `${Math.round(r.worst)} ms` : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {kind === 'webgl' && (
        <div className="card help">
          Dra för att flytta, hjulet för att zooma. W A S D eller pilarna flyttar, H går till Sverige och 0 visar hela världen.
          Klicka på en svensk armé och högerklicka på en provins för att marschera dit.
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Page />);
