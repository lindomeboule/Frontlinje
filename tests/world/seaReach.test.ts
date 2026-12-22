import { describe, expect, it } from 'vitest';
import { coastalProvinces } from '../../src/game/map/towns';
import { WORLD } from '../../src/world/world';

const coastal = coastalProvinces(WORLD);
const sails = (id: number): number[] => WORLD.provinces[id].sails ?? [];
const ofNation = (name: string): number[] => {
  const n = WORLD.nations.find((m) => m.name === name);
  if (!n) throw new Error(`no nation ${name}`);
  return n.provinces;
};

describe('sailing reach in the world data', () => {
  it('only coastal provinces sail, and only to coastal provinces', () => {
    let withList = 0;
    for (const p of WORLD.provinces) {
      if (p.sails === undefined) continue;
      expect(coastal.has(p.id)).toBe(true);
      expect(p.sails.length).toBeGreaterThan(0);
      for (const q of p.sails) {
        expect(coastal.has(q)).toBe(true);
        expect(q).not.toBe(p.id);
      }
      withList++;
    }
    expect(withList).toBeGreaterThanOrEqual(0.8 * coastal.size);
  });

  it('sailing reach is symmetric and ascending', () => {
    for (const p of WORLD.provinces) {
      const list = sails(p.id);
      for (let i = 1; i < list.length; i++) expect(list[i]).toBeGreaterThan(list[i - 1]);
      for (const q of list) expect(sails(q)).toContain(p.id);
    }
  });

  it('nothing beyond 1,500 km', () => {
    for (const p of WORLD.provinces) {
      for (const q of sails(p.id)) {
        const c = WORLD.provinces[q].center;
        expect(Math.hypot(c[0] - p.center[0], c[1] - p.center[1])).toBeLessThanOrEqual(1500);
      }
    }
  });

  it('the Baltic is one sea', () => {
    const fin = new Set(ofNation('Finland'));
    expect(ofNation('Sweden').some((id) => sails(id).some((q) => fin.has(q)))).toBe(true);
  });

  it('the Caucasus is land', () => {
    const az = new Set(ofNation('Azerbaijan'));
    const ge = new Set(ofNation('Georgia'));
    expect(ofNation('Azerbaijan').some((id) => sails(id).some((q) => ge.has(q)))).toBe(false);
    expect(ofNation('Georgia').some((id) => sails(id).some((q) => az.has(q)))).toBe(false);
  });
});
