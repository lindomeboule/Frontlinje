// What allies say to each other all together, as the screen keeps it: what has come over the line, the circles there are now, which
// one is open, and what is still unread.
import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
import { circleKey, circlesOf, signsNow, talkIn, type SignKind, type TalkLetter } from '../match/talk';
import type { MatchConnection } from '../net/connection';
import type { NationId, NationView, ProvinceId } from '../sim';

const NONE: TalkLetter[] = [];

/** the most ids the server takes in one message */
const IDS_MOST = 300;

export function useTalks(conn: RefObject<MatchConnection | null>, view: NationView | null, players: readonly { nation: NationId }[], shown: boolean, noLine: () => void) {
  const [talks, setTalks] = useState<TalkLetter[]>(NONE);
  const [open, setOpen] = useState<string | null>(null);
  const onTalk = useCallback((l: TalkLetter) => setTalks((all) => (all.some((x) => x.id === l.id) ? all.map((x) => (x.id === l.id ? { ...l, ...(x.read ? { read: true } : {}) } : x)) : [...all, l])), []);
  // the circles change only with the treaties and the players, not with every step of the game
  const ties = view ? players.filter((p) => view.nations[p.nation]?.alive).map((p) => `${p.nation}:${view.nations[p.nation].alliedWith.join('.')}`).join('|') : '';
  const circles = useMemo(() => {
    const allies = new Map(ties.split('|').filter(Boolean).map((t) => { const [n, list] = t.split(':'); return [Number(n), new Set(list.split('.').filter(Boolean).map(Number))] as const; }));
    return view && allies.has(view.me) ? circlesOf(view.me, [...allies.keys()], (a, b) => allies.get(a)?.has(b) === true) : [];
  }, [ties, view?.me]); // eslint-disable-line react-hooks/exhaustive-deps
  const unreadIn = (circle: readonly NationId[]) => talkIn(circle, talks).filter((l) => l.read === false).map((l) => l.id);
  const here = open === null ? undefined : circles.find((c) => circleKey(c) === open);
  const reading = shown && here ? unreadIn(here).slice(0, IDS_MOST).join() : '';
  useEffect(() => {
    if (!reading) return;
    const ids = reading.split(',').map(Number);
    if (conn.current?.tell({ t: 'talkOpened', ids })) setTalks((all) => all.map((l) => (ids.includes(l.id) ? { ...l, read: true } : l)));
  }, [reading, conn]);
  const tell = (m: Parameters<MatchConnection['tell']>[0]): boolean => {
    const ok = conn.current?.tell(m) ?? false;
    if (!ok) noLine();
    return ok;
  };
  const tick = view?.tick ?? 0;
  const signs = useMemo(() => signsNow(circles, talks, tick), [circles, talks, tick]);
  return {
    onTalks: setTalks, onTalk, setOpen, circles, signs,
    unread: new Set(circles.flatMap(unreadIn)).size,
    setSign: (circle: readonly NationId[], province: ProvinceId, kind: SignKind) => tell({ t: 'talk', to: circle.filter((n) => n !== view?.me), text: '', sign: { province, kind } }),
    takeDown: (id: number) => void tell({ t: 'takeDown', id }),
    props: {
      talks, circles, open: here, tick,
      unreadIn: (c: readonly NationId[]) => unreadIn(c).length,
      onOpen: (c: readonly NationId[] | null) => setOpen(c && circleKey(c)),
      onSend: (c: readonly NationId[], text: string) => tell({ t: 'talk', to: c.filter((n) => n !== view?.me), text }),
      onReport: (id: number) => void tell({ t: 'talkReport', id }),
      onTakeDown: (id: number) => void tell({ t: 'takeDown', id }),
    },
  };
}
export type TalkProps = ReturnType<typeof useTalks>['props'] & { onShow(province: ProvinceId): void };
