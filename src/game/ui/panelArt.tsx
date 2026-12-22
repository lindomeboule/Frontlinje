import { STOCK_KEYS, type Resource, type Stock } from '../../sim';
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
