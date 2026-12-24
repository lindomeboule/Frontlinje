// The player's own settings for this browser: how rich the map is drawn, how it looks, and how loud it is. Kept in the browser, never sent.
import { useSyncExternalStore } from 'react';

export interface Settings {
  /** light: fewer pixels and a still sea, for an old computer; high: the most pixels and the smoothest sea */
  graphics: 'light' | 'standard' | 'high';
  /** a tone laid over the whole map */
  look: 'classic' | 'parchment' | 'winter' | 'night';
  /** soldiers on the map, or only their badges */
  armies: 'figures' | 'badges';
  /** the names of all towns, or of the capitals only */
  towns: 'all' | 'capitals';
  /** how big the panels are on a desktop */
  text: 'normal' | 'large' | 'largest';
  /** 0–100; 0 is silent */
  volume: number;
}

export const DEFAULTS: Settings = { graphics: 'standard', look: 'classic', armies: 'figures', towns: 'all', text: 'normal', volume: 50 };
export const CHOICES = {
  graphics: ['light', 'standard', 'high'],
  look: ['classic', 'parchment', 'winter', 'night'],
  armies: ['figures', 'badges'],
  towns: ['all', 'capitals'],
  text: ['normal', 'large', 'largest'],
} as const satisfies { [K in Exclude<keyof Settings, 'volume'>]: readonly Settings[K][] };

/** the look as a filter over the drawn map */
export const LOOK_FILTER: Record<Settings['look'], string> = {
  classic: '',
  parchment: 'sepia(0.55) saturate(0.85) brightness(1.03)',
  winter: 'saturate(0.55) brightness(1.1) hue-rotate(8deg)',
  night: 'brightness(0.68) saturate(0.8) contrast(1.08)',
};

const KEY = 'frontlinje.settings';

/** whatever is stored, made into settings: anything unknown is the default */
export function readSettings(text: string | null): Settings {
  let v: Record<string, unknown> = {};
  try {
    const x: unknown = JSON.parse(text ?? 'null');
    if (x && typeof x === 'object') v = x as Record<string, unknown>;
  } catch {
    // the defaults
  }
  const one = <K extends keyof typeof CHOICES>(k: K): Settings[K] => ((CHOICES[k] as readonly unknown[]).includes(v[k]) ? (v[k] as Settings[K]) : DEFAULTS[k]);
  const volume = typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 100 ? Math.round(v.volume) : DEFAULTS.volume;
  return { graphics: one('graphics'), look: one('look'), armies: one('armies'), towns: one('towns'), text: one('text'), volume };
}

const load = (): Settings => {
  try {
    return readSettings(typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY));
  } catch {
    return DEFAULTS;
  }
};
let current = load();
/** the size of the panels is a style on the page (see `.sized`) */
const showText = () => typeof document !== 'undefined' && (document.documentElement.dataset.text = current.text);
showText();
const listeners = new Set<() => void>();

export const settings = (): Settings => current;
export function setSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // they last until the page is closed
  }
  showText();
  for (const l of listeners) l();
}
export const onSettings = (l: () => void): (() => void) => (listeners.add(l), () => listeners.delete(l));
export const useSettings = (): Settings => useSyncExternalStore(onSettings, settings, settings);
