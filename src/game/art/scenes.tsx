import type { Building, Resource, Terrain } from '../../sim/types';
import { ART_BUILDING_PATHS } from './buildings';
import { ART_GOODS_PATHS } from './goods';
import { INK, PAPER, PIGMENT, mix, wash, washDark } from './palette';
import { circle, drawShapes, ellipse, type Shape } from './shapes';

const GROUND: Record<Terrain, string> = {
  plain: '#cdd89a',
  forest: '#9fbf84',
  mountain: '#bdb7a2',
  coast: '#e4d6a4',
};

const tree = (x: number, base: number, h: number): Shape[] => [
  { d: `M${x - 1} ${base}V${base - h * 0.3}H${x + 1}V${base}Z`, fill: 'woodDark', w: 0.8 },
  { d: `M${x - h * 0.28} ${base - h * 0.25}L${x} ${base - h}L${x + h * 0.28} ${base - h * 0.25}Z`, fill: 'leafDark', w: 1 },
];
const peak = (x: number, base: number, h: number): Shape[] => [
  { d: `M${x - h * 0.7} ${base}L${x} ${base - h}L${x + h * 0.7} ${base}Z`, fill: 'stone', w: 1.2 },
  { d: `M${x - h * 0.22} ${base - h * 0.69}L${x} ${base - h}L${x + h * 0.22} ${base - h * 0.69}L${x + h * 0.06} ${base - h * 0.62}L${x - h * 0.05} ${base - h * 0.7}Z`, fill: 'paper', w: 0.8 },
  { d: `M${x} ${base - h}L${x + h * 0.15} ${base - h * 0.4}L${x + h * 0.36} ${base}`, line: true, w: 0.6 },
];
const wave = (x: number, y: number, s: number): Shape => ({ d: `M${x} ${y}q${s} ${-s * 0.6} ${2 * s} 0t${2 * s} 0`, line: true, w: 0.9 });

function relief(terrain: Terrain, w: number, horizon: number): Shape[] {
  const out: Shape[] = [];
  const unit = Math.max(8, horizon * 0.62);
  switch (terrain) {
    case 'plain':
      out.push({ d: `M0 ${horizon}Q${w * 0.25} ${horizon - 6} ${w * 0.5} ${horizon}T${w} ${horizon - 2}V${horizon + 4}H0Z`, fill: 'leaf', w: 1 });
      for (let i = 0; i < 5; i++) out.push({ d: `M${w * (0.05 + i * 0.2)} ${horizon + 9}L${w * (0.2 + i * 0.2)} ${horizon + 6}`, line: true, w: 0.7 });
      break;
    case 'forest':
      for (let i = 0; i < 9; i++) out.push(...tree(w * (0.04 + i * 0.115), horizon + 2 + (i % 2) * 5, unit * (0.9 + (i % 3) * 0.2)));
      break;
    case 'mountain':
      for (let i = 0; i < 4; i++) out.push(...peak(w * (0.14 + i * 0.26), horizon + 4, unit * (1.1 + (i % 2) * 0.5)));
      break;
    case 'coast':
      out.push({ d: `M0 ${horizon - 2}H${w}V${horizon + 5}Q${w * 0.5} ${horizon + 9} 0 ${horizon + 4}Z`, fill: 'water', w: 1 });
      for (let i = 0; i < 6; i++) out.push(wave(w * (0.04 + i * 0.16), horizon + 1 + (i % 2) * 2, 3));
      break;
  }
  return out;
}

/** Province landscape strip: terrain, its goods icon and the buildings it has. */
export function TerrainScene({
  terrain,
  good,
  buildings,
  tint,
  width,
  height,
}: {
  terrain: Terrain;
  good: Resource;
  buildings: Building[];
  tint: string;
  width: number;
  height: number;
}) {
  const horizon = height * 0.5;
  const icon = height * 0.6;
  const bsize = height * 0.5;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={`${terrain} province`}>
      <rect width={width} height={height} fill={PIGMENT.sky} />
      <rect y={horizon} width={width} height={height - horizon} fill={GROUND[terrain]} />
      <g>{drawShapes(relief(terrain, width, horizon), { tint })}</g>
      <path d={`M0 ${horizon}H${width}`} stroke={INK} strokeWidth={0.8} strokeOpacity={0.5} fill="none" />
      {buildings.map((b, i) => (
        <g key={b} transform={`translate(${6 + i * (bsize * 0.85)} ${height - bsize - 2}) scale(${bsize / 64})`}>
          {drawShapes(ART_BUILDING_PATHS[b], { tint })}
        </g>
      ))}
      <g transform={`translate(${width - icon - 4} ${height - icon - 2}) scale(${icon / 64})`}>
        {drawShapes(ART_GOODS_PATHS[good], { tint })}
      </g>
    </svg>
  );
}

