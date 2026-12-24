// The keys of the game on a desktop: what each one does, the list of them, and the listener.
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

const KEYS = 'Keyboard shortcuts';
/** the letters that open and close something; W, A, S and D move the map */
export const LETTERS = { c: 'Your country', t: 'To do', h: 'Heroes', p: 'Scoreboard', n: 'Newspaper', l: 'Letters', f: 'Find a country or town' } as const;
export type Letter = keyof typeof LETTERS;
export type KeyActions = Partial<Record<Letter | '1' | '2' | '3' | '4' | '?', () => void>>;

/** what a pressed key stands for; null when it is somebody else's: a shortcut of the browser, or a letter being written */
export function keyOf(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean }, writing: boolean): keyof KeyActions | null {
  if (writing || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
  const k = e.key.toLowerCase();
  return k === '?' || /^[1-4]$/.test(k) || Object.hasOwn(LETTERS, k) ? (k as keyof KeyActions) : null;
}

/** Nothing happens while a dialog lies on top; `on` is false on a phone and outside a game. */
export function useKeys(actions: KeyActions, on: boolean): void {
  const now = useRef(actions);
  now.current = actions;
  useEffect(() => {
    if (!on) return;
    const press = (e: KeyboardEvent) => {
      const t = e.target, writing = t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName));
      const act = now.current[keyOf(e, writing) ?? ('' as '?')];
      if (!act || e.defaultPrevented || document.querySelector('[role=dialog], [role=alertdialog]')) return;
      e.preventDefault(); // the letter is not to land in a field that opens
      act();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [on]);
}

export function KeysDialog({ actions, onClose }: { actions: KeyActions; onClose(): void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== '?') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const rows: [string, string][] = [
    ['Right mouse button', 'Send the chosen army there'],
    ['Shift and drag', 'Choose several armies'],
    ['W A S D or arrows', 'Move the map'],
    ['+ and −', 'Zoom in and out'],
    ...(actions['1'] ? ([['Space', 'Pause and start'], ['1 2 3 4', 'Speed, from slow to fast']] as [string, string][]) : []),
    ...(Object.keys(LETTERS) as Letter[]).filter((l) => actions[l]).map((l): [string, string] => [l.toUpperCase(), LETTERS[l]]),
    ['Esc', 'Close, or let go of what is chosen'],
    ['?', 'This list'],
  ];
  return (
    <div className="pointer-events-auto absolute inset-0 z-[46] flex items-center justify-center bg-black/40 p-3" onClick={onClose}>
      <section role="dialog" aria-label={KEYS} onClick={(e) => e.stopPropagation()} className="wood-frame flex max-h-full w-[min(94vw,440px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="parchment min-h-0 overflow-y-auto rounded-[2px] px-4 pb-4 pt-3 font-body text-ink">
          <header className="mb-1 flex items-center gap-2">
            <h2 className="flex-1 font-display text-[22px] font-bold">{KEYS}</h2>
            <button type="button" autoFocus onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-5 w-5" aria-hidden /></button>
          </header>
          <dl className="divide-y divide-ink/15">
            {rows.map(([k, what]) => (
              <div key={k} className="flex items-baseline gap-3 py-1.5 text-[16px]"><dt className="w-[155px] shrink-0 font-semibold">{k}</dt><dd>{what}</dd></div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
