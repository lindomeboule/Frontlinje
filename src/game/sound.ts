// Two sounds, made here and now without any files: boots and a drum when an army sets out, and distant guns when there is a battle.
import type { GameEvent, NationId } from '../sim';
import { eraNow } from './era';
import { settings } from './settings';

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** the browser lets a page make sound only after a click: by then there has been one */
function begin(): { c: AudioContext; out: GainNode } | null {
  const { volume } = settings();
  if (!volume || typeof AudioContext === 'undefined') return null;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const out = ctx.createGain();
    out.gain.value = (volume / 100) ** 1.6 * 0.9;
    out.connect(ctx.destination);
    return { c: ctx, out };
  } catch {
    return null;
  }
}

/** a burst of noise through a filter: a step, a drum skin, or powder smoke, by its pitch and length */
function burst(c: AudioContext, out: AudioNode, at: number, o: { hz: number; seconds: number; gain: number; q?: number; type?: BiquadFilterType; to?: number }): void {
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = noise;
  f.type = o.type ?? 'lowpass';
  f.frequency.setValueAtTime(o.hz, at);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, at + o.seconds);
  f.Q.value = o.q ?? 0.7;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(o.gain, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + o.seconds);
  src.connect(f).connect(g).connect(out);
  src.start(at, Math.random());
  src.stop(at + o.seconds + 0.05);
}

function thump(c: AudioContext, out: AudioNode, at: number, hz: number, seconds: number, gain: number): void {
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(hz, at);
  o.frequency.exponentialRampToValueAtTime(hz * 0.45, at + seconds);
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + seconds + 0.05);
}

let lastMarch = -Infinity, lastBattle = -Infinity;

/** an army sets out: a short roll on the drum and four steps */
export function playMarch(): void {
  const s = begin();
  if (!s || s.c.currentTime - lastMarch < 0.5) return;
  const { c, out } = s, t = (lastMarch = c.currentTime) + 0.02;
  for (let i = 0; i < 4; i++) burst(c, out, t + i * 0.055, { hz: 1900, type: 'bandpass', q: 0.9, seconds: 0.07, gain: 0.16 + i * 0.05 });
  for (let i = 0; i < 4; i++) {
    const at = t + 0.26 + i * 0.27;
    burst(c, out, at, { hz: 620, seconds: 0.09, gain: 0.42 });
    thump(c, out, at, 95, 0.1, 0.35);
  }
}

/** there is fighting: three guns far off */
export function playBattle(): void {
  const s = begin();
  // a war is not a drum kit: at most one salvo in a while
  if (!s || s.c.currentTime - lastBattle < 6) return;
  const { c, out } = s, t = (lastBattle = c.currentTime) + 0.02;
  if (eraNow() === 'viking') {
    // blades and shields: short, bright strokes and dull knocks
    for (const [after, size] of [[0, 1], [0.23, 0.6], [0.4, 0.8], [0.78, 0.5], [0.96, 0.9]]) {
      burst(c, out, t + after, { hz: 3400 + size * 900, type: 'bandpass', q: 9, seconds: 0.28, gain: 0.5 * size });
      thump(c, out, t + after + 0.05, 150, 0.12, 0.45 * size);
    }
    return;
  }
  for (const [after, size] of [[0, 1], [0.42, 0.65], [0.95, 0.85]]) {
    burst(c, out, t + after, { hz: 900 * size, to: 70, seconds: 1.1, gain: 0.7 * size });
    thump(c, out, t + after, 78, 0.55, 0.75 * size);
  }
}

/** whether something new among these events is a battle of the player's own */
export const battleBegun = (events: readonly GameEvent[], me: NationId, after: number): boolean => events.some((e) => e.type === 'battle' && e.tick > after && e.nations.includes(me));
