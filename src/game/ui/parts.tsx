import type { ReactNode } from 'react';
import { InfoDot } from './InfoDot';
import type { InfoKey } from './infoTexts';

const headingFor = (target: number): string => `Heading for ${target}`;

/** A gauge: a filled bar with an optional marker for where the value is heading. */
export function Meter(props: { label: string; value: number; target?: number; tone: 'good' | 'bad'; hint?: string }) {
  const { label, value, target, tone } = props;
  const fill = tone === 'good' ? 'from-[#55602f] to-[#8c9a52]' : 'from-[#6a1f1b] to-[#a8473a]';
  const trend = target === undefined || target === value ? '' : target > value ? '▲' : '▼';
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between font-body text-[15px]">
        <span className="font-semibold">{label}</span>
        <span>
          <span className="text-lg font-semibold">{value}</span>
          <span className="text-ink/60"> / 100</span>
          {trend && (
            <span className="ml-2 text-[13px] text-ink/70" title={headingFor(target as number)}>
              {trend} towards {target}
            </span>
          )}
        </span>
      </div>
      <div className="relative h-3 overflow-hidden rounded-full border border-ink/40 bg-[#cdb98d] shadow-inner">
        <div className={`h-full bg-gradient-to-r ${fill} transition-[width] duration-500`} style={{ width: `${value}%` }} />
        {[25, 50, 75].map((t) => (
          <span key={t} className="absolute top-0 h-full w-px bg-ink/25" style={{ left: `${t}%` }} />
        ))}
        {target !== undefined && target !== value && (
          <span className="absolute -top-0.5 h-4 w-0.5 bg-ink" style={{ left: `calc(${target}% - 1px)` }} title={headingFor(target as number)} />
        )}
      </div>
      {props.hint && <p className="copy font-body text-[13px] italic text-ink/70">{props.hint}</p>}
    </div>
  );
}

/** A labelled slider with its value and an effect line under it. */
export function Slider(props: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
  onChange(v: number): void;
  effect?: ReactNode;
}) {
  const { id, label, value, min, max, unit = '%' } = props;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between font-body text-[15px]">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <output htmlFor={id} className="text-lg font-semibold">
          {value}
          {unit}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="ledger-range w-full"
      />
      {props.effect && <div className="copy font-body text-[13px] leading-snug text-ink/75">{props.effect}</div>}
    </div>
  );
}

/** A number with a sign and colour: +12 green, −4 red. */
export function Delta({ value, suffix = '' }: { value: number; suffix?: string }) {
  const color = value > 0 ? 'text-[#4b5a22]' : value < 0 ? 'text-[#8a2a22]' : 'text-ink/60';
  return (
    <span className={`font-semibold ${color}`}>
      {value > 0 ? '+' : value < 0 ? '−' : '±'}
      {Math.abs(value).toLocaleString('en-GB')}
      {suffix}
    </span>
  );
}

export function Stat({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-sm border border-ink/15 bg-parchment-light/60 px-3 py-2">
      <span className="text-ink/70">{icon}</span>
      <div className="min-w-0">
        <div className="font-body text-[13px] text-ink/65">{label}</div>
        <div className="font-body text-[17px] font-semibold leading-tight">{children}</div>
      </div>
    </div>
  );
}

export function Section({ title, info, children }: { title: string; info?: InfoKey; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">{title}{info && <InfoDot about={info} />}</h3>
      {children}
    </section>
  );
}
