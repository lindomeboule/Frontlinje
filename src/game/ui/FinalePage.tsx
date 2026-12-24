// The last page of a game: the winner, what everybody was after, and the whole war played back on a small map.
import { eraNow } from '../era';
import { masthead } from './Newspaper';
import { Check, Download, Pause, Play, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { missionText } from '../../match/cards';
import { ownersAt, type Finale } from '../../match/finale';
import { STEPS_PER_DAY, type NationView } from '../../sim';
import { joinNames, theNation } from '../../sim/names';
import { layoutOf, worldOf } from '../../world/scenarios';
import { SEA_COLOR } from '../map/staticLayer';
import { calendarDate } from '../text';

const W = 960, DAY_MS = 260;

export function FinalePage({ view, finale, names, onClose }: { view: NationView; finale: Finale; /** the players' own names, by country */ names?: Map<number, string>; onClose(): void }) {
  const last = Math.max(1, Math.ceil(view.tick / STEPS_PER_DAY));
  const [day, setDay] = useState(last), [playing, setPlaying] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = worldOf(view.map), layout = layoutOf(view.map);
  const start = useMemo(() => world.provinces.map((p) => (layout.owners[p.id] < 0 ? layout.nowhere : layout.owners[p.id])), [world, layout]);
  // only the part of the world the game was played on
  const box = useMemo(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of world.provinces) if (start[p.id] !== layout.nowhere) for (const poly of p.shape) for (const [x, y] of poly[0]) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
    return { x0, y0, k: W / (x1 - x0), h: Math.min(640, Math.round((W * (y1 - y0)) / (x1 - x0))) };
  }, [world, start, layout]);
  const paths = useMemo(() => (typeof Path2D === 'undefined' ? [] : world.provinces.map((p) => {
    const path = new Path2D();
    for (const poly of p.shape) for (const ring of poly) {
      ring.forEach(([x, y], i) => (i ? path.lineTo((x - box.x0) * box.k, (y - box.y0) * box.k) : path.moveTo((x - box.x0) * box.k, (y - box.y0) * box.k)));
      path.closePath();
    }
    return path;
  })), [world, box]);

  useEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!c) return;
    const owners = ownersAt(start, finale.changes, day);
    c.fillStyle = SEA_COLOR;
    c.fillRect(0, 0, W, box.h);
    c.lineWidth = 0.8;
    paths.forEach((path, i) => {
      c.fillStyle = owners[i] === layout.nowhere && layout.nowhere >= 0 ? '#b8ad95' : (view.nations[owners[i]]?.color ?? '#b8ad95');
      c.fill(path, 'evenodd');
      c.strokeStyle = 'rgba(40,28,14,0.45)';
      c.stroke(path);
    });
    c.font = '600 24px "EB Garamond", Georgia, serif';
    c.textBaseline = 'top';
    c.lineWidth = 5;
    c.strokeStyle = 'rgba(255,250,235,0.85)';
    c.fillStyle = '#2a1d12';
    const label = `Frontlinje · ${calendarDate(Math.min(day * STEPS_PER_DAY, view.tick), view.map)}`;
    c.strokeText(label, 14, 12);
    c.fillText(label, 14, 12);
  }, [day, paths, start, finale, view, box, layout]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setDay((d) => Math.min(last, d + 1)), Math.max(60, Math.min(DAY_MS, 20_000 / last)));
    return () => window.clearInterval(timer);
  }, [playing, last]);
  useEffect(() => {
    if (day >= last) setPlaying(false);
  }, [day, last]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), onClose());
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const country = (n: number, capital = false) => (n === view.me ? (capital ? 'You' : 'you') : theNation(view.nations[n]?.name ?? '', capital));
  const winners = [finale.winner, ...finale.allies], iWon = winners.includes(view.me);
  const points = winners.reduce((n, id) => n + (view.scores[id]?.total ?? 0), 0);
  const save = () => canvas.current?.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `frontlinje-day-${day}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  });
  return (
    <div className="pointer-events-auto absolute inset-0 z-[42] flex items-center justify-center bg-black/50 p-2 sm:p-4" onClick={onClose}>
      <article role="dialog" aria-label="The end of the game" onClick={(e) => e.stopPropagation()} className="wood-frame flex max-h-full w-[min(96vw,760px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="paper relative min-h-0 flex-1 overflow-y-auto rounded-[2px] px-4 pb-5 pt-4 font-body text-ink sm:px-7">
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-5 w-5" aria-hidden /></button>
          <p className="px-9 text-center text-[13px] uppercase tracking-[0.12em] text-ink/70 sm:text-[14px] sm:tracking-[0.2em]">{masthead()} · Last edition</p>
          <h1 className="mt-1 text-center font-display text-[28px] font-bold leading-tight sm:text-[36px]">{iWon ? 'Victory!' : 'The war is over'}</h1>
          <p className="text-center text-[17px]">{joinNames(winners.map((n, i) => country(n, i === 0)))} {winners.length > 1 || iWon ? 'win' : 'wins'} with {points} points after {last} days.</p>

          <div className="mt-3 overflow-hidden rounded-sm border border-ink/40"><canvas ref={canvas} width={W} height={box.h} className="block w-full" role="img" aria-label="The land day by day" /></div>
          <div className="mt-2 flex items-center gap-2">
            <button type="button" onClick={() => { if (day >= last) setDay(0); setPlaying((p) => !p); }} aria-label={playing ? 'Pause' : 'Play the war'} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm seal text-amber-50">{playing ? <Pause className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />}</button>
            <input type="range" min={0} max={last} value={day} aria-label="Day" onChange={(e) => { setPlaying(false); setDay(Number(e.target.value)); }} className="ledger-range min-w-0 flex-1" />
            <span className="w-16 shrink-0 text-right text-[15px]">Day {day}</span>
            <button type="button" onClick={save} title="Save the picture" aria-label="Save the picture" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-ink/40 hover:bg-ink/10"><Download className="h-5 w-5" aria-hidden /></button>
          </div>

          <div className="mt-4 gap-6 text-[16px] leading-snug sm:columns-2">
            {finale.missions.length > 0 && (
              <section className="break-inside-avoid pb-3">
                <h2 className="mb-1 border-b-2 border-double border-ink/50 font-display text-[14px] font-bold uppercase tracking-[0.14em]">The secret missions</h2>
                <ul className="space-y-1.5">
                  {finale.missions.map((m) => (
                    <li key={m.nation} className="flex gap-2">
                      {m.done ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-good" aria-label="Done" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-bad" aria-label="Not done" />}
                      <span><b>{m.nation === view.me ? 'You' : (names?.get(m.nation) ?? view.nations[m.nation]?.name)}</b>: {missionText(m.mission, (id) => view.provinces[id]?.name ?? '', eraNow())}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {(finale.fiercest || finale.conqueror) && (
              <section className="break-inside-avoid pb-3">
                <h2 className="mb-1 border-b-2 border-double border-ink/50 font-display text-[14px] font-bold uppercase tracking-[0.14em]">Of the war</h2>
                {finale.conqueror && <p>{country(finale.conqueror.nation, true)} took the most land: {finale.conqueror.provinces} {finale.conqueror.provinces === 1 ? 'province' : 'provinces'} in all.</p>}
                {finale.fiercest && <p className="mt-1">The hardest fighting was at {view.provinces[finale.fiercest.province]?.name}, where {finale.fiercest.armies} {finale.fiercest.armies === 1 ? 'army was' : 'armies were'} destroyed.</p>}
              </section>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}
