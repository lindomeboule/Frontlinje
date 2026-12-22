import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WORLD } from '../../src/world/world';

interface RiverFile {
  source: string;
  rivers: { name: string; scalerank: number; lines: [number, number][][] }[];
}
const file = JSON.parse(readFileSync('data/rivers-50m.json', 'utf8')) as RiverFile;

describe('rivers in the world data', () => {
  it('rivers-50m.json has only major rivers', () => {
    expect(file.rivers.length).toBeGreaterThanOrEqual(100);
    expect(file.rivers.length).toBeLessThanOrEqual(200);
    for (const r of file.rivers) {
      expect(r.name).toBeTruthy();
      expect(r.scalerank).toBeLessThanOrEqual(4);
      expect(r.lines.length).toBeGreaterThanOrEqual(1);
      for (const line of r.lines) {
        expect(line.length).toBeGreaterThanOrEqual(2);
        for (const [lon, lat] of line) {
          expect(lon).toBeGreaterThanOrEqual(-180);
          expect(lon).toBeLessThanOrEqual(180);
          expect(lat).toBeGreaterThanOrEqual(-90);
          expect(lat).toBeLessThanOrEqual(90);
        }
      }
    }
    const names = file.rivers.map((r) => r.name);
    for (const n of ['Danube', 'Volga', 'Nile', 'Mississippi']) expect(names).toContain(n);
  });

  it('the world has river lines', () => {
    const rivers = WORLD.rivers ?? [];
    expect(rivers.length).toBeGreaterThanOrEqual(100);
    for (const line of rivers) {
      expect(line.length).toBeGreaterThanOrEqual(2);
      for (const [x, y] of line) {
        expect(Number.isInteger(x)).toBe(true);
        expect(Number.isInteger(y)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(WORLD.width);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(WORLD.height);
      }
    }
  });

  it('river flags are land-only and symmetric', () => {
    let flagged = 0;
    for (const p of WORLD.provinces) {
      for (const l of p.links) {
        if (!l.river) continue;
        flagged++;
        expect(l.sea).toBeUndefined();
        const back = WORLD.provinces[l.to].links.find((m) => m.to === p.id);
        expect(back?.river).toBe(true);
      }
    }
    expect(flagged).toBeGreaterThan(0);
  });

  it('a fair share of land links cross a river', () => {
    let land = 0;
    let river = 0;
    for (const p of WORLD.provinces) {
      for (const l of p.links) {
        if (l.sea || p.id > l.to) continue;
        land++;
        if (l.river) river++;
      }
    }
    expect(river / land).toBeGreaterThanOrEqual(0.04);
    expect(river / land).toBeLessThanOrEqual(0.25);
  });

  it('the Danube runs between Romania and Bulgaria', () => {
    const nationOf = (name: string) => WORLD.nations.findIndex((n) => n.name === name);
    const ro = nationOf('Romania');
    const bg = nationOf('Bulgaria');
    expect(ro).toBeGreaterThanOrEqual(0);
    expect(bg).toBeGreaterThanOrEqual(0);
    const found = WORLD.provinces.some(
      (p) => p.nation === ro && p.links.some((l) => l.river && WORLD.provinces[l.to].nation === bg),
    );
    expect(found).toBe(true);
  });

  it('geometry is unchanged', () => {
    expect(WORLD.provinces.length).toBe(1400);
    expect(WORLD.nations.length).toBe(175);
    expect(WORLD.provinces[0].center).toEqual([32051, 10779]);
  });

  it('rivers stay small', () => {
    expect(JSON.stringify(WORLD.rivers).length).toBeLessThan(150_000);
  });
});
