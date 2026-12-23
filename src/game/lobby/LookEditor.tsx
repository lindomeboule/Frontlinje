// A member's own colour and flag, chosen on the account page and carried by the country in every game.
import { useState } from 'react';
import type { Tier } from '../../match/tiers';
import { TIER_GIVES } from '../../match/tiers';
import { saveLook } from '../../net/account';
import { ApiError } from '../../net/api';
import { ARMY_NAME_MAX, COUNTRY_COLORS, COUNTRY_COLOR_NAMES, FLAG_COLORS, FLAG_COLOR_NAMES, FLAG_PATTERNS, FLAG_SIGNS, type FlagDesign, type FlagPattern, type FlagSign, type Look } from '../../sim/looks';
import { OwnFlag } from '../art/flags';
import { ErrorText, primaryButton } from './LobbyParts';
import { Sheet } from './SitePage';
import { SENDING_ERROR } from './text';

const FIRST_FLAG: FlagDesign = { pattern: 'nordic', colors: [6, 9, 0], sign: 'none', signColor: 2 };
const PATTERN_NAME: Record<FlagPattern, string> = { plain: 'Plain', two: 'Two stripes', three: 'Three stripes', columns: 'Three columns', nordic: 'Nordic cross', saltire: 'Diagonal cross', diagonal: 'Diagonal', quarters: 'Quarters', canton: 'Corner', triangle: 'Triangle' };
const SIGN_NAME: Record<FlagSign, string> = { none: 'No sign', star: 'Star', crown: 'Crown', anchor: 'Anchor', tower: 'Tower', tree: 'Tree', mountain: 'Mountain', heart: 'Heart', shield: 'Shield', horseshoe: 'Horseshoe' };
/** how many of the three colours show in each pattern */
const COLORS_USED: Record<FlagPattern, number> = { plain: 1, two: 2, three: 3, columns: 3, nordic: 3, saltire: 2, diagonal: 3, quarters: 2, canton: 3, triangle: 3 };

function Swatches({ label, colors, names, value, onChange }: { label: string; colors: readonly string[]; names: readonly string[]; value: number | undefined; onChange(i: number): void }) {
  return (
    <fieldset>
      <legend className="mb-1 font-display text-[13px] font-semibold text-ink/80">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {colors.map((c, i) => (
          <label key={c} title={names[i]} className={`relative h-10 w-10 cursor-pointer rounded-sm border-2 focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-amber-600 ${i === value ? 'border-ink ring-2 ring-amber-500' : 'border-ink/30'}`} style={{ background: c }}>
            <input type="radio" name={label} className="sr-only" checked={i === value} onChange={() => onChange(i)} aria-label={names[i]} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function Tiles<T extends string>({ label, options, value, flag, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T; flag(v: T): FlagDesign; onChange(v: T): void }) {
  return (
    <fieldset>
      <legend className="mb-1 font-display text-[13px] font-semibold text-ink/80">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, name]) => (
          <label key={v} title={name} className={`relative cursor-pointer rounded-sm border-2 p-0.5 focus-within:outline focus-within:outline-2 focus-within:outline-amber-600 ${v === value ? 'border-ink bg-amber-200/60' : 'border-transparent hover:bg-ink/10'}`}>
            <input type="radio" name={label} className="sr-only" checked={v === value} onChange={() => onChange(v)} aria-label={name} />
            <OwnFlag design={flag(v)} width={54} className="block" />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function LookEditor({ look, tier }: { look: Look; tier: Tier }) {
  const [color, setColor] = useState(look.color);
  const [own, setOwn] = useState(look.flag !== undefined);
  const [flag, setFlag] = useState<FlagDesign>(look.flag ?? FIRST_FLAG);
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const change = (f: Partial<FlagDesign>) => {
    setFlag({ ...flag, ...f });
    setState('idle');
  };
  const save = async () => {
    setState('busy');
    setError(null);
    try {
      await saveLook({ ...(color === undefined ? {} : { color }), ...(own ? { flag } : {}) });
      setState('saved');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : SENDING_ERROR);
      setState('idle');
    }
  };
  if (!TIER_GIVES[tier].looks)
    return (
      <Sheet title="Colour and flag">
        <p className="font-body text-[16px]">With Silver and Gold your country gets a colour and a flag of your own choice in every game, and you can name your armies.</p>
      </Sheet>
    );
  return (
    <Sheet title="Colour and flag">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex h-[92px] w-[150px] items-center justify-center rounded-sm border border-ink/40" style={{ background: color === undefined ? '#d7c39a' : COUNTRY_COLORS[color] }}>
          {own ? <OwnFlag design={flag} width={96} /> : <span className="font-body text-[14px] text-ink/80">The country's flag</span>}
        </span>
        <p className="min-w-[200px] flex-1 font-body text-[15px]">Your country looks like this in all your games. If two players in a game have the same colour, the one who came first has it there. You can also give your armies names of up to {ARMY_NAME_MAX} letters, on the army's card; only you and your allies see them.</p>
      </div>
      <label className="flex min-h-11 items-center gap-2 font-body text-[16px]">
        <input type="checkbox" className="h-5 w-5 accent-amber-600" checked={color !== undefined} onChange={(e) => (setColor(e.target.checked ? 0 : undefined), setState('idle'))} /> A colour of my own
      </label>
      {color !== undefined && <Swatches label="Colour on the map" colors={COUNTRY_COLORS} names={COUNTRY_COLOR_NAMES} value={color} onChange={(i) => (setColor(i), setState('idle'))} />}
      <label className="flex min-h-11 items-center gap-2 font-body text-[16px]">
        <input type="checkbox" className="h-5 w-5 accent-amber-600" checked={own} onChange={(e) => (setOwn(e.target.checked), setState('idle'))} /> A flag of my own
      </label>
      {own && (
        <div className="grid gap-3 md:grid-cols-2">
          <Tiles label="Pattern" options={FLAG_PATTERNS.map((p) => [p, PATTERN_NAME[p]] as const)} value={flag.pattern} flag={(pattern) => ({ ...flag, pattern, sign: 'none' })} onChange={(pattern) => change({ pattern })} />
          <Tiles label="Sign" options={FLAG_SIGNS.map((s) => [s, SIGN_NAME[s]] as const)} value={flag.sign} flag={(sign) => ({ ...flag, sign })} onChange={(sign) => change({ sign })} />
          {[0, 1, 2].slice(0, COLORS_USED[flag.pattern]).map((i) => (
            <Swatches key={i} label={['First colour', 'Second colour', 'Third colour'][i]} colors={FLAG_COLORS} names={FLAG_COLOR_NAMES} value={flag.colors[i]} onChange={(c) => change({ colors: flag.colors.map((old, k) => (k === i ? c : old)) as FlagDesign['colors'] })} />
          ))}
          {flag.sign !== 'none' && <Swatches label="Colour of the sign" colors={FLAG_COLORS} names={FLAG_COLOR_NAMES} value={flag.signColor} onChange={(signColor) => change({ signColor })} />}
        </div>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      <button type="button" disabled={state === 'busy'} onClick={() => void save()} className={primaryButton}>{state === 'saved' ? 'Saved' : 'Save'}</button>
    </Sheet>
  );
}
