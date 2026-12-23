// Asks the country panel to show one part of itself at once: the list of buildings, the recruits or the secret mission.
import { createContext, useContext, useEffect, type RefObject } from 'react';

export type JumpTo = 'build' | 'recruit' | 'mission';
export interface Jump { to: JumpTo; at: number }

export const JumpContext = createContext<Jump | null>(null);

/** the panel slides in and may be drawn a moment after it was asked for; what is opened later was not asked for */
const FRESH_MS = 1500;
export const isFresh = (jump: Jump | null | undefined): jump is Jump => !!jump && Date.now() - jump.at < FRESH_MS;

/** Scrolls `ref` to the top of the list it lies in when it is asked for. Only that list: never the page behind it. */
export function useJump(ref: RefObject<HTMLElement>, wants: (to: JumpTo) => boolean, before?: (to: JumpTo) => void): void {
  const jump = useContext(JumpContext);
  useEffect(() => {
    if (!isFresh(jump) || !wants(jump.to)) return;
    before?.(jump.to);
    // after the sheet has slid up: until then there may be nothing to scroll
    const t = window.setTimeout(() => {
      let box = ref.current?.parentElement ?? null;
      while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
      if (box && ref.current) box.scrollTop += ref.current.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
    }, 220);
    return () => window.clearTimeout(t);
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps
}
