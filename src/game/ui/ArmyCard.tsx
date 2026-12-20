import { Crosshair, Merge, Split, Square, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { UNIT_TYPES, type ArmyView, type NationView } from '../../sim';
import { hoursLeft } from '../text';
import { UNIT_NAME } from '../words';

export interface ArmyCardProps {
  view: NationView;
  army: ArmyView;
  onHalt(): void;
  onSplit(units: number): void;
  onMerge(into: number): void;
  onClose(): void;
}

export interface ArmyCardBodyProps extends Omit<ArmyCardProps, 'onClose'> {
  /** Starts target mode. Pass it only when orders are allowed; the button also needs an own army that is not in battle. */
  onChooseTarget?(): void;
  /** Shown at the end of the header row; the desktop frame puts its close button here. */
  trailing?: ReactNode;
  /** Replaces the mouse hint under the composition; null hides it. Left out, the desktop wording shows. */
  hint?: string | null;
}

/** The army's content without a frame or close button: owner, status, composition and orders. */
export function ArmyCardBody({ view, army, onHalt, onSplit, onMerge, onChooseTarget, trailing, hint }: ArmyCardBodyProps) {
  const mine = army.owner === view.me;
  const owner = view.nations[army.owner];
  const where = view.provinces[army.at].name;
  const goal = army.path.length ? view.provinces[army.path[army.path.length - 1]].name : null;
  const partners = mine && !army.path.length && !army.inBattle
    ? view.armies.filter((a) => a.owner === view.me && a.id !== army.id && a.at === army.at && !a.path.length && !a.inBattle)
    : [];
  const btn = 'flex h-11 items-center justify-center gap-1.5 rounded-sm border border-amber-500/40 px-3 font-display text-[13px] font-semibold tracking-wide text-amber-50 hover:bg-wood-light disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <>
      <header className="mb-2 flex items-start gap-2">
        <span className="mt-1 h-4 w-5 shrink-0 border border-black/60" style={{ background: owner?.color }} aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[16px] font-semibold leading-tight text-amber-200">
            {mine ? 'Din armé' : `Armé från ${owner?.name ?? 'okänt land'}`} · {army.units} enheter
          </h3>
          <p className="copy text-[14px] text-amber-50/80">
            {army.inBattle ? `I strid vid ${where}.` : goal ? `På marsch mot ${goal}${mine ? `, framme om ${hoursLeft(view, army)} h` : ''}.` : `Står i ${where}.`}
          </p>
        </div>
        {trailing}
      </header>
      <p className="copy mb-2 text-[14px] text-amber-50/85">
        {UNIT_TYPES.filter((t) => army.composition[t] > 0).map((t) => `${army.composition[t]} ${UNIT_NAME[t]}`).join(', ')}
      </p>
      {mine && (
        <>
          {hint !== null && (
            <p className="copy mb-2 text-[13px] italic text-amber-50/65">
              {hint ?? (army.inBattle ? 'Armén kan inte ta order mitt i striden.' : 'Klicka på en provins för att marschera dit, eller på en fientlig armé för att anfalla den.')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {onChooseTarget && !army.inBattle && (
              <button type="button" className={btn} onClick={onChooseTarget}>
                <Crosshair className="h-4 w-4" aria-hidden /> Välj mål
              </button>
            )}
            {army.path.length > 1 && (
              <button type="button" className={btn} onClick={onHalt} disabled={army.inBattle}>
                <Square className="h-4 w-4" aria-hidden /> Stanna vid nästa provins
              </button>
            )}
            {army.units >= 2 && !army.path.length && (
              <button type="button" className={btn} onClick={() => onSplit(Math.floor(army.units / 2))} disabled={army.inBattle}>
                <Split className="h-4 w-4" aria-hidden /> Dela på hälften
              </button>
            )}
            {partners.map((p) => (
              <button key={p.id} type="button" className={btn} onClick={() => onMerge(p.id)}>
                <Merge className="h-4 w-4" aria-hidden /> Slå ihop med armén på {p.units}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** The selected army: what it is made of, where it is going, and what it can be told to do. */
export function ArmyCard({ onClose, ...body }: ArmyCardProps) {
  const close = (
    <button type="button" onClick={onClose} aria-label="Avmarkera armén" className="-mr-1 -mt-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light">
      <X className="h-5 w-5" aria-hidden />
    </button>
  );
  return (
    <section aria-label="Vald armé" className="wood-frame w-[min(92vw,340px)] rounded-sm border border-amber-500/50 p-3 font-body text-amber-50 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
      <ArmyCardBody {...body} trailing={close} />
    </section>
  );
}
