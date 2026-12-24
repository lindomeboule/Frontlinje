// The words for secret missions and the events of the day, shared by the newspaper and the game's screens.
import { DAY_EVENT_PERCENT } from '../sim/today';
import type { DayEvent, DayEventKind, Mission } from '../sim/types';
import { regionName } from '../world/regions';
import type { Era } from '../world/eras';

const inText = (region: number): string => regionName(region).replace(/^The /, 'the ');

const BUILD_MANY: Record<string, string> = { fortress: 'fortresses', factory: 'factories', barracks: 'barracks', airfield: 'airfields', railway: 'railways' };

const VIKING_MANY: Record<string, string> = { fortress: 'ring forts', factory: 'smithies', barracks: 'longhouses', railway: 'stables' };

/** "Hold all of the Canal" */
export function missionText(m: Mission, provinceName: (id: number) => string, era: Era = 'modern'): string {
  switch (m.kind) {
    case 'region': return `Hold all of ${inText(m.region)}`;
    case 'capital': return `Take the capital ${provinceName(m.province)}`;
    case 'build': return `Have ${m.count} ${(era === 'viking' ? VIKING_MANY : BUILD_MANY)[m.building] ?? m.building}`;
    case 'land': return `Hold ${m.count} provinces`;
    case 'army': return `Have ${m.count} units in your armies`;
  }
}

const HAPPENED: Record<DayEventKind, string> = { poorHarvest: 'Poor harvest', richHarvest: 'Rich harvest', oilFind: 'Oil found', strike: 'Strike' };

/** "Poor harvest in Scandinavia" */
export const dayEventTitle = (e: DayEvent, era: Era = 'modern'): string => `${era === 'viking' && e.kind === 'oilFind' ? 'Good hunting' : era === 'viking' && e.kind === 'strike' ? 'Feud' : HAPPENED[e.kind]} in ${inText(e.region)}`;

/** what it does until the next day */
export function dayEventEffect(kind: DayEventKind, era: Era = 'modern'): string {
  const { goods } = DAY_EVENT_PERCENT[kind];
  switch (kind) {
    case 'poorHarvest': return `The farms there give only ${goods}% today`;
    case 'richHarvest': return `The farms there give ${goods - 100}% more today`;
    case 'oilFind': return era === 'viking' ? 'The trappers there bring in twice as many furs today' : 'The oil fields there give twice as much today';
    case 'strike': return 'The provinces there give half the goods and money today';
  }
}
