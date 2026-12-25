import { eraNow } from '../era';
import { inTime } from '../realTime';
import { Anchor, Pencil, Ban, Radar, Bomb, ChevronsRight, ChevronUp, Footprints, Shield, Construction, Crosshair, Merge, Shovel, Split, Star, Undo2, Square, X, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { isHolding, RANK_PERCENT, RETREAT_LOSS_PERCENT, rankOf, winsToNext, STEPS_PER_HOUR, UNIT_TYPES, unitsAtLeast, type ArmyView, type NationView, type Order } from '../../sim';
import { ENTRENCH_PERCENT, FORCED_LOSS_PERCENT, PATROL_KM } from '../../sim/balance';
import { InfoDot } from './InfoDot';
import { ACTION_LABEL, ACTION_TIP, PICK_HINT, type ArmyAction, type PickAction } from '../map/armyActions';
import { hoursLeft } from '../map/marks';
import { isFleet } from '../map/routeOrders';
import { theNation } from '../../sim/names';
import { PREFER_TRACKS, sizeText, UNKNOWN_NATION } from '../screenText';
import { heroSprite, Sprite, unitSprite } from '../art/sprites';
import { HeroHere, HeroSpot } from './Heroes';
import { ARMY_NAME_MAX } from '../../sim/looks';
import { hasHeroes } from '../../world/eras';
import { eraOf } from '../../world/scenarios';
import { useIsPhone } from '../mobile/useIsPhone';
import { SplitPicker, type UnitPick } from './SplitPicker';
import { HERO_NAME, unitNamed, unitsText } from '../words';

const YOUR_ARMY = 'Your army', YOUR_FLEET = 'Your fleet';
const HINT_BATTLE = "The army can't take orders in the middle of a battle.";
const HINT_FLEET = 'Right-click a coast to sail there.';
const HINT_ORDERS = 'Right-click a place to march there, or drag it along a road or to a town.';
const CHOOSE_TARGET = 'Choose target';
const HALT = 'Halt at next province';
const SPLIT = 'Split';
const MORE = 'More';
/** the most buttons in a row of the small card */
export const SMALL_ROW = 5;
const DESELECT = 'Deselect army';
const SELECTED_ARMY = 'Selected army';

const armyOf = (nation: string): string => `Army of ${theNation(nation)}`;
const inBattleAt = (where: string): string => `In battle at ${where}.`;
const retreatingTo = (goal: string, hours: number | null): string => `Retreating to ${goal}${hours === null ? '' : `, there in ${inTime(hours)}`}. It takes no orders until then.`;
const marchingTo = (goal: string, hours: number | null): string => `Marching to ${goal}${hours === null ? '' : `, arriving in ${inTime(hours)}`}.`;
const holdingRoad = (from: string, to: string): string => `Holding the road between ${from} and ${to}.`;
const standingIn = (where: string): string => `Standing in ${where}.`;
const ACTION_ICON: Record<ArmyAction, LucideIcon> = { sail: Anchor, bombard: Bomb, stopBombard: Ban, dig: Shovel, pave: Construction, entrench: Shield, force: ChevronsRight, calm: Footprints, patrol: Radar, stopPatrol: Ban };
/** game hours until a work falls due */
const hoursTo = (view: Pick<NationView, 'tick'>, done: number): number => (done - view.tick) / STEPS_PER_HOUR;
const digging = (hours: number): string => `Digging trenches, done in ${inTime(hours)}.`;
const entrenching = (hours: number): string => `Digging in, done in ${inTime(hours)}.`;
const DUG_IN = `Dug in: takes ${ENTRENCH_PERCENT}% less damage.`;
const PATROL = `On patrol: fights enemies at sea within ${PATROL_KM} km.`;
const forcedText = (): string => `Forced march: loses ${FORCED_LOSS_PERCENT}% hp every ${inTime(6)} while it marches.`;
const paving = (to: string, hours: number): string => `Building a road to ${to}, done in ${inTime(hours)}.`;
const bombarding = (target: string): string => `${eraNow() === 'viking' ? 'Plundering' : 'Bombarding'} ${target}.`;
/** on a phone, where the row of buttons has little room */
const mergeShort = (units: number): string => `Join ${unitsText(units)}`;
const mergeWith = (units: number): string => `Merge with the army of ${unitsText(units)} here`;

export interface ArmyCardProps {
  view: NationView;
  army: ArmyView;
  onHalt(): void;
  onSplit(units: UnitPick): void;
  onMerge(into: number): void;
  onClose(): void;
  /** the special orders this army can be given now (see armyActions); each is a button */
  actions?: ArmyAction[];
  onAction?(action: ArmyAction): void;
  /** the order whose target is being picked on the map: its button shows pressed and the card says what to click */
  picking?: PickAction | null;
  /** The "Prefer tracks" toggle for the next march; shown only when `onPreferTracks` is given (the phone keeps it in its target sheet). */
  preferTracks?: boolean;
  onPreferTracks?(on: boolean): void;
  /** gives an order; with it the card offers to send a hero */
  order?(o: Order): unknown;
}

export interface ArmyCardBodyProps extends Omit<ArmyCardProps, 'onClose'> {
  /** Starts target mode. Pass it only when orders are allowed; the button also needs an own army that is not in battle. */
  onChooseTarget?(): void;
  /** Shown at the end of the header row; the desktop frame puts its close button here. */
  trailing?: ReactNode;
  /** Replaces the mouse hint under the composition; null hides it. Left out, the desktop wording shows. */
  hint?: string | null;
  /** The small card at the foot of a phone: the figures and the orders only (its title row says who and where); this opens the rest. */
  onMore?(): void;
  /** Something of it was opened on a phone (the choice of units or of a hero): only that shows. */
  focus?: boolean;
}

/** what the stars of a kind of unit are worth, and how far it is to the next */
function starsText(xp: number | undefined): string {
  const rank = rankOf(xp), next = winsToNext(xp);
  return [rank ? `${rank} ${rank === 1 ? 'star' : 'stars'}, ${RANK_PERCENT[rank]}% stronger` : 'no stars yet', next === null ? '' : `${next} more won ${next === 1 ? 'battle' : 'battles'} to the next`].filter(Boolean).join('; ');
}

/** experience as up to four gold stars */
function Stars({ xp }: { xp?: number }) {
  const rank = rankOf(xp);
  return <span className="flex h-3 justify-center gap-px" aria-hidden>{Array.from({ length: rank }, (_, i) => <Star key={i} className="h-3 w-3 fill-[#ffcf4d] text-[#ffcf4d]" />)}</span>;
}

/** Naming the army: a line that opens into a field. */
function ArmyName({ view, army, order }: { view: NationView; army: ArmyView; order(o: Order): unknown }) {
  const [text, setText] = useState<string | null>(null);
  if (text === null)
    return (
      <button type="button" onClick={() => setText(army.name ?? '')} className="-mt-1 mb-1 flex min-h-9 items-center gap-1.5 text-[13px] text-amber-50/75 underline">
        <Pencil className="h-3.5 w-3.5" aria-hidden /> {army.name ? 'Change name' : 'Give it a name'}
      </button>
    );
  return (
    <form
      className="mb-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        order({ type: 'nameArmy', nation: view.me, army: army.id, name: text });
        setText(null);
      }}
    >
      <input autoFocus value={text} maxLength={ARMY_NAME_MAX} onChange={(e) => setText(e.target.value)} aria-label="Name of the army" className="h-11 min-w-0 flex-1 rounded-sm border border-amber-500/40 bg-black/25 px-2 text-[16px] text-amber-50 outline-none" />
      <button type="submit" className="h-11 rounded-sm border border-amber-500/40 px-3 font-display text-[13px] font-semibold hover:bg-wood-light">Save</button>
    </form>
  );
}

