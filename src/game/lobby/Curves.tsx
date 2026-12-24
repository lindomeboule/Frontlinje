// A finished game drawn day by day: three small line charts with one scale each, a shared reading of the day pointed at, and the numbers as a table.
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { CURVES, type Curve, type CurveKind } from '../../match/history';

/** own country first; checked against the paper for contrast and for colour-blind readers */
export const CURVE_COLOR = ['#b23a2b', '#2a6fa8', '#8a6a00', '#6b4fa0'] as const;
const TITLE: Record<CurveKind, string> = { points: 'Points', provinces: 'Provinces', units: 'Units in the armies' };
const W = 300, H = 150, LEFT = 38, RIGHT = 10, TOP = 10, BOTTOM = 22;

/** clean numbers from 0 to at least `most`: 0, 5, 10 or 0, 200, 400 */
export function ticks(most: number): number[] {
  const raw = Math.max(1, most) / 3, mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!);
  return Array.from({ length: Math.ceil(Math.max(1, most) / step) + 1 }, (_, i) => i * step);
}
const at = (c: Curve, kind: CurveKind, day: number): number | null => c[kind][day - c.from] ?? null;

function LineChart({ curves, kind, names, first, last, day, onDay }: { curves: Curve[]; kind: CurveKind; names: string[]; first: number; last: number; day: number | null; onDay(d: number | null): void }) {
  const scale = ticks(Math.max(...curves.flatMap((c) => c[kind]))), top = scale.at(-1)!;
  const x = (d: number) => (last === first ? LEFT : LEFT + ((d - first) / (last - first)) * (W - LEFT - RIGHT));
  const y = (v: number) => H - BOTTOM - (v / top) * (H - TOP - BOTTOM);
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = (((e.clientX - box.left) / box.width) * W - LEFT) / (W - LEFT - RIGHT);
    onDay(Math.round(first + Math.max(0, Math.min(1, share)) * (last - first)));
  };
  const key = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    onDay(Math.max(first, Math.min(last, (day ?? last) + step)));
  };
  const text = { fontSize: 11, fill: 'rgb(var(--ink))', fillOpacity: 0.75 };
  return (
    <figure className="min-w-0">
      <figcaption className="font-display text-[14px] font-semibold">{TITLE[kind]}</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${TITLE[kind]} by day: ${curves.map((c, i) => `${names[i]} ends at ${c[kind].at(-1)}`).join(', ')}`}
        className="w-full touch-pan-y font-body" onPointerMove={point} onPointerDown={point} onPointerLeave={() => onDay(null)} onKeyDown={key} onBlur={() => onDay(null)}
      >
        {scale.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} stroke="rgb(var(--ink))" strokeOpacity={v === 0 ? 0.45 : 0.14} />
            <text x={LEFT - 6} y={y(v) + 4} textAnchor="end" {...text}>{v.toLocaleString('en-GB')}</text>
          </g>
        ))}
        <text x={x(first)} y={H - 6} {...text}>Day {first}</text>
        {last > first && <text x={x(last)} y={H - 6} textAnchor="end" {...text}>Day {last}</text>}
        {day !== null && <line x1={x(day)} x2={x(day)} y1={TOP} y2={H - BOTTOM} stroke="rgb(var(--ink))" strokeOpacity={0.5} />}
        {/* own country last, on top of the others */}
        {curves.map((c, i) => ({ c, i })).reverse().map(({ c, i }) => {
          const d = day ?? c.from + c[kind].length - 1, v = at(c, kind, d);
          return (
            <g key={c.nation}>
              <polyline points={c[kind].map((n, k) => `${x(c.from + k)},${y(n)}`).join(' ')} fill="none" stroke={CURVE_COLOR[i]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {v !== null && <circle cx={x(d)} cy={y(v)} r={4} fill={CURVE_COLOR[i]} stroke="#f1f6f8" strokeWidth={2} />}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function Curves({ curves, names }: { curves: Curve[]; /** in the same order; the player's own country first */ names: string[] }) {
  const [day, setDay] = useState<number | null>(null);
  if (!curves.length) return <p className="font-body text-[15px] italic text-ink/75">No days were recorded for this game.</p>;
  const first = Math.min(...curves.map((c) => c.from)), last = Math.max(...curves.map((c) => c.from + c.points.length - 1)), shown = day ?? last;
  return (
    <div className="space-y-3">
      <div className="grid gap-4 lg:grid-cols-3">
        {CURVES.map((k) => <LineChart key={k} curves={curves} kind={k} names={names} first={first} last={last} day={day} onDay={setDay} />)}
      </div>
      {/* the legend is also the reading of the day pointed at, or of the last one */}
      <table className="w-full border-collapse font-body text-[15px]" aria-live="polite">
        <thead>
          <tr className="border-b border-ink/25 text-[13px] text-ink/75">
            <th scope="col" className="py-1 text-left font-semibold">Day {shown}</th>
            {CURVES.map((k) => <th key={k} scope="col" className="py-1 text-right font-normal">{k === 'units' ? 'Units' : TITLE[k]}</th>)}
          </tr>
        </thead>
        <tbody>
          {curves.map((c, i) => (
            <tr key={c.nation} className="border-b border-ink/10">
              <th scope="row" className="py-1 text-left font-normal">
                <span className="mr-2 inline-block h-[3px] w-5 rounded-full align-middle" style={{ background: CURVE_COLOR[i] }} aria-hidden />
                {names[i]}{i === 0 && <b> (you)</b>}
              </th>
              {CURVES.map((k) => <td key={k} className="text-right font-semibold">{at(c, k, shown) ?? '–'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <details className="font-body text-[14px]">
        <summary className="min-h-8 cursor-pointer font-semibold">Every day as a table</summary>
        <div className="max-h-72 overflow-auto">
          <table className="w-full border-collapse text-right">
            <thead className="sticky top-0 bg-parchment-light">
              <tr><th scope="col" className="text-left">Day</th>{curves.map((_, i) => CURVES.map((k) => <th key={`${i}${k}`} scope="col" className="px-1 font-normal">{names[i]}, {k}</th>))}</tr>
            </thead>
            <tbody>
              {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((d) => (
                <tr key={d} className="border-t border-ink/10"><th scope="row" className="text-left font-normal">{d}</th>{curves.map((c) => CURVES.map((k) => <td key={`${c.nation}${k}`} className="px-1">{at(c, k, d) ?? '–'}</td>))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
