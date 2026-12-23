// The letters of a match as the screen keeps them: what has come over the line, what is open, and what is still unread.
import { useCallback, useEffect, useState, type RefObject } from 'react';
import { unreadFrom, type Letter } from '../match/letters';
import type { MatchConnection } from '../net/connection';
import type { NationId } from '../sim';

export function useLetters(conn: RefObject<MatchConnection | null>, me: NationId | null, noLine: () => void) {
  const [letters, setLetters] = useState<Letter[]>([]);
  const [blocked, setBlocked] = useState<NationId[]>([]);
  const [open, setOpen] = useState<NationId | null>(null);
  /** the letters are on the screen (an open talk in a closed panel is not being read) */
  const [shown, setShown] = useState(false);
  const onLetters = useCallback((l: Letter[], b: NationId[]) => (setLetters(l), setBlocked(b)), []);
  const onLetter = useCallback((l: Letter) => setLetters((all) => (all.some((x) => x.id === l.id) ? all : [...all, l])), []);
  const unread = me === null ? new Map<NationId, number>() : unreadFrom(letters, me);
  const reading = shown && open !== null && unread.has(open) ? open : null;
  useEffect(() => {
    if (reading === null || !conn.current?.tell({ t: 'opened', from: reading })) return;
    setLetters((all) => all.map((l) => (l.from === reading && l.read === false ? { ...l, read: true } : l)));
  }, [reading, conn, letters.length]);
  const tell = (m: Parameters<MatchConnection['tell']>[0]): boolean => {
    const ok = conn.current?.tell(m) ?? false;
    if (!ok) noLine();
    return ok;
  };
  return {
    onLetters, onLetter, setShown, shown, setOpen,
    unread: [...unread.values()].reduce((a, b) => a + b, 0),
    props: {
      letters, blocked, open, onOpen: setOpen,
      onSend: (to: NationId[], text: string) => tell({ t: 'letter', to, text }),
      onBlock: (nation: NationId, on: boolean) => void tell({ t: 'block', nation, on }),
      onReport: (letter: number) => void tell({ t: 'report', letter }),
    },
  };
}
