// Tracks: a slower, quieter way between two provinces beside the main road. They are part of the map
// (world data, or the generated map's own stream), so they are the same in every match on the same map.
import type { GameState, ProvinceId } from './types';

/** which way an army goes between two provinces: a road, a track beside it, or by sea (ships only; there is no edge) */
export type Route = 'road' | 'track' | 'sail';
/** the look of a track, from the ground it crosses */
export type TrackKind = 'forest' | 'mountain';

/** true when the link a→b exists and carries a track */
export function hasTrack(state: GameState, a: ProvinceId, b: ProvinceId): boolean {
  const from = state.provinces[a];
  if (!from) return false;
  for (const e of from.neighbors) if (e.to === b) return e.track === true;
  return false;
}

/** 'mountain' if either end is mountain, else 'forest'; null when there is no track between them */
export function trackKind(state: GameState, a: ProvinceId, b: ProvinceId): TrackKind | null {
  if (!hasTrack(state, a, b)) return null;
  return state.provinces[a].terrain === 'mountain' || state.provinces[b].terrain === 'mountain' ? 'mountain' : 'forest';
}

/** true when the track between a and b has been paved into a road (either order) */
export function isPaved(paved: readonly (readonly [number, number])[] | undefined, a: ProvinceId, b: ProvinceId): boolean {
  if (!paved) return false;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return paved.some((p) => p[0] === lo && p[1] === hi);
}
