// Stands between the screen and the game: an order that would start a war without warning waits for a yes, every other goes straight on.
import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { NationView, Order } from '../sim';
import { withSurprise } from './map/surprise';
import { SurpriseDialog, type SurpriseOrder } from './ui/SurpriseDialog';

/** `refused`: what an order that has to wait answers with, as if it had not been taken */
export function useSurprise<T>(view: NationView | null, send: (o: Order) => T, refused: T, onSent: () => void): { order(o: Order): T; dialog: ReactNode } {
  const [ask, setAsk] = useState<SurpriseOrder[]>([]);
  const seen = useRef(view);
  seen.current = view;
  const order = useCallback((o: Order): T => {
    const x = seen.current ? withSurprise(seen.current, o) : o;
    if ((x.type === 'move' || x.type === 'sail') && x.surprise?.length) {
      setAsk((q) => [...q, x as SurpriseOrder]);
      return refused;
    }
    return send(x);
  }, [send, refused]);
  const first = ask[0], foesOf = (o: SurpriseOrder) => [...(o.surprise ?? [])].sort().join();
  /** several armies sent at the same countries are asked about once */
  const same = first ? ask.filter((o) => foesOf(o) === foesOf(first)) : [], rest = ask.filter((o) => !same.includes(o));
  const dialog = first && view && (
    <SurpriseDialog
      view={view}
      order={first}
      onNo={() => setAsk(rest)}
      onYes={() => {
        setAsk(rest);
        for (const o of same) send(o);
        onSent();
      }}
    />
  );
  return { order, dialog };
}
