// The page of whoever runs the site: what players have written under "Tell us". A password of its own opens it.
import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../../net/api';
import { readFeedback, removeFeedback } from '../../net/feedback';
import { KIND_NAME, type StoredFeedback } from '../../match/feedback';
import { SOMETHING_WRONG } from '../screenText';
import { ErrorText, Field, inputClass, primaryButton } from './LobbyParts';
import { Sheet, SitePage } from './SitePage';

export function FeedbackPage() {
  const [key, setKey] = useState(''), [messages, setMessages] = useState<StoredFeedback[] | null>(null);
  const [error, setError] = useState<string | null>(null), [asking, setAsking] = useState<number | null>(null);
  const say = (e: unknown) => setError(e instanceof ApiError ? e.message : SOMETHING_WRONG);
  const open = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    await readFeedback(key).then(setMessages, say);
  };
  const remove = async (id: number) => {
    setAsking(null);
    setError(null);
    await removeFeedback(key, id).then(() => setMessages((m) => m && m.filter((x) => x.id !== id)), say);
  };
  return (
    <SitePage here="feedback">
      <Sheet title="What players tell us" aside={messages && <button type="button" onClick={() => void open()} className="h-9 rounded-sm border border-ink/40 px-3 font-body text-[15px] font-semibold hover:bg-ink/10">Look again</button>}>
        {error && <ErrorText>{error}</ErrorText>}
        {!messages ? (
          <form onSubmit={open} className="flex max-w-[420px] flex-col gap-3">
            <Field label="The password of this page"><input type="password" value={key} onChange={(e) => setKey(e.target.value)} required maxLength={200} autoComplete="current-password" className={inputClass} /></Field>
            <button type="submit" className={primaryButton}>Open</button>
          </form>
        ) : !messages.length ? <p className="font-body text-[16px] italic text-ink/75">Nothing yet.</p> : (
          <ul className="divide-y divide-ink/20 font-body">
            {messages.map((m) => (
              <li key={m.id} className="py-3 first:pt-0">
                <div className="flex items-center gap-2 text-[15px]">
                  <b className={`rounded-sm px-2 py-0.5 ${m.kind === 'wrong' ? 'bg-bad/20' : m.kind === 'hard' ? 'bg-mark/20' : 'bg-good/20'}`}>{KIND_NAME[m.kind]}</b>
                  <span className="min-w-0 flex-1 truncate text-ink/75">{m.name ?? 'Not logged in'} · {new Date(m.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  {asking === m.id
                    ? <button type="button" autoFocus onBlur={() => setAsking(null)} onClick={() => void remove(m.id)} className="seal h-9 shrink-0 rounded-sm px-3 text-[14px] font-semibold text-amber-50">Delete for good</button>
                    : <button type="button" aria-label={`Delete message ${m.id}`} title="Delete" onClick={() => setAsking(m.id)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-ink/60 hover:bg-ink/10"><Trash2 className="h-4 w-4" aria-hidden /></button>}
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-[17px] leading-snug">{m.text}</p>
                <p className="mt-1 break-words text-[14px] text-ink/65">{[m.place, m.screen, m.browser].filter(Boolean).join(' | ')}</p>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </SitePage>
  );
}
