// The first minutes: where to press next, for the first of the steps that is not done. A ring on the page or on the map. Pure.
import type { NationView } from '../sim';
import type { Selection } from './input';
import type { Step } from './ui/FirstSteps';

/** a spot on the map to point at */
export interface MapGuide { army?: number; province?: number; /** the town itself is meant, not the army that stands in it: a press on that opens the town */ land?: true; text: string }
/** a button to point at: the first of these that can be seen */
export interface RingGuide { targets: readonly string[]; text: string }
export interface Guide { map?: MapGuide; ring?: RingGuide }

const NOTHING: Guide = {};

export function guideFor(step: Step | null, view: NationView, selection: Selection, phone: boolean): Guide {
  const press = phone ? 'Tap' : 'Click', capital = view.nations[view.me]?.capital;
  const own = selection.province !== null && view.provinces[selection.province]?.owner === view.me;
  const home = capital !== undefined && view.provinces[capital]?.owner === view.me ? { province: capital, land: true as const, text: `${press} your capital` } : undefined;
  switch (step) {
    case 'build':
      // more goods every day, for little: a fortress first would take all the timber
      return own ? { ring: { targets: ['[data-guide=order-works]', '[aria-label^="Build: "]', '[data-guide=tab-build]', '[data-guide=capital]'], text: 'A good first building' } } : home ? { map: home } : NOTHING;
    case 'recruit':
      return own ? { ring: { targets: ['[aria-label^="Recruit: "]', '[data-guide=tab-recruit]', '[data-guide=capital]'], text: 'Recruit' } } : home ? { map: home } : NOTHING;
    case 'march': {
      const free = view.armies.filter((a) => a.owner === view.me && !a.path.length && !a.inBattle);
      const chosen = free.find((a) => a.id === selection.army);
      if (!chosen) {
        const army = free.find((a) => a.at === capital) ?? free[0];
        return army ? { map: { army: army.id, text: `${press} your army` } } : NOTHING;
      }
      const to = view.provinces[chosen.at].neighbors.find((e) => !e.sea && view.provinces[e.to].owner === view.me)?.to;
      return to === undefined ? NOTHING : phone ? { ring: { targets: ['[data-guide=move]'], text: 'Press Move' }, map: { province: to, text: 'Then tap here' } } : { map: { province: to, text: 'Right-click here' } };
    }
    case 'time':
      return { ring: { targets: ['[data-guide=play]'], text: 'Start the time' } };
    case 'mission':
      return { ring: { targets: ['[data-guide=mission]'], text: 'Look here' } };
    default:
      return NOTHING;
  }
}
