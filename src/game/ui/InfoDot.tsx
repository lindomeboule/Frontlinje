// A small "i" beside something that may need explaining: a click or tap opens a short note, a second one closes it.
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { INFO, type InfoKey } from './infoTexts';

const WIDTH = 280, EDGE = 8;

export function InfoDot({ about, dark = false }: { about: InfoKey; dark?: boolean }) {
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null), note = useRef<HTMLDivElement>(null), id = useId();
  const { title, text } = INFO[about];

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !note.current?.contains(t)) close();
    };
    // Escape closes the note, and only the note: the panel behind it stays
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      close();
      button.current?.focus();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [at]);

  const toggle = () => {
    if (at) return setAt(null);
    const r = button.current!.getBoundingClientRect(), w = Math.min(WIDTH, window.innerWidth - 2 * EDGE);
    const left = Math.max(EDGE, Math.min(window.innerWidth - w - EDGE, r.left + r.width / 2 - w / 2));
    setAt(r.bottom < window.innerHeight * 0.6 ? { left, top: r.bottom } : { left, bottom: window.innerHeight - r.top });
  };

  return (
    <>
      {/* the dot is small, the place to hit is not */}
      <button ref={button} type="button" onClick={(e) => { e.stopPropagation(); toggle(); }} aria-label={`About ${title.toLowerCase()}`} aria-expanded={at !== null} aria-controls={at ? id : undefined} className="-my-3 inline-flex h-10 w-9 shrink-0 items-center justify-center align-middle focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
        <span aria-hidden className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border font-body text-[13px] font-bold italic leading-none ${dark ? 'border-amber-200/70 text-amber-200' : 'border-ink/50 text-ink/70'} ${at ? (dark ? 'bg-amber-200/25' : 'bg-amber-200') : ''}`}>i</span>
      </button>
      {at && createPortal(
        <div ref={note} id={id} role="note" style={{ ...at, width: Math.min(WIDTH, window.innerWidth - 2 * EDGE) }} className="fixed z-[60] rounded-sm border border-amber-500/70 bg-wood-dark px-3 py-2 font-body text-amber-50 shadow-[0_6px_18px_rgba(0,0,0,0.55)]">
          <div className="sized">
            <div className="font-display text-[15px] font-semibold tracking-wide text-amber-200">{title}</div>
            <p className="copy text-[14px] leading-snug">{text}</p>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
