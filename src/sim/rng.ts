/** Seeded random numbers. The state lives in the game state so results are reproducible. */
export interface RngState {
  rng: number;
}

/** mulberry32: advances `s.rng` and returns a uint32. */
export function nextU32(s: RngState): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Integer in [min, max], both inclusive. */
export function randInt(s: RngState, min: number, max: number): number {
  return min + (nextU32(s) % (max - min + 1));
}