/* ---------- tab vignettes: designed in a 240×70 box, centred ---------- */

const D = (tint: string) => ({ tint });

function vignette(tab: 'overview' | 'economy' | 'politics' | 'diplomacy'): Shape[] {
  switch (tab) {
    case 'overview': // the capital and its flag
      return [
        { d: 'M40 62H200', line: true, w: 1 },
        { d: 'M70 62V36H110V62Z', fill: 'stone' },
        { d: 'M66 36L90 18L114 36Z', fill: 'tint' },
        { d: 'M118 62V28H140V62Z', fill: 'stone' },
        { d: 'M114 28L129 14L144 28Z', fill: 'tintDark' },
        { d: 'M148 62V40H178V62Z', fill: 'stone' },
        { d: 'M144 40L163 26L182 40Z', fill: 'tint' },
        { d: 'M82 62V48H96V62Z', fill: 'woodDark', w: 1 },
        { d: 'M129 14V2', line: true, w: 1.4 },
        { d: 'M129 2L148 6L129 11Z', fill: 'tint', w: 1.1 },
        { d: 'M122 36H136M153 46H172', line: true, w: 0.8 },
      ];
    case 'economy': // market and warehouse
      return [
        { d: 'M30 62H210', line: true, w: 1 },
        { d: 'M40 62V30H100V62Z', fill: 'wood' },
        { d: 'M36 30L70 12L104 30Z', fill: 'tintDark' },
        { d: 'M56 62V42H84V62Z', fill: 'woodDark', w: 1 },
        { d: 'M120 62V36M184 62V36', line: true, w: 1.4 },
        { d: 'M116 36H188L180 26H124Z', fill: 'tint' },
        { d: 'M132 26V36M144 26V36M156 26V36M168 26V36', line: true, w: 0.8 },
        { d: 'M126 62V52H146V62Z', fill: 'straw' },
        { d: 'M152 62V50H172V62Z', fill: 'wood' },
        { d: 'M176 62V54H190V62Z', fill: 'brick' },
        { d: circle(200, 56, 6), fill: 'gold', w: 1.1 },
      ];
    case 'politics': // council hall
      return [
        { d: 'M30 62H210', line: true, w: 1 },
        { d: 'M60 62V56H180V62Z', fill: 'stone' },
        { d: 'M66 56V30H174V56Z', fill: 'stone' },
        { d: 'M60 30L120 8L180 30Z', fill: 'tint' },
        { d: 'M76 56V32M92 56V32M108 56V32M132 56V32M148 56V32M164 56V32', line: true, w: 3.4 },
        { d: 'M112 56V40H128V56Z', fill: 'woodDark', w: 1 },
        { d: circle(120, 20, 4), fill: 'paper', w: 1 },
        { d: 'M120 8V0', line: true, w: 1.3 },
        { d: 'M120 0L132 3L120 6Z', fill: 'tintDark', w: 1 },
      ];
    case 'diplomacy': // desk with sealed letters
      return [
        { d: 'M26 62H214', line: true, w: 1 },
        { d: 'M30 36H210V44H30Z', fill: 'woodDark' },
        { d: 'M42 44V62M198 44V62', line: true, w: 3 },
        { d: 'M60 36L72 22L116 22L128 36Z', fill: 'paper' },
        { d: 'M60 36L94 30L128 36', line: true, w: 1 },
        { d: circle(94, 32, 3.4), fill: 'brick', w: 1 },
        { d: 'M140 36L150 26L184 26L192 36Z', fill: 'paper' },
        { d: circle(166, 31, 3), fill: 'tintDark', w: 1 },
        { d: 'M196 36L206 8', line: true, w: 1.2 },
        { d: 'M206 8Q214 14 200 22Z', fill: 'paper', w: 1 },
        { d: ellipse(34, 33, 5, 3), fill: 'metalDark', w: 1 },
      ];
  }
}

export function TabVignette({
  tab,
  tint,
  width,
  height,
}: {
  tab: 'overview' | 'economy' | 'politics' | 'diplomacy';
  tint: string;
  width: number;
  height: number;
}) {
  const s = height / 70;
  const dx = (width - 240 * s) / 2;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={tab}>
      <rect width={width} height={height} fill={mix(wash(tint), PAPER, 0.55)} />
      <rect y={height * 0.88} width={width} height={height * 0.12} fill={washDark(tint)} fillOpacity={0.18} />
      <g transform={`translate(${dx} 0) scale(${s})`}>{drawShapes(vignette(tab), D(tint))}</g>
    </svg>
  );
}

