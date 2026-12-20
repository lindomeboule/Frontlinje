// Shown when the player's own nation is eliminated: pick a new, computer-run nation while the join
// window is open, otherwise follow the match to its end.
import { useState } from 'react';
import type { NationId } from '../../sim/types';

const ELIMINATED = 'Your nation has been eliminated';
const NEW_NATION = 'New nation';
const TAKE_OVER = 'Take over';
const NONE_FREE = 'No free nations right now.';

export function EliminatedBanner({
  text,
  choices,
  onChoose,
}: {
  text: string;
  /** empty when no new nation may be taken */
  choices: { id: NationId; name: string }[] | null;
  /** resolves to a refusal text from the server, or null on success */
  onChoose(nation: NationId): Promise<string | null>;
}) {
  const [picked, setPicked] = useState<NationId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choice = choices && choices.some((c) => c.id === picked) ? picked : (choices?.[0]?.id ?? null);

  const choose = async () => {
    if (busy || choice === null) return;
    setBusy(true);
    setError(null);
    const refusal = await onChoose(choice);
    setBusy(false);
    if (refusal) setError(refusal);
  };

  return (
    <section role="status" aria-label={ELIMINATED} className="absolute left-1/2 top-3 z-30 w-[min(92vw,420px)] -translate-x-1/2 rounded-sm border border-amber-500/50 bg-wood/95 p-3 font-body text-[15px] text-amber-50 shadow-lg">
      <p>{text}</p>
      {choices && choices.length > 0 && (
        <div className="mt-2 flex gap-2">
          <select
            aria-label={NEW_NATION}
            value={choice ?? ''}
            onChange={(e) => setPicked(Number(e.target.value))}
            className="h-11 min-w-0 flex-1 rounded-sm border border-amber-500/50 bg-parchment-light px-2 text-[16px] text-ink"
          >
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={choose}
            disabled={busy}
            className="h-11 shrink-0 rounded-sm bg-[#7a231d] px-3 font-display text-[14px] font-semibold text-amber-50 hover:bg-[#8e2a22] disabled:opacity-60"
          >
            {TAKE_OVER}
          </button>
        </div>
      )}
      {choices && choices.length === 0 && <p className="mt-1 italic text-amber-100/80">{NONE_FREE}</p>}
      {error && <p className="mt-2 text-amber-300">{error}</p>}
    </section>
  );
}
