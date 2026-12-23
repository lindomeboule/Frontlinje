// Stands between the screen and the game: an order that would start a war without warning waits for a yes, every other goes straight on.
import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { NationView, Order } from '../sim';
import { withSurprise } from './map/surprise';
import { SurpriseDialog, type SurpriseOrder } from './ui/SurpriseDialog';

/** `refused`: what an order that has to wait answers with, as if it had not been taken */
export function useSurprise<T>(view: NationView | null, send: (o: Order) => T, refused: T, onSent: () => void): { order(o: Order): T; dialog: ReactNode } {
  const [ask, setAsk] = useState<SurpriseOrder | null>(null);
  const seen = useRef(view);
  seen.current = view;
  const order = useCallback((o: Order): T => {
    const x = seen.current ? withSurprise(seen.current, o) : o;
    if ((x.type === 'move' || x.type === 'sail') && x.surprise?.length) {
      setAsk(x);
      return refused;
    }
    return send(x);
  }, [send, refused]);
  const dialog = ask && view && (
    <SurpriseDialog
      view={view}
      order={ask}
      onNo={() => setAsk(null)}
      onYes={() => {
        setAsk(null);
        send(ask);
        onSent();
      }}
    />
  );
  return { order, dialog };
}
