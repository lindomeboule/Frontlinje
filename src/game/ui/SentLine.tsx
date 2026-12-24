// The line about armies just sent on a march, with a way to call them back.
import { useEffect, useState } from 'react';
import type { NationView, Order } from '../../sim';
import { sentBy, sentText, type Sent } from '../map/sent';

/** how long it stays, in ms */
export const SENT_MS = 7000;

/** `note`: remembers marches as they are ordered, from the view before they are */
export function useSent(view: NationView | null): { sent: Sent[]; note(...orders: Order[]): void; clear(): void } {
  const [sent, setSent] = useState<Sent[]>([]);
  useEffect(() => {
    if (!sent.length) return;
    const t = window.setTimeout(() => setSent([]), SENT_MS);
    return () => window.clearTimeout(t);
  }, [sent]);
  return {
    sent,
    note: (...orders) => setSent(view ? orders.map((o) => sentBy(view, o)).filter((s): s is Sent => s !== null) : []),
    clear: () => setSent([]),
  };
}

export function SentLine({ view, sent, order, onDone }: { view: NationView; sent: readonly Sent[]; order(o: Order): unknown; onDone(): void }) {
  const text = sentText(view, sent), back = sent.flatMap((s) => (s.undo ? [s.undo] : []));
  if (!text) return null;
  return (
    <div role="status" className="wood-bar pointer-events-auto flex h-11 items-center gap-3 rounded-sm border border-amber-500/60 pl-4 pr-1 font-body text-[16px] text-amber-50 shadow-lg">
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {back.length > 0 && <button type="button" onClick={() => { back.forEach(order); onDone(); }} className="h-9 rounded-sm border border-amber-500/60 px-4 font-semibold text-amber-200 hover:bg-white/10">Undo</button>}
    </div>
  );
}
