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

  it('the Caspian is not a sea: Azerbaijan has no sailing, and Georgia does not reach it', () => {
    const az = new Set(ofNation('Azerbaijan'));
    for (const id of az) expect(WORLD.provinces[id].sails).toBeUndefined();
    for (const id of ofNation('Georgia')) for (const q of sails(id)) expect(az.has(q)).toBe(false);
  });

  const byName = (name: string): number => {
    const p = WORLD.provinces.find((m) => m.name === name);
    if (!p) throw new Error(`no province ${name}`);
    return p.id;
  };
  const reaches = (a: number[], b: number[]): boolean => a.some((id) => sails(id).some((q) => b.includes(q)));

  it('Panama: the Pacific coast does not reach the Caribbean coast', () => {
    const pacific = ['South Panama', 'Southwest Panama', 'Inner East Panama', 'Inner Southwest Panama'].map(byName);
    const caribbean = ['Inner Northwest Panama', 'Northeast Panama', 'East Panama'].map(byName);
    expect(reaches(pacific, caribbean)).toBe(false);
    expect(reaches(caribbean, pacific)).toBe(false);
    // and both sides do sail somewhere
    expect(sails(pacific[0]).length).toBeGreaterThan(0);
    expect(sails(caribbean[1]).length).toBeGreaterThan(0);
  });

  it('Suez: the Red Sea does not reach the Mediterranean', () => {
    const red = ['Southeast Egypt', 'East Egypt', 'Northeast Egypt'].map(byName);
    const med = [byName('Northwest Egypt')];
    expect(reaches(red, med)).toBe(false);
    expect(reaches(med, red)).toBe(false);
    expect(sails(med[0]).length).toBeGreaterThan(0);
  });

  it('the Black Sea is open to the Aegean: Ukraine reaches Turkey and Greece', () => {
    expect(reaches(ofNation('Ukraine'), ofNation('Turkey'))).toBe(true);
    expect(reaches(ofNation('Ukraine'), ofNation('Greece'))).toBe(true);
  });
});
