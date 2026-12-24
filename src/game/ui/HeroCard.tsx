// A hero's own card: the picture, the whole name, the one thing the hero is good at, and the story behind it.
import { X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { HeroId } from '../../sim';
import { heroSprite, Sprite } from '../art/sprites';
import { HERO_STORY } from '../heroStories';
import { HERO_BONUS, HERO_NAME } from '../words';

export function HeroCard({ hero, onClose }: { hero: HeroId; onClose(): void }) {
  const { name, from, story } = HERO_STORY[hero];
  useEffect(() => {
    // Escape closes the card, and nothing behind it
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  return (
    <div className="pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label={name} onClick={(e) => e.stopPropagation()} className="wood-frame flex max-h-full w-[min(92vw,400px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="paper min-h-0 flex-1 overflow-y-auto rounded-[2px] p-4 font-body text-ink">
          <div className="flex items-start gap-3">
            <span className="flex h-24 w-24 shrink-0 items-end justify-center overflow-hidden rounded-md border border-brass/60 bg-ink/10"><Sprite name={heroSprite(hero)} size={92} /></span>
            <div className="min-w-0 flex-1 pt-1">
              <h2 className="font-display text-[19px] font-bold leading-tight">{name}</h2>
              <p className="mt-1 text-[15px] italic leading-snug text-ink/75">{from}</p>
            </div>
            <button type="button" autoFocus onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-5 w-5" aria-hidden /></button>
          </div>
          <p className="copy mt-3 text-[16px] leading-snug">{story}</p>
          <p className="mt-3 rounded-sm bg-good/15 px-3 py-2 text-[15px] font-semibold">{HERO_BONUS[hero]}</p>
        </div>
      </section>
    </div>
  );
}

/** A picture, or a picture and a name, that opens the hero's card. */
export function OpensHero({ hero, className = '', children }: { hero: HeroId; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={`Who is ${HERO_NAME[hero]}?`} title={`Who is ${HERO_NAME[hero]}?`} onClick={(e) => { e.stopPropagation(); setOpen(true); }} className={`shrink-0 rounded-md text-left ${className}`}>{children}</button>
      {open && createPortal(<HeroCard hero={hero} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
