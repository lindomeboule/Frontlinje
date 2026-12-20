import type { Province, ProvinceId } from './types';

/**
 * Shortest route in km. Returns the provinces after `from` up to and including `to`,
 * [] when from === to, null when there is no route. Ties go to the lower province id.
 * With `open`, the route only goes through (and to) provinces it allows; `from` is always allowed.
 */
export function findPath(
  provinces: Province[], from: ProvinceId, to: ProvinceId, open?: (p: ProvinceId) => boolean,
): ProvinceId[] | null {
  if (!provinces[from] || !provinces[to]) return null;
  if (open && from !== to && !open(to)) return null;
  if (from === to) return [];
  const dist = new Array<number>(provinces.length).fill(Infinity);
  const prev = new Array<number>(provinces.length).fill(-1);
  const done = new Array<boolean>(provinces.length).fill(false);
  // binary heap of [distance, province]
  const heap: [number, number][] = [[0, from]];
  const less = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (item: [number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!less(heap[i], heap[parent])) break;
      [heap[i], heap[parent]] = [heap[parent], heap[i]];
      i = parent;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  };
  dist[from] = 0;
  while (heap.length) {
    const [d, id] = pop();
    if (done[id]) continue;
    done[id] = true;
    if (id === to) break;
    for (const e of provinces[id].neighbors) {
      if (open && !open(e.to)) continue;
      const nd = d + e.km;
      if (nd < dist[e.to] || (nd === dist[e.to] && !done[e.to] && id < prev[e.to])) {
        dist[e.to] = nd;
        prev[e.to] = id;
        push([nd, e.to]);
      }
    }
  }
  if (dist[to] === Infinity) return null;
  const path: ProvinceId[] = [];
  for (let at = to; at !== from; at = prev[at]) path.push(at);
  return path.reverse();
}
