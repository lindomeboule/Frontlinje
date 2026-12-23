import { RIVER_STEP_PERCENT } from '../../sim/balance';
import type { MarchWorld } from '../../sim/march';
import { trainMayEnter } from '../../sim/relations';
import { sailKm } from '../../sim/sea';
import type { ArmyView, NationView, Province, ProvinceId } from '../../sim';

/** what a march of this army is planned on, as far as the view shows it; `foes`: countries at peace it is to attack */
export function marchWorld(view: NationView, army: ArmyView, foes: readonly number[] = []): MarchWorld {
  const provinces = view.provinces;
  const train = (army.composition?.train ?? 0) > 0;
  const open = (p: ProvinceId) => train ? trainMayEnter(provinces[p], view.me) : provinces[p].owner === view.me || foes.includes(provinces[p].owner) || view.nations[provinces[p].owner]?.relation !== 'peace';
  const edge = (a: ProvinceId, b: ProvinceId) => provinces[a].neighbors.find((e) => e.to === b);
  return {
    provinces: provinces as unknown as Province[],
    open,
    rails: train,
    hasTrack: (a: ProvinceId, b: ProvinceId) => edge(a, b)?.track === true,
    length: (a: ProvinceId, b: ProvinceId, route: string) => {
      if (route === 'sail') return sailKm(provinces[a].center, provinces[b].center) * 1000;
      const e = edge(a, b), m = (e?.km ?? 0) * 1000;
      return e?.river && !army.bridged ? Math.round((m * RIVER_STEP_PERCENT) / 100) : m;
    },
  };
}
