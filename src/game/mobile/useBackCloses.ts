import { useEffect, useRef } from 'react';

/** The phone's back button closes what lies over the map instead of leaving the game. */
export function useBackCloses(open: boolean, close: () => void): void {
  const pushed = useRef(false), latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (open && !pushed.current) {
      pushed.current = true;
      window.history.pushState({ overMap: true }, '');
    } else if (!open && pushed.current) {
      // closed on the screen: the step made for it is taken back, so the next press leaves as usual
      pushed.current = false;
      if ((window.history.state as { overMap?: boolean } | null)?.overMap) window.history.back();
    }
  }, [open]);
  useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return;
      pushed.current = false;
      latest.current();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
}
