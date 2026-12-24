// Where things lie over the map on a desktop: on the left what is chosen, on the right countries and lists, at the bottom
// one row with the zoom, the map modes and the latest news. The middle is kept free.
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { NationView, Order } from '../../sim';
import type { Sent } from '../map/sent';
import { newsLines, NewsText } from './Inbox';
import { SentLine } from './SentLine';

/** The left column: first steps and proposals on top, the chosen army or armies under them. Never higher than the map. */
export function LeftColumn({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none absolute bottom-32 left-4 top-3 z-20 flex min-[1340px]:bottom-20"><div className="sized flex min-h-0 w-[340px] flex-col gap-2">{children}</div></div>;
}

/** The end of the bottom row: the armies just sent and the way back, else the latest news, which opens into the last ones. */
export function BottomLine({ view, sent, order, onDone }: { view: NationView; sent: readonly Sent[]; order(o: Order): unknown; onDone(): void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  const news = newsLines(view), last = news[0];
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);
  const going = SentLine({ view, sent, order, onDone });
  return (
    <div ref={box} className="absolute bottom-[4.5rem] left-4 z-20 w-[340px] min-[1340px]:bottom-4 min-[1340px]:left-[40rem] min-[1340px]:right-[calc(28rem*var(--ui)+1rem)] min-[1340px]:w-auto min-[1340px]:max-w-[420px]">
      {going ?? (last && (
        <>
          {open && (
            <ol aria-label="Chronicle" className="wood-bar copy absolute inset-x-0 bottom-full mb-1 max-h-72 min-w-[320px] space-y-1.5 overflow-y-auto rounded-sm border border-amber-500/50 px-3 py-2.5 font-body text-[15px] leading-snug text-amber-50 shadow-lg">
              {news.map((l) => <li key={l.key}><NewsText line={l} dated /></li>)}
            </ol>
          )}
          <button type="button" aria-expanded={open} title="The latest news" onClick={() => setOpen((o) => !o)} className="wood-bar flex h-11 w-full items-center gap-2 rounded-sm border border-amber-500/40 px-3 text-left font-body text-[15px] text-amber-50 shadow-lg hover:brightness-110">
            <span className="min-w-0 flex-1 truncate" aria-live="polite">{last.text}</span>
            {open ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronUp className="h-4 w-4 shrink-0" aria-hidden />}
          </button>
        </>
      ))}
    </div>
  );
}
