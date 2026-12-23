import { useEffect, useState } from 'react';
import { countdown } from '../clockText';

/** "3:59:12": the real time until something, read again and again; `left` gives it in ms */
export function Countdown({ left }: { left(): number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(t);
  }, []);
  return <span className="tabular-nums">{countdown(left())}</span>;
}
