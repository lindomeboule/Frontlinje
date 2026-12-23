// The words for secret missions and the events of the day, shared by the newspaper and the game's screens.
import { DAY_EVENT_PERCENT } from '../sim/today';
import type { DayEvent, DayEventKind, Mission } from '../sim/types';
import { regionName } from '../world/regions';

const inText = (region: number): string => regionName(region).replace(/^The /, 'the ');

const BUILD_MANY: Record<string, string> = { fortress: 'fortresses', factory: 'factories', barracks: 'barracks', airfield: 'airfields', railway: 'railways' };

/** "Hold all of the Canal" */
export function missionText(m: Mission, provinceName: (id: number) => string): string {
  switch (m.kind) {
    case 'region': return `Hold all of ${inText(m.region)}`;
    case 'capital': return `Take the capital ${provinceName(m.province)}`;
    case 'build': return `Have ${m.count} ${BUILD_MANY[m.building] ?? m.building}`;
    case 'land': return `Hold ${m.count} provinces`;
    case 'army': return `Have ${m.count} units in your armies`;
  }
}

const HAPPENED: Record<DayEventKind, string> = { poorHarvest: 'Poor harvest', richHarvest: 'Rich harvest', oilFind: 'Oil found', strike: 'Strike' };

/** "Poor harvest in Scandinavia" */
export const dayEventTitle = (e: DayEvent): string => `${HAPPENED[e.kind]} in ${inText(e.region)}`;

/** what it does until the next day */
export function dayEventEffect(kind: DayEventKind): string {
  const { goods } = DAY_EVENT_PERCENT[kind];
  switch (kind) {
    case 'poorHarvest': return `The farms there give only ${goods}% today`;
    case 'richHarvest': return `The farms there give ${goods - 100}% more today`;
    case 'oilFind': return 'The oil fields there give twice as much today';
    case 'strike': return 'The provinces there give half the goods and money today';
  }
}