/** The army's content without a frame or close button: owner, status, composition and orders. */
export function ArmyCardBody({ view, army, onHalt, onSplit, onMerge, onChooseTarget, preferTracks, onPreferTracks, trailing, hint, actions, onAction, picking, order, onMore, focus = false }: ArmyCardBodyProps) {
  const small = onMore !== undefined;
  const mine = army.owner === view.me, fleet = isFleet(army);
  // which army is being split: choosing another closes the picker
  const [splitting, setSplitting] = useState<number | null>(null);
  // enemies and neutrals show only the total, in the header
  const composition = army.composition;
  const canSplit = mine && composition !== undefined && unitsAtLeast(army) >= 2 && !army.path.length && !army.inBattle;
  const owner = view.nations[army.owner];
  const where = view.provinces[army.at].name;
  const goal = army.path.length ? view.provinces[army.path[army.path.length - 1]].name : null;
  const partners = mine && !army.path.length && !army.inBattle
    ? view.armies.filter((a) => a.owner === view.me && a.id !== army.id && a.at === army.at && !a.path.length && !a.inBattle)
    : [];
  const phone = useIsPhone();
  const btn = `flex items-center justify-center rounded-sm border border-amber-500/40 font-semibold text-amber-50 hover:bg-wood-light disabled:cursor-not-allowed disabled:opacity-50 ${phone ? `${small ? 'h-11 gap-0.5 text-[12px]' : 'h-[50px] gap-1 text-[13px]'} flex-col px-0.5 text-center font-body leading-none` : 'h-11 gap-1.5 px-3 font-display text-[13px] tracking-wide'}`;
  const hero = order && <HeroSpot key={`${army.id}${splitting === army.id ? ' split' : ''}`} onOpen={() => setSplitting(null)} view={view} target={{ army: army.id }} order={order} dark tile={phone} small={small} />;
  const buttons = (onChooseTarget && !army.inBattle ? 1 : 0) + (actions?.length ?? 0) + (army.path.length > 1 ? 1 : 0) + (canSplit ? 1 : 0) + partners.length + (order && !army.hero && hasHeroes(eraOf(view.map)) ? 1 : 0);
  const more = small && (
    <button type="button" onClick={onMore} className="ml-auto flex h-8 shrink-0 items-center gap-0.5 pl-2 text-[14px] text-amber-50/85">
      {MORE} <ChevronUp className="h-4 w-4" aria-hidden />
    </button>
  );
  return (
    <>
      {!small && !focus && <header className="mb-2 flex items-start gap-2">
        <span className="mt-1 h-4 w-5 shrink-0 border border-black/60" style={{ background: owner?.color }} aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="font-display break-words text-[16px] font-semibold leading-tight text-amber-200">
            {army.name ? army.name : composition?.hero && army.hero ? HERO_NAME[army.hero] : mine ? (fleet ? YOUR_FLEET : YOUR_ARMY) : armyOf(owner?.name ?? UNKNOWN_NATION)}{army.units === undefined ? '' : ` · ${unitsText(army.units)}`}{mine && <InfoDot about={fleet ? 'fleet' : 'strength'} dark />}
          </h3>
          <p className="copy text-[14px] text-amber-50/80">
            {army.retreating && goal ? retreatingTo(goal, mine ? hoursLeft(view, army) : null) : army.inBattle ? inBattleAt(where) : isHolding(army) ? holdingRoad(where, goal!) : goal ? marchingTo(goal, mine ? hoursLeft(view, army) : null) : standingIn(where)}
          </p>
          {army.work && (
            <p className="copy text-[14px] text-amber-50/80">
              {army.work.kind === 'entrench' ? entrenching(hoursTo(view, army.work.done)) : army.work.kind === 'dig' ? digging(hoursTo(view, army.work.done)) : paving(view.provinces[army.work.to]?.name ?? '', hoursTo(view, army.work.done))}
            </p>
          )}
          {army.dugIn && <p className="copy text-[14px] text-amber-50/80">{DUG_IN}</p>}
          {army.forced && <p className="copy text-[14px] text-amber-50/80">{forcedText()}</p>}
          {army.patrol && <p className="copy text-[14px] text-amber-50/80">{PATROL}</p>}
          {army.bombard !== undefined && <p className="copy text-[14px] text-amber-50/80">{bombarding(view.provinces[army.bombard]?.name ?? '')}</p>}
        </div>
        {trailing}
      </header>}
      {!small && !focus && mine && view.naming && order && <ArmyName key={army.id} view={view} army={army} order={order} />}
      {!small && army.units === undefined && <p className="copy mb-2 text-[14px] text-amber-50/85">{sizeText(army.size ?? 'small')}</p>}
      {focus ? null : small ? (
        <div className="mb-1.5 flex h-8 items-center gap-2">
          <ul className="flex min-w-0 items-center gap-2.5 overflow-x-auto">
            {composition ? UNIT_TYPES.filter((t) => composition[t] > 0).map((t) => (
              <li key={t} title={unitNamed(t, composition[t])} aria-label={unitNamed(t, composition[t])} className="flex shrink-0 items-center font-display text-[15px] font-semibold text-amber-200">
                <Sprite name={t === 'hero' && army.hero ? heroSprite(army.hero) : unitSprite(t)} size={30} />×{composition[t]}
                {rankOf(army.xp?.[t]) > 0 && <span className="ml-1"><Stars xp={army.xp?.[t]} /></span>}
              </li>
            )) : <li className="flex shrink-0 items-center gap-1.5 text-[15px]"><Sprite name={unitSprite('unknown')} size={30} />{army.units === undefined ? sizeText(army.size ?? 'small') : unitsText(army.units)}</li>}
          </ul>
          {more}
        </div>
      ) : composition ? (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label={UNIT_TYPES.filter((t) => composition[t] > 0).map((t) => unitNamed(t, composition[t])).join(', ')}>
          {UNIT_TYPES.filter((t) => composition[t] > 0).map((t) => (
            <li key={t} className="rounded-sm bg-black/25 px-1.5 pt-0.5" title={`${unitNamed(t, composition[t])}: ${starsText(army.xp?.[t])}`}>
              <span className="flex items-end">
              <Sprite name={t === 'hero' && army.hero ? heroSprite(army.hero) : unitSprite(t)} size={phone ? 32 : 40} />
              <span className="mb-1 ml-0.5 font-display text-[15px] font-semibold text-amber-200">×{composition[t]}</span>
              </span>
              {UNIT_TYPES.some((u) => composition[u] > 0 && rankOf(army.xp?.[u]) > 0) && <Stars xp={army.xp?.[t]} />}
            </li>
          ))}
          {mine && <li className="flex items-center"><InfoDot about="experience" dark /></li>}
        </ul>
      ) : (
        // far or foreign armies: the unknown figure and a size band only, never a split
        <div className="mb-2 flex">
          <span className="rounded-sm bg-black/25 px-1.5 pt-0.5" title={sizeText(army.size ?? 'small')}>
            <Sprite name={unitSprite('unknown')} size={40} />
          </span>
        </div>
      )}
      {!small && !mine && army.hero && <div className="mb-2"><HeroHere hero={army.hero} /></div>}
      {mine && (
        <>
          {army.inBattle && order && view.rules.retreat && (army.retreat !== undefined ? (
            <button type="button" onClick={() => order({ type: 'retreat', nation: view.me, army: army.id })} className="seal mb-2 flex min-h-12 w-full items-center gap-2.5 rounded-sm px-3 py-1.5 text-left leading-tight text-amber-50">
              <Undo2 className="h-5 w-5 shrink-0" aria-hidden />
              <span><span className="block text-[16px] font-semibold">Retreat to {view.provinces[army.retreat].name}</span><span className="block text-[14px] opacity-90">Costs {RETREAT_LOSS_PERCENT}% of its strength</span></span>
            </button>
          ) : <p className="copy mb-2 text-[14px] text-amber-50/80">There is no friendly land beside it to retreat to.</p>)}
          {hint !== null && !(small && view.rules.retreat) && !army.retreating && army.retreat === undefined && (
            <p className="copy mb-2 text-[13px] italic text-amber-50/65">
              {hint ?? (picking ? PICK_HINT[picking].click : army.inBattle ? HINT_BATTLE : fleet ? HINT_FLEET : HINT_ORDERS)}
            </p>
          )}
          {onPreferTracks && !army.inBattle && !fleet && (
            <label className="mb-2 flex min-h-11 cursor-pointer items-center gap-2 font-display text-[13px] font-semibold tracking-wide text-amber-50">
              <input type="checkbox" className="h-4 w-4 accent-amber-500" checked={!!preferTracks} onChange={(e) => onPreferTracks(e.target.checked)} />
              {PREFER_TRACKS}<InfoDot about="tracks" dark />
            </label>
          )}
          {canSplit && splitting === army.id && (
            <div className="mb-2">
              <SplitPicker
                units={composition!}
                onCancel={() => setSplitting(null)}
                onSplit={(units) => {
                  setSplitting(null);
                  onSplit(units);
                }}
              />
            </div>
          )}
          {!small && !focus && !!actions?.length && <p className="mb-1 text-[14px] text-amber-50/80">Orders<InfoDot about="armyOrders" dark /></p>}
          {!(focus && splitting === army.id) && <div className={phone ? `grid gap-1.5 ${small ? '' : 'grid-cols-4'}` : 'flex flex-wrap gap-2'} style={small ? { gridTemplateColumns: `repeat(${Math.min(SMALL_ROW, Math.max(3, buttons))}, minmax(0, 1fr))` } : undefined}>
            {!focus && <>{onChooseTarget && !army.inBattle && (
              <button type="button" className={btn} onClick={onChooseTarget}>
                <Crosshair className="h-4 w-4" aria-hidden /> {CHOOSE_TARGET}
              </button>
            )}
            {actions?.map((a) => {
              const Icon = ACTION_ICON[a];
              return (
                <button key={a} type="button" title={ACTION_TIP[a]} className={`${btn} ${picking === a ? 'bg-amber-500/25' : ''}`} aria-pressed={picking === undefined ? undefined : picking === a} onClick={() => onAction?.(a)}>
                  <Icon className="h-4 w-4" aria-hidden /> {ACTION_LABEL[a]}
                </button>
              );
            })}
            {army.path.length > 1 && (
              <button type="button" className={btn} onClick={onHalt} disabled={army.inBattle}>
                <Square className="h-4 w-4" aria-hidden /> {phone ? 'Halt' : HALT}
              </button>
            )}
            {canSplit && splitting !== army.id && (
              <button type="button" className={btn} onClick={() => setSplitting(army.id)} disabled={army.inBattle}>
                <Split className="h-4 w-4" aria-hidden /> {SPLIT}
              </button>
            )}
            {partners.map((p) => (
              <button key={p.id} type="button" title={mergeWith(unitsAtLeast(p))} className={btn} onClick={() => onMerge(p.id)}>
                <Merge className="h-4 w-4" aria-hidden /> {(phone ? mergeShort : mergeWith)(unitsAtLeast(p))}
              </button>
            ))}</>}
            {phone && !(small && army.hero) && hero}
          </div>}
          {order && !phone && <div className="mt-2">{hero}</div>}
        </>
      )}
    </>
  );
}

/** The selected army: what it is made of, where it is going, and what it can be told to do. */
export function ArmyCard({ onClose, ...body }: ArmyCardProps) {
  const close = (
    <button type="button" onClick={onClose} aria-label={DESELECT} className="wood-bar absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-sm hover:bg-wood-light">
      <X className="h-5 w-5" aria-hidden />
    </button>
  );
  return (
    <section aria-label={SELECTED_ARMY} className="wood-frame pointer-events-auto relative flex max-h-full min-h-0 w-[min(92vw,340px)] flex-col rounded-sm border border-amber-500/50 font-body text-amber-50 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
      {/* the card is never higher than the map; the way out of it stays in sight when the rest is drawn up */}
      {close}
      <div className="min-h-0 overflow-y-auto p-3"><ArmyCardBody {...body} trailing={<span className="w-9 shrink-0" aria-hidden />} /></div>
    </section>
  );
}
