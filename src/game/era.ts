// The time that is on the screen. The rules do not know it from this: they go by the map of the game (see world/eras.ts). The game sets
// it before it draws anything, and the lists of names and pictures answer by it.
import type { Era } from '../world/eras';

let now: Era = 'modern';
export const setEra = (era: Era): void => void (now = era);
export const eraNow = (): Era => now;

/** A list of words that has some others in another era: those left out are the same. */
export function inEra<T extends object>(usual: T, other: Partial<Record<Era, Partial<T>>>): T {
  return new Proxy(usual, { get: (t, key) => (other[now] as T | undefined)?.[key as keyof T] ?? t[key as keyof T] });
}
