// A part of a card that needs more height than the phone's sheet gives it at a glance asks for it here while it is open.
import { createContext, useContext, useEffect, type RefObject } from 'react';

/** true: more height is needed; false: no longer. Without a phone sheet around it what was opened is only drawn into sight. */
export const RoomContext = createContext<((more: boolean) => void) | null>(null);

export function useRoom(open: boolean, el: RefObject<HTMLElement>): void {
  const room = useContext(RoomContext);
  useEffect(() => {
    if (!open) return;
    // scrolling answers with a promise in newer browsers, and an effect may only give back a function
    if (!room) return void el.current?.scrollIntoView({ block: 'nearest' });
    room(true);
    // once the sheet has grown (160 ms) what was opened is brought to its top
    const t = window.setTimeout(() => el.current?.scrollIntoView({ block: 'start' }), 200);
    return () => {
      window.clearTimeout(t);
      room(false);
    };
  }, [open, room, el]);
}
