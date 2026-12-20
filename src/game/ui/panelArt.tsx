import type { ReactNode } from 'react';
import { STOCK_KEYS, type Resource, type Stock, type Terrain } from '../../sim';
import { Sprite, type SpriteName } from '../art/sprites';
import { STOCK_NAME } from '../words';

/** A price as goods pictures with amounts; a good the player lacks is drawn in red. */
export function GoodsCost({ cost, lacking = [], size = 16 }: { cost: Partial<Stock>; lacking?: (Resource | 'money')[]; size?: number }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {STOCK_KEYS.filter((k) => cost[k]).map((k) => (
        <span key={k} title={STOCK_NAME[k]} className={`inline-flex items-center gap-0.5 ${lacking.includes(k) ? 'font-semibold text-[#8e2a22]' : ''}`}>
          <Sprite name={k} size={size} />
          {cost[k]}
        </span>
      ))}
    </span>
  );
}

/** a soft band colour per terrain, behind the capital in the province header */
export const TERRAIN_BAND: Record<Terrain, string> = {
  plain: '#d8d3a6',
  forest: '#b8c79b',
  mountain: '#c9c4b6',
  coast: '#b9d0d8',
};
const TERRAIN_DECOR: Record<Terrain, SpriteName | null> = { plain: 'hills', forest: 'forest', mountain: 'mountains', coast: null };

/** The province header: its capital (and the terrain's scenery) on a soft terrain-coloured band. */
export function ProvinceBand({ terrain, capital, hasQuay }: { terrain: Terrain; capital: boolean; hasQuay: boolean }) {
  const decor = TERRAIN_DECOR[terrain];
  return (
    <div className="relative flex h-[72px] items-end justify-center gap-1 overflow-hidden rounded-sm border border-ink/20 px-3" style={{ background: TERRAIN_BAND[terrain] }}>
      {decor && (
        <span className="absolute bottom-0 left-3 opacity-90">
          <Sprite name={decor} size={56} />
        </span>
      )}
      <Sprite name="capital" size={capital ? 72 : 64} />
      {hasQuay && (
        <span className="absolute bottom-0 right-3">
          <Sprite name="quay" size={48} />
        </span>
      )}
    </div>
  );
}

/** a small rounded fact in the header strip */
export function Chip({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span title={title} className="inline-flex items-center gap-1 rounded-full border border-ink/20 bg-parchment-light/70 px-2 py-0.5 font-body text-[14px] text-ink/90">
      {children}
    </span>
  );
}

/** A thin gauge from 0 to 1 for the unit and construction tiles. */
export function Bar({ value, tone = 'ink' }: { value: number; tone?: 'ink' | 'red' }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-ink/15" aria-hidden>
      <span className={`block h-full rounded-full ${tone === 'red' ? 'bg-[#8e2a22]' : 'bg-ink/65'}`} style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </span>
  );
}

/** The four tabs' pictures; the nation's colour is a band behind them. */
export const TAB_SPRITE = { overview: 'capital', economy: 'factory', politics: 'barracks', diplomacy: 'quay' } as const satisfies Record<string, SpriteName>;
