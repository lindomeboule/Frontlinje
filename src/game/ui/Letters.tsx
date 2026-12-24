// Letters to and from the other players: a list of them, and the talk with one. Drawn in the desktop's side panel and in the phone's Post.
import { Ban, ChevronLeft, Flag as ReportIcon, Mail, MapPin, Send, Users, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LETTER_MAX, unreadFrom, type Letter } from '../../match/letters';
import type { NationId, NationView } from '../../sim';
import { circleKey, SIGN_NAME, talkIn, type TalkLetter } from '../../match/talk';
import { joinNames } from '../../sim/names';
import type { TalkProps } from '../useTalks';
import { InfoDot } from './InfoDot';
import { SIGN_COLOR } from './Signs';

export const LETTERS = 'Letters';

export interface LettersProps {
  view: NationView;
  players: { name: string; nation: NationId }[];
  letters: Letter[];
  blocked: NationId[];
  /** the talks of allies all together */
  talk?: TalkProps;
  /** whose letters are open, null for the list */
  open: NationId | null;
  onOpen(n: NationId | null): void;
  /** false when there is no line to the server */
  onSend(to: NationId[], text: string): boolean;
  onBlock(nation: NationId, on: boolean): void;
  onReport(letter: number): void;
}

const when = (at: number): string => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** the other players, those with the newest letters first */
export function correspondents(players: LettersProps['players'], letters: readonly Letter[], me: NationId): { name: string; nation: NationId; last?: Letter }[] {
  const last = new Map<NationId, Letter>();
  for (const l of letters) last.set(l.from === me ? l.to : l.from, l);
  return players.filter((p) => p.nation !== me).map((p) => ({ ...p, last: last.get(p.nation) })).sort((a, b) => (b.last?.id ?? 0) - (a.last?.id ?? 0) || a.name.localeCompare(b.name, 'en'));
}

