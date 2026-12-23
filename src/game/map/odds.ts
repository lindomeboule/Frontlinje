// The battle forecast in words, for a march to a province: shown while an army is dragged, when the mouse is over a
// province with an army selected, and before a march is confirmed on a phone.
import { forecast, planMarch, type ArmyView, type Forecast, type MarchRequest, type NationView, type Odds, type ProvinceId } from '../../sim';
import { marchWorld } from './marchWorld';
import { foesOnWay } from './surprise';

export interface OddsLine { odds: Odds; text: string }

const WORDS: Record<Odds, string> = { free: 'No troops in sight', good: 'Good odds', even: 'Even odds', poor: 'Bad odds', unknown: 'Unknown strength' };

export function oddsText(f: Forecast): string {
  return f.lost === undefined || !f.units ? WORDS[f.odds] : `${WORDS[f.odds]} · ${f.odds === 'poor' && f.lost >= f.units ? 'you may lose it all' : `may cost ${f.lost} of ${f.units} units`}`;
}

/** what is known of the battle at the end of a planned march; null when there is none */
export function oddsOf(view: NationView, army: ArmyView, plan: Pick<ArmyView, 'path' | 'routes'>, foes: readonly number[] = []): OddsLine | null {
  const n = plan.path.length;
  if (!n) return null;
  const to = plan.path[n - 1], from = n > 1 ? plan.path[n - 2] : army.at;
  const route = plan.routes?.[n - 1] ?? 'road', edge = view.provinces[from].neighbors.find((e) => e.to === to);
  const paved = view.paved.some(([a, b]) => a === Math.min(from, to) && b === Math.max(from, to));
  const f = forecast(view, army, to, { river: route !== 'sail' && edge?.river === true && !army.bridged, track: route === 'track' && !paved, foes });
  return f && { odds: f.odds, text: oddsText(f) };
}

const known = new WeakMap<NationView, Map<string, OddsLine | null>>();

/** the same for a march that is only thought of; remembered as long as the view is the same, since the mouse asks again and again */
export function marchOdds(view: NationView, army: ArmyView, to: ProvinceId, tracks: boolean): OddsLine | null {
  let seen = known.get(view);
  if (!seen) known.set(view, (seen = new Map()));
  const key = `${army.id}:${to}:${tracks}`;
  let line = seen.get(key);
  if (line === undefined) {
    const req: MarchRequest = { to, ...(tracks ? { tracks: true } : {}) };
    const foes = foesOnWay(view, army, to) ?? [];
    const plan = planMarch(marchWorld(view, army, foes), army, req);
    seen.set(key, (line = typeof plan === 'string' ? null : oddsOf(view, army, plan as Pick<ArmyView, 'path' | 'routes'>, foes)));
  }
  return line;
}
