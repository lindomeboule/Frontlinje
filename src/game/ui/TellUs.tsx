// "Tell us": a player writes to whoever makes the game, from wherever it is. The host stands once, beside the whole page.
import { MessageCircle, Send, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../net/api';
import { sendFeedback } from '../../net/feedback';
import { FEEDBACK_KINDS, FEEDBACK_MAX, KIND_NAME, type FeedbackKind } from '../../match/feedback';
import { SOMETHING_WRONG } from '../screenText';

export const TELL_US = 'Tell us';
let place = '';
let show: ((on: boolean) => void) | null = null;

/** The page and what is open on it, in the words the player sees. Only the path of the address: a key stands after "#". */
export function placeNow(): string {
  const open = [...document.querySelectorAll('aside, [role=dialog], [role=tab][aria-selected=true]')].filter((e) => e.getClientRects().length > 0 && !e.closest('[aria-hidden=true]')).map((e) => e.getAttribute('aria-label') || (e.getAttribute('role') === 'tab' ? (e.textContent ?? '') : '')).filter(Boolean);
  const date = document.querySelector('[data-date]')?.textContent ?? '';
  return [window.location.pathname, date, ...new Set(open)].filter(Boolean).join(' · ');
}

/** where the player is, is noted before the box covers it */
export function openTellUs(): void {
  place = placeNow();
  show?.(true);
}

// what was begun is still there when the box is opened again
let draft: { kind: FeedbackKind; text: string } = { kind: 'wrong', text: '' };

function TellUsBox({ onClose }: { onClose(): void }) {
  const [kind, setKind] = useState(draft.kind), [text, setText] = useState(draft.text);
  const [state, setState] = useState<'writing' | 'sending' | 'sent'>('writing'), [error, setError] = useState<string | null>(null);
  draft = { kind, text };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (state !== 'writing' || !text.trim()) return;
    setState('sending');
    setError(null);
    try {
      await sendFeedback({ kind, text, place, screen: `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio || 1}` });
      setText('');
      setState('sent');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : SOMETHING_WRONG);
      setState('writing');
    }
  };
  return (
    // on a phone it stands at the top, clear of the keyboard
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/50 p-3 pt-6 sm:items-center" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={TELL_US} onClick={(e) => e.stopPropagation()} className="wood-frame w-[min(94vw,440px)] rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="paper rounded-[2px] px-4 pb-4 pt-2 font-body text-ink">
          <header className="flex items-center gap-2">
            <h2 className="flex-1 font-display text-[22px] font-bold">{state === 'sent' ? 'Thank you!' : TELL_US}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-5 w-5" aria-hidden /></button>
          </header>
          {state === 'sent' ? (
            <div role="status" className="space-y-3 text-[16px] leading-snug">
              <p>We read everything that is written here. It helps us make the game better.</p>
              <button type="button" autoFocus onClick={onClose} className="seal h-11 w-full rounded-sm font-display text-[15px] font-semibold text-amber-50">Back to the game</button>
            </div>
          ) : (
            <form onSubmit={send} className="space-y-2.5">
              <div role="group" aria-label="What is it about?" className="flex overflow-hidden rounded-sm border border-ink/35">
                {FEEDBACK_KINDS.map((k) => (
                  <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)} className={`min-h-11 flex-1 border-l border-ink/25 px-1 text-[15px] leading-tight first:border-l-0 ${k === kind ? 'chosen font-bold' : 'hover:bg-ink/10'}`}>{KIND_NAME[k]}</button>
                ))}
              </div>
              <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={FEEDBACK_MAX} rows={5} required aria-label="Your message" placeholder="What happened, and what did you expect?" className="block w-full resize-y rounded-sm border border-ink/30 bg-parchment-light px-2 py-1.5 text-[16px] leading-snug outline-none focus-visible:border-ink/70" />
              {error && <p role="alert" className="rounded-sm bg-bad/15 px-3 py-2 text-[15px]">{error}</p>}
              <button type="submit" disabled={state === 'sending' || !text.trim()} className="seal flex h-11 w-full items-center justify-center gap-2 rounded-sm font-display text-[15px] font-semibold text-amber-50 disabled:opacity-50"><Send className="h-4 w-4" aria-hidden /> Send</button>
              <p className="text-[13px] leading-snug text-ink/70">Where you are in the game, the size of your screen and which browser you use are sent along, and your name if you are logged in. We keep it for half a year.</p>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}

export function TellUsHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    show = setOpen;
    return () => void (show = null);
  }, []);
  return open ? <TellUsBox onClose={() => setOpen(false)} /> : null;
}

/** the button of the desktop's top bar; on a narrow window it stands in the settings instead */
export function TellUsButton() {
  return (
    <button type="button" onClick={openTellUs} aria-label={TELL_US} title={`${TELL_US} what is wrong or hard to understand`} className="hidden h-11 w-11 items-center justify-center rounded-sm text-amber-100/90 hover:bg-wood-light min-[1360px]:flex">
      <MessageCircle className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>{TELL_US}</span>
    </button>
  );
}