/* ---------- newspaper engravings: ink only, hatched; designed in 160×96 ---------- */

const hatch = (x: number, y: number, w: number, h: number, step: number): Shape => {
  let d = '';
  for (let i = 0; i <= (w + h) / step; i++) {
    const o = i * step;
    d += `M${x + Math.min(o, w)} ${y + Math.max(0, o - w)}L${x + Math.max(0, o - h)} ${y + Math.min(o, h)}`;
  }
  return { d, line: true, w: 0.5 };
};

function engraving(kind: 'battle' | 'treaty' | 'conquest' | 'war'): Shape[] {
  switch (kind) {
    case 'battle': // crossed sabres over a field
      return [
        { d: 'M6 74H154', line: true, w: 1 },
        hatch(6, 76, 148, 16, 4),
        { d: 'M44 20L116 76M116 20L44 76', line: true, w: 3 },
        { d: 'M40 17L48 23M120 17L112 23', line: true, w: 4 },
        { d: 'M54 66L48 76M106 66L112 76', line: true, w: 4 },
        { d: circle(80, 48, 7), fill: 'paper', w: 1.4 },
        { d: 'M30 74V50M130 74V50', line: true, w: 1.4 },
        { d: 'M30 50L44 54L30 58Z', fill: 'ink', w: 1 },
        { d: 'M130 50L116 54L130 58Z', fill: 'ink', w: 1 },
      ];
    case 'treaty': // scroll, seal, quill
      return [
        { d: 'M28 20H132V70H28Z', fill: 'paper', w: 1.6 },
        { d: 'M22 16Q22 24 30 24H28V16Z', fill: 'paper', w: 1.2 },
        { d: 'M138 76Q138 68 130 68H132V76Z', fill: 'paper', w: 1.2 },
        { d: 'M40 32H116M40 40H116M40 48H96', line: true, w: 1 },
        { d: circle(112, 58, 8), fill: 'brick', w: 1.4 },
        { d: 'M108 58H116M112 54V62', line: true, w: 1 },
        { d: 'M124 12L84 52', line: true, w: 1.6 },
        { d: 'M124 12Q138 8 128 24Q120 22 124 12Z', fill: 'paper', w: 1.1 },
        hatch(28, 70, 104, 6, 3),
      ];
    case 'conquest': // flag on a hill
      return [
        { d: 'M6 80Q50 40 80 56T154 70V90H6Z', fill: 'paper', w: 1.5 },
        hatch(6, 66, 148, 24, 4),
        { d: 'M92 58V12', line: true, w: 2 },
        { d: 'M92 12Q108 8 120 16T140 14V36Q128 38 116 32T92 36Z', fill: 'ink', w: 1.2 },
        { d: circle(92, 11, 2.2), fill: 'paper', w: 1 },
        { d: 'M40 60l6-8M56 54l6-8', line: true, w: 1.2 },
      ];
    case 'war': // a field gun
      return [
        { d: 'M8 78H152', line: true, w: 1 },
        hatch(8, 80, 144, 12, 4),
        { d: circle(64, 62, 16), fill: 'paper', w: 2 },
        { d: circle(64, 62, 3), fill: 'ink', w: 1 },
        { d: 'M64 46V78M48 62H80M52 50L76 74M76 50L52 74', line: true, w: 0.8 },
        { d: 'M64 50L128 30L132 40L68 60Z', fill: 'ink', w: 1.4 },
        { d: 'M20 78L62 62', line: true, w: 3 },
        { d: 'M138 24Q148 16 144 8Q152 14 150 22Q158 18 156 28Q146 30 138 24Z', fill: 'paper', w: 1 },
      ];
  }
}

export function PaperEngraving({ kind, width }: { kind: 'battle' | 'treaty' | 'conquest' | 'war'; width: number }) {
  const height = Math.round(width * 0.6);
  return (
    <svg viewBox="0 0 160 96" width={width} height={height} role="img" aria-label={kind}>
      <rect width={160} height={96} fill={PAPER} />
      <rect x={1} y={1} width={158} height={94} fill="none" stroke={INK} strokeWidth={1.2} />
      <g>{drawShapes(engraving(kind), { tint: INK })}</g>
    </svg>
  );
}
