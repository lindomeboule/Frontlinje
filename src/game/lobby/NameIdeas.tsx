// A few names to choose with one press, and a button for others.
import { Dices } from 'lucide-react';
import { useState } from 'react';
import { NAME_IDEAS } from './text';

export function NameIdeas({ make, chosen, onPick }: { make(n: number, not?: readonly string[]): string[]; chosen: string; onPick(name: string): void }) {
  const [ideas, setIdeas] = useState(() => make(3));
  return (
    <div role="group" aria-label={NAME_IDEAS.label} className="-mt-1 flex flex-wrap items-center gap-1.5">
      {ideas.map((s) => (
        <button key={s} type="button" aria-pressed={s === chosen} onClick={() => onPick(s)} className={`h-9 rounded-sm border border-ink/30 px-2.5 font-body text-[14px] ${s === chosen ? 'chosen' : 'hover:bg-ink/10'}`}>
          {s}
        </button>
      ))}
      <button type="button" aria-label={NAME_IDEAS.more} title={NAME_IDEAS.more} onClick={() => setIdeas(make(3, ideas))} className="flex h-9 w-9 items-center justify-center rounded-sm text-ink/75 hover:bg-ink/10">
        <Dices className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}
