// The sounds of the game: heard when an own army has been sent off, and when a battle of the player's own begins.
import { useCallback, useEffect, useRef } from 'react';
import type { NationView, Order } from '../sim';
import { battleBegun, playBattle, playMarch } from './sound';

/** the way orders go, with the sound of boots after those that send an army off */
export function useSounds<T extends boolean | Promise<boolean>>(view: NationView | null, send: (o: Order) => T): (o: Order) => T {
  const heard = useRef<{ map: string; tick: number } | null>(null);
  useEffect(() => {
    if (!view) return;
    const map = `${view.map ?? ''}/${view.me}`, last = heard.current;
    heard.current = { map, tick: view.tick };
    // the first look at a game is no news, nor is a game that has jumped ahead while the player was away
    if (!last || last.map !== map || view.tick < last.tick || view.tick - last.tick > 72) return;
    if (battleBegun(view.events, view.me, last.tick - 1) && !document.hidden) playBattle();
  }, [view]);
  return useCallback((o: Order): T => {
    const sent = send(o);
    if (o.type === 'move' || o.type === 'sail') void Promise.resolve(sent).then((ok) => ok && playMarch());
    return sent;
  }, [send]);
}
