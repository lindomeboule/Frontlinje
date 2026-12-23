import { regionLabels } from '../../src/game/map/nationLabels';
import { REGIONS } from '../../src/world/regions';
import { layoutOf, MAPS, worldOf } from '../../src/world/scenarios';

test('on every map the regions that lie on it get their names, and only those', () => {
  for (const { id } of MAPS) {
    const l = layoutOf(id), labels = regionLabels(worldOf(id), l.regions, REGIONS.map((r) => r.name));
    expect(labels.map((x) => x.nation).sort((a, b) => a - b), id).toEqual([...new Set(l.regions)].filter((r) => r >= 0).sort((a, b) => a - b));
    expect(labels.every((x) => Number.isFinite(x.x + x.y + x.size))).toBe(true);
  }
});