export function LettersBody(p: LettersProps) {
  const { view, letters, open } = p, me = view.me;
  const people = correspondents(p.players, letters, me), unread = unreadFrom(letters, me);
  const country = (n: NationId) => view.nations[n]?.name ?? '';
  const dot = (n: NationId) => <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/50" style={{ background: view.nations[n]?.color }} aria-hidden />;

  if (p.talk?.open) return <Circle {...p} talk={p.talk} circle={p.talk.open} />;
  if (open !== null) {
    const other = people.find((o) => o.nation === open);
    const talk = letters.filter((l) => l.from === open || l.to === open);
    const isBlocked = p.blocked.includes(open);
    return (
      <div className="flex flex-col gap-3 font-body">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => p.onOpen(null)} aria-label="All letters" className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-ink/10"><ChevronLeft className="h-5 w-5" aria-hidden /></button>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[17px] font-semibold">{other?.name ?? 'Former player'}</div>
            <div className="truncate text-[14px] text-ink/70">{country(open)}</div>
          </div>
          {other && (
            <button type="button" onClick={() => p.onBlock(open, !isBlocked)} className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-sm px-2 text-[14px] hover:bg-ink/10">
              <Ban className="h-4 w-4" aria-hidden /> {isBlocked ? 'Unblock' : 'Block'}
            </button>
          )}
        </div>
        {isBlocked && <p className="text-[14px] italic text-ink/75">You get no letters from this player. They are not told.</p>}
        {talk.length > 0 && <Talk key={open} talk={talk} me={me} onReport={p.onReport} />}
        {other && !isBlocked && <Write key={`w${open}`} onSend={(text) => p.onSend([open], text)} />}
      </div>
    );
  }

  if (!people.length) return <p className="font-body text-[15px] italic text-ink/75">No other players have joined yet. The computer's countries do not write letters.</p>;
  return (
    <ul className="divide-y divide-ink/15 font-body">
      {p.talk?.circles.map((c) => {
        const last = talkIn(c, p.talk!.talks).at(-1), news = p.talk!.unreadIn(c);
        return (
          <li key={circleKey(c)}>
            <button type="button" onClick={() => p.talk!.onOpen(c)} className="flex min-h-10 w-full items-center gap-2.5 bg-good/10 px-1 py-1.5 text-left hover:bg-good/20">
              <Users className="h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[16px]"><b>{circleName(view)}</b> <span className="text-ink/70">· {joinNames(c.filter((n) => n !== me).map(country))}</span></span>
                <span className={`block truncate text-[14px] ${news ? 'font-semibold' : 'text-ink/70'}`}>{last ? `${last.from === me ? 'You' : country(last.from)}: ${wordsOf(last, view)}` : 'Talk here, all together'}</span>
              </span>
              {news > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#9b2a20] px-1 text-[12px] font-bold text-amber-50" aria-label={`${news} new`}>{news}</span>}
            </button>
          </li>
        );
      })}
      {people.map((o) => (
        <li key={o.nation}>
          <button type="button" onClick={() => p.onOpen(o.nation)} className="flex min-h-10 w-full items-center gap-2.5 px-1 py-1.5 text-left hover:bg-ink/5">
            {dot(o.nation)}
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[16px]"><b>{o.name}</b> <span className="text-ink/70">· {country(o.nation)}</span></span>
              <span className={`block truncate text-[14px] ${unread.has(o.nation) ? 'font-semibold' : 'text-ink/70'}`}>{o.last ? `${o.last.from === me ? 'You: ' : ''}${o.last.text}` : 'No letters yet'}</span>
            </span>
            {unread.has(o.nation) && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#9b2a20] px-1 text-[12px] font-bold text-amber-50" aria-label={`${unread.get(o.nation)} new`}>{unread.get(o.nation)}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

const circleName = (view: NationView): string => (view.rules.teams ? 'Team' : 'Alliance');
const wordsOf = (l: TalkLetter, view: NationView): string => (l.sign ? `${SIGN_NAME[l.sign.kind]}: ${view.provinces[l.sign.province]?.name ?? ''}${l.text ? `. ${l.text}` : ''}` : l.text);

/** The talk of allies all together. Who is in it stands at the top, so that nobody writes to the wrong ones. */
function Circle({ view, players, blocked, talk: t, circle }: LettersProps & { talk: TalkProps; circle: readonly NationId[] }) {
  const me = view.me, others = circle.filter((n) => n !== me), player = (n: NationId) => players.find((p) => p.nation === n)?.name ?? 'Former player';
  const deaf = others.filter((n) => blocked.includes(n));
  return (
    <div className="flex flex-col gap-3 font-body">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => t.onOpen(null)} aria-label="All letters" className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-ink/10"><ChevronLeft className="h-5 w-5" aria-hidden /></button>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[17px] font-semibold">{circleName(view)}</div>
          <div className="text-[14px] text-ink/70">{joinNames(['You', ...others.map((n) => `${player(n)} (${view.nations[n]?.name ?? ''})`)])}</div>
        </div>
      </div>
      {deaf.length > 0 && <p className="text-[14px] italic text-ink/75">You have blocked {joinNames(deaf.map(player))} and do not see what they write here. They still see what you write.</p>}
      <Talk
        key={circleKey(circle)} me={me} onReport={t.onReport} talk={talkIn(circle, t.talks)}
        nameOf={(n) => `${player(n)} · ${view.nations[n]?.name ?? ''}`}
        signOf={(l) => l.sign && (
          <span className="flex flex-wrap items-center gap-x-2">
            <button type="button" onClick={() => t.onShow(l.sign!.province)} className="flex min-h-9 items-center gap-1.5 text-left font-semibold underline underline-offset-2">
              <MapPin className="h-4 w-4 shrink-0" style={{ color: SIGN_COLOR[l.sign.kind] }} aria-hidden /> {SIGN_NAME[l.sign.kind]}: {view.provinces[l.sign.province]?.name}
            </button>
            {l.sign.until <= t.tick ? <span className="text-[13px] italic text-ink/70">no longer up</span> : l.from === me && <button type="button" onClick={() => t.onTakeDown(l.id)} className="min-h-9 text-[14px] underline underline-offset-2">Take down</button>}
          </span>
        )}
      />
      <Write key={`w${circleKey(circle)}`} label="Your message" onSend={(text) => t.onSend(circle, text)} />
    </div>
  );
}

type Said = Pick<Letter, 'id' | 'from' | 'text' | 'at'> & Pick<TalkLetter, 'sign'>;
function Talk({ talk, me, onReport, nameOf, signOf }: { talk: Said[]; me: NationId; onReport(letter: number): void; /** among several: who says it */ nameOf?(n: NationId): string; signOf?(l: Said): ReactNode }) {
  const end = useRef<HTMLLIElement>(null), [reported, setReported] = useState<number[]>([]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [talk.length]); // no value back: newer browsers answer with a promise
  if (!talk.length) return <p className="text-[15px] italic text-ink/75">Nothing has been said yet.</p>;
  return (
    <ol className="max-h-[42vh] space-y-2 overflow-y-auto rounded-sm border border-ink/20 bg-parchment-light/50 p-2" aria-live="polite">
      {talk.map((l, i) => {
        const mine = l.from === me;
        return (
          <li key={l.id} ref={i === talk.length - 1 ? end : undefined} className={`flex ${mine ? 'justify-end' : ''}`}>
            <div className={`max-w-[85%] rounded-sm border px-2.5 py-1.5 ${mine ? 'border-amber-700/40 bg-lit' : 'border-ink/20 bg-parchment-light'}`}>
              {nameOf && !mine && <p className="text-[13px] font-semibold text-ink/75">{nameOf(l.from)}</p>}
              {signOf?.(l)}
              {l.text && <p className="whitespace-pre-wrap break-words text-[15px] leading-snug">{l.text}</p>}
              <div className="flex items-center justify-end gap-1 text-[12px] text-ink/60">
                {when(l.at)}
                {!mine && (reported.includes(l.id) ? <span> · Reported</span> : (
                  <button type="button" onClick={() => { onReport(l.id); setReported((r) => [...r, l.id]); }} aria-label="Report this letter" title="Report this letter" className="-my-2 flex h-9 w-8 items-center justify-center rounded-sm hover:bg-ink/10"><ReportIcon className="h-3 w-3" aria-hidden /></button>
                ))}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Write({ onSend, label = 'Your letter' }: { onSend(text: string): boolean; label?: string }) {
  const [text, setText] = useState('');
  const send = () => { if (text.trim() && onSend(text)) setText(''); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(); }} className="space-y-2">
      <textarea
        value={text} maxLength={LETTER_MAX} rows={2} aria-label={label} placeholder={label === 'Your letter' ? 'Write a letter' : 'Write to them all'}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation(); // the game's own keys stay out of it
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); }
        }}
        className="w-full resize-none rounded-sm border border-ink/30 bg-parchment-light px-2.5 py-2 text-[16px]"
      />
      <button type="submit" disabled={!text.trim()} className="flex h-9 w-full items-center justify-center gap-2 rounded-sm seal font-display text-[15px] font-semibold text-amber-50 disabled:opacity-50"><Send className="h-4 w-4" aria-hidden /> Send</button>
    </form>
  );
}

/** The letters in their desktop frame. */
export function LettersPanel({ onClose, ...body }: LettersProps & { onClose(): void }) {
  return (
    <aside aria-label={LETTERS} className="sized absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] flex-col p-2 sm:p-3">
      <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="paper flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
          <header className="flex items-center gap-3 border-b border-ink/20 px-4 py-3">
            <h2 className="min-w-0 flex-1 font-display text-[26px] font-bold leading-[1.05] tracking-wide">{LETTERS}<InfoDot about="letters" /></h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-5 w-5" aria-hidden /></button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3"><LettersBody {...body} /></div>
        </div>
      </div>
    </aside>
  );
}

export function LettersButton({ unread, open, onClick }: { unread: number; open: boolean; onClick(): void }) {
  const label = unread ? `${LETTERS}, ${unread} new` : LETTERS;
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={open} className={`relative flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light ${open ? 'text-amber-400' : 'text-amber-100/90'}`}>
      <Mail className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>{LETTERS}</span>
      {unread > 0 && <span aria-hidden className="bar-badge absolute right-0.5 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#9b2a20] px-1 font-body text-[12px] font-bold text-amber-50">{unread}</span>}
    </button>
  );
}
