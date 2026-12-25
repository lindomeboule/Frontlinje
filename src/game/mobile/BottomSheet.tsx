import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { peekFor, releaseVelocity, sheetHeights, snapSheet, type DragSample, type SheetStop } from './sheet';
import { SHEET } from './text';

export interface BottomSheetProps {
  stop: SheetStop;
  onStop(s: SheetStop): void;
  title: string;
  children: ReactNode;
  /** px between the bottom of the screen and the sheet, so the tab bar stays uncovered */
  bottomOffset: number;
  /** px used by the top bar; the full sheet stops below it */
  topOffset?: number;
  /** px the content needs at peek; a short peek is raised to it (see peekFor) */
  minPeek?: number;
  /** px at peek whatever the usual peek is, for content of one line */
  exactPeek?: number;
  /** what is in it: when it changes, the reading starts from the top */
  content?: string;
  /** something to read lies in it: the light ground */
  reading?: boolean;
  /** a small picture before the title, and a line under it */
  icon?: ReactNode;
  sub?: string;
  /** above peek it is no higher than what is in it needs */
  fit?: boolean;
  /** its height, each time it settles on another */
  onHeight?(px: number): void;
  /** a button shown in the handle row, so it stays in view at every height */
  action?: ReactNode;
}

/** the handle row, the frame and the room under the content */
const AROUND_PX = 44 + 8 + 12 + 2, FIT_LEAST_PX = 120;

interface Drag { pointerId: number; startY: number; startH: number; samples: DragSample[] }

/** A card that slides up from the tab bar: drag the handle to resize, flick to move one stop. */
export function BottomSheet({ stop, onStop, title, children, bottomOffset, topOffset = 0, minPeek, exactPeek, content, reading, icon, sub, action, fit, onHeight }: BottomSheetProps) {
  const inner = useRef<HTMLDivElement>(null), [need, setNeed] = useState<number | null>(null);
  useEffect(() => {
    const el = inner.current;
    if (!fit || stop === 'closed' || !el) return setNeed(null);
    const read = () => setNeed(Math.ceil(el.offsetHeight) + AROUND_PX);
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, [fit, stop, content]);
  const [viewportH, setViewportH] = useState(() => window.innerHeight);
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    const onResize = () => setViewportH(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (stop === 'closed') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // a modal dialog above the sheet (the home-screen guide) takes its own Escape, wherever focus is
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      onStop('closed');
    };
    // capture phase: runs before App's own window listener, so one Escape closes only the sheet
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [stop, onStop]);

  const base = sheetHeights(viewportH, topOffset, bottomOffset);
  const heights = { ...base, peek: exactPeek ?? peekFor(base, minPeek) };
  const set = stop === 'full' ? heights.full : stop === 'half' ? Math.max(heights.peek, heights.half ?? heights.full) : heights.peek;
  const settled = stop === 'closed' ? 0 : stop !== 'peek' && need !== null ? Math.min(set, Math.max(FIT_LEAST_PX, need)) : set;
  useEffect(() => onHeight?.(settled), [settled, onHeight]);
  if (stop === 'closed') return null;
  const height = dragH ?? settled;

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { pointerId: e.pointerId, startY: e.clientY, startH: height, samples: [{ y: e.clientY, t: e.timeStamp }] };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    d.samples.push({ y: e.clientY, t: e.timeStamp });
    if (d.samples.length > 40) d.samples.shift();
    setDragH(Math.max(0, Math.min(heights.full, d.startH + d.startY - e.clientY)));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    const h = Math.max(0, Math.min(heights.full, d.startH + d.startY - e.clientY));
    const v = releaseVelocity(d.samples, e.timeStamp);
    setDragH(null);
    onStop(snapSheet(h, v, heights));
  };
  const cancel = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current && e.pointerId !== drag.current.pointerId) return;
    drag.current = null; setDragH(null); };

  return (
    <div
      role="dialog"
      aria-label={title}
      className="wood-frame fixed overflow-hidden inset-x-0 z-30 flex flex-col rounded-t-md border border-b-0 border-amber-500/50 p-1.5 pb-0 shadow-[0_-8px_30px_rgba(0,0,0,0.55)]"
      style={{ bottom: bottomOffset, left: 'env(safe-area-inset-left)', right: 'env(safe-area-inset-right)', height, transition: dragH === null ? 'height 160ms ease-out' : 'none' }}
    >
      <div className={`${reading ? 'paper' : 'parchment'} flex min-h-0 flex-1 flex-col rounded-t-[3px] border border-b-0 border-amber-600/40 text-ink`}>
        <div className="flex shrink-0 items-center">
          <div
            data-testid="sheet-handle"
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
            className="flex h-11 min-w-0 flex-1 cursor-grab items-center gap-2 px-2.5 touch-none select-none"
          >
            <span aria-hidden className="h-1.5 w-6 shrink-0 rounded-full bg-ink/40" />
            {icon}
            <span className="min-w-0 leading-tight">
              <span className={`font-display text-[17px] leading-tight ${sub ? 'line-clamp-1' : 'line-clamp-2'}`}>{title}</span>
              {sub && <span className="block truncate font-body text-[14px] italic leading-tight text-ink/75">{sub}</span>}
            </span>
          </div>
          {action}
          {exactPeek === undefined && !action && (
            <button type="button" onClick={() => onStop(stop === 'full' ? (heights.half ? 'half' : 'peek') : 'full')} aria-label={stop === 'full' ? SHEET.smaller : SHEET.larger} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-parchment-light/60">
              {stop === 'full' ? <ChevronDown size={20} aria-hidden /> : <ChevronUp size={20} aria-hidden />}
            </button>
          )}
          <button
            type="button" onClick={() => onStop('closed')} aria-label={SHEET.close}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-parchment-light/60"
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        <div key={content} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 font-body text-[15px] sheet-body"><div ref={inner} className={fit ? 'flow-root' : 'contents'}>{children}</div></div>
      </div>
    </div>
  );
}
