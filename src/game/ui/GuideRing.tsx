// The ring that shows a new player where to press: round a button of the page (GuideRing) or a spot on the map (MapPointer).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MapGuide, RingGuide } from '../guide';

const LABEL = 'whitespace-nowrap rounded-sm border border-amber-300 bg-wood-dark px-2 py-0.5 font-body text-[15px] font-semibold text-amber-100 shadow-lg';
const LOOK_MS = 200;

/** Where a target is, when it can be seen and pressed. One that is there but scrolled out of sight is drawn in, once: whoever scrolls on is left in peace. */
function find(targets: readonly string[], drawn: Set<string>): DOMRect | null {
  if (document.querySelector('[aria-modal=true], [role=alertdialog]')) return null;
  for (const t of targets) {
    const there = [...document.querySelectorAll(t)].filter((e) => e.getClientRects().length > 0 && !e.closest('[aria-hidden=true]'));
    for (const el of there) {
      const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && el.contains(top)) return r;
    }
    if (there.length && !drawn.has(t)) {
      drawn.add(t);
      void there[0].scrollIntoView({ block: 'center' });
      return null; // looked for again in a moment
    }
  }
  return null;
}

export function GuideRing({ ring }: { ring: RingGuide }) {
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null), key = ring.targets.join();
  useEffect(() => {
    const drawn = new Set<string>();
    const look = () => {
      const r = find(key.split(','), drawn);
      setAt((o) => (!r ? null : o && o.x === r.left && o.y === r.top && o.w === r.width && o.h === r.height ? o : { x: r.left, y: r.top, w: r.width, h: r.height }));
    };
    look();
    const t = window.setInterval(look, LOOK_MS);
    return () => window.clearInterval(t);
  }, [key]);
  if (!at) return null;
  // the words stay on the screen: about 7.5 px a letter
  const half = ring.text.length * 3.8 + 14, under = at.y < 70, middle = Math.max(half, Math.min(window.innerWidth - half, at.x + at.w / 2));
  return createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[55]">
      <span className="guide-ring absolute rounded-md" style={{ left: at.x - 4, top: at.y - 4, width: at.w + 8, height: at.h + 8 }} />
      <span className={`absolute -translate-x-1/2 ${LABEL}`} style={under ? { left: middle, top: at.y + at.h + 12 } : { left: middle, bottom: window.innerHeight - at.y + 12 }}>{ring.text}</span>
    </div>,
    document.body,
  );
}

/** `place`: where it is now, px of the map; asked on every frame, since the map moves under it */
export function MapPointer({ guide, place }: { guide: MapGuide; place(): readonly [number, number] | null }) {
  const box = useRef<HTMLDivElement>(null), now = useRef(place);
  now.current = place;
  useEffect(() => {
    let raf = 0;
    const move = () => {
      const p = now.current(), el = box.current;
      if (el) {
        el.style.visibility = p ? 'visible' : 'hidden';
        if (p) el.style.transform = `translate(${p[0]}px, ${p[1]}px)`;
      }
      raf = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={box} role="note" className="pointer-events-none absolute left-0 top-0 z-10" style={{ visibility: 'hidden' }}>
      <span aria-hidden className="guide-ring absolute -left-7 -top-7 h-14 w-14 rounded-full" />
      <span className={`absolute left-0 top-[46px] -translate-x-1/2 ${LABEL}`}>{guide.text}</span>
    </div>
  );
}
