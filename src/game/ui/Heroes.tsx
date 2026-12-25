// Heroes on the screen: who is with an army or a province and who can be sent there, and all fourteen in one list.
import { hasHeroes } from '../../world/eras';
import { eraOf } from '../../world/scenarios';
import { inTime } from '../realTime';
import { ChevronRight, UserRound, X } from 'lucide-react';
import { InfoDot } from './InfoDot';
import { useRef, useState } from 'react';
import { useRoom } from '../mobile/room';
import { ARMY_HEROES, HERO_IDS, heroesOut, HEROES_MOST, isAway, PROVINCE_HEROES, STEPS_PER_DAY, STEPS_PER_HOUR, type HeroId, type HeroPost, type NationView, type Order } from '../../sim';
import { DAYS_HERO_AWAY, HERO_TRAVEL_STEPS } from '../../sim/balance';
import { heroSprite, Sprite } from '../art/sprites';
import { HERO_BONUS, HERO_NAME } from '../words';
import { OpensHero } from './HeroCard';

const HEROES = 'Heroes';
const TRAVEL_HOURS = HERO_TRAVEL_STEPS / STEPS_PER_HOUR;

const hoursTo = (view: NationView, tick: number): number => (tick - view.tick) / STEPS_PER_HOUR;
const daysTo = (view: NationView, tick: number): number => Math.max(1, Math.ceil((tick - view.tick) / STEPS_PER_DAY));

/** "with your army in Kiruna, there in 5 h", "in Kiruna", "away for 3 more days" */
function whereIs(view: NationView, post: HeroPost): string {
  if (isAway(post)) return `Away for ${daysTo(view, post.ready)} more ${daysTo(view, post.ready) === 1 ? 'day' : 'days'}`;
  const army = post.army !== undefined ? view.armies.find((a) => a.id === post.army) : undefined;
  const place = view.provinces[army ? army.at : (post.province ?? 0)]?.name ?? '';
  const where = army?.composition?.hero || post.alone ? `Alone at ${place}` : post.army !== undefined ? `With your army at ${place}` : `In ${place}`;
  return post.ready > view.tick ? `${where}, there in ${inTime(hoursTo(view, post.ready))}` : where;
}

function Portrait({ hero, size }: { hero: HeroId; size: number }) {
  return (
    <span className="flex shrink-0 items-end justify-center overflow-hidden rounded-md border border-brass/60 bg-ink/10" style={{ width: size, height: size }}>
      <Sprite name={heroSprite(hero)} size={size - 4} />
    </span>
  );
}

/** Whose hero stands with an army that is not the player's: only the name. */
export function HeroHere({ hero }: { hero: HeroId }) {
  return (
    <div className="flex items-center gap-2 text-[14px]">
      <OpensHero hero={hero}><Portrait hero={hero} size={40} /></OpensHero>
      <span className="leading-tight"><b>{HERO_NAME[hero]}</b><span className="block opacity-80">{HERO_BONUS[hero]}</span></span>
    </div>
  );
}

/** The hero with one of the player's armies or provinces, or the choice of one to send. */
export function HeroSpot({ view, target, order, onOpen, dark = false, tile = false, small: low = false }: { /** a lower tile */ small?: boolean; /** the list of heroes is opened */ onOpen?(): void; view: NationView; target: { army: number } | { province: number }; order(o: Order): unknown; dark?: boolean; /** a small square among the army's other buttons, on a phone; opened, or with a hero, it takes the whole row */ tile?: boolean }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useRoom(open, box);
  if (!hasHeroes(eraOf(view.map))) return null;
  const { posts, slots } = view.heroes;
  const here = posts.find((p) => ('army' in target ? p.army === target.army : p.province === target.province));
  const btn = `flex min-h-9 items-center justify-center gap-1.5 rounded-sm border px-3 font-display text-[14px] font-semibold ${dark ? 'border-amber-500/40 text-amber-50 hover:bg-wood-light' : 'border-ink/40 hover:bg-ink/10'}`;
  const small = tile ? 'h-12 w-14 rounded-sm border border-amber-500/40 font-body text-[13px] font-semibold leading-tight text-amber-50 hover:bg-wood-light' : btn;
  const withArmy = here?.army !== undefined ? view.armies.find((a) => a.id === here.army) : undefined;
  // it can step out of a town, or of troops that stand still
  const mayLeave = !!here && here.ready <= view.tick && !here.alone && (withArmy ? !withArmy.path.length && !withArmy.inBattle && !withArmy.composition?.hero : true);
  if (here)
    return (
      <div className={`${tile ? 'col-span-full ' : ''}flex items-center gap-2.5 rounded-sm border px-2 py-1.5 font-body ${dark ? 'border-amber-500/40 bg-black/25' : 'border-ink/20 bg-parchment-light/60'}`}>
        <OpensHero hero={here.hero}><Portrait hero={here.hero} size={tile ? 42 : 52} /></OpensHero>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[16px] font-bold">{HERO_NAME[here.hero]}</div>
          <div className="copy text-[13px] opacity-80">{here.ready > view.tick ? `There in ${inTime(hoursTo(view, here.ready))}` : HERO_BONUS[here.hero]}</div>
        </div>
        <div className={`flex shrink-0 gap-1 ${tile ? '' : 'flex-col'}`}>
          {mayLeave && <button type="button" className={small} title="The hero marches and fights as a troop of one" onClick={() => order({ type: 'hero', nation: view.me, hero: here.hero, alone: true })}>Go alone</button>}
          <button type="button" className={small} onClick={() => order({ type: 'hero', nation: view.me, hero: here.hero })}>Call home</button>
        </div>
      </div>
    );
  const free = heroesOut(posts) < slots;
  if (!open)
    return (
      <button type="button" className={tile ? `flex ${low ? 'h-11 gap-0.5 text-[12px]' : 'h-[50px] gap-1 text-[13px]'} flex-col items-center justify-center rounded-sm border border-amber-500/40 font-body font-semibold leading-none text-amber-50 hover:bg-wood-light` : `${btn} w-full`} onClick={() => { onOpen?.(); setOpen(true); }}>
        <UserRound className="h-4 w-4" aria-hidden /> {tile ? 'Hero' : 'Send a hero'}
      </button>
    );
  return (
    <div ref={box} className={`${tile ? 'col-span-full ' : ''}rounded-sm border px-2 py-1.5 font-body ${dark ? 'border-amber-500/40 bg-black/25' : 'border-ink/20 bg-parchment-light/60'}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="copy text-[13px] opacity-80">{free ? `Choose a hero. It takes ${inTime(TRAVEL_HOURS)} to get here. The picture tells who it is.` : `You have ${slots} out, as many as you may. You can move one here, or call one home first.`}</p>
        <button type="button" aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center" onClick={() => setOpen(false)}><X className="h-4 w-4" aria-hidden /></button>
      </div>
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {('army' in target ? ARMY_HEROES : HERO_IDS).map((hero) => {
          const alone = 'province' in target && !PROVINCE_HEROES.includes(hero);
          const post = posts.find((p) => p.hero === hero), away = !!post && isAway(post);
          return (
            <li key={hero} className="flex items-center gap-1">
              <OpensHero hero={hero}><Portrait hero={hero} size={48} /></OpensHero>
              <button
                type="button"
                disabled={away || (!post && !free)}
                className={`flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-sm px-1.5 py-1 text-left disabled:opacity-45 ${dark ? 'hover:bg-wood-light' : 'hover:bg-ink/10'}`}
                onClick={() => {
                  setOpen(false);
                  order({ type: 'hero', nation: view.me, hero, ...target, ...(alone ? { alone: true as const } : {}) });
                }}
              >
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[15px] font-bold">{HERO_NAME[hero]}</span>
                  <span className="copy block text-[13px] opacity-85">{HERO_BONUS[hero]}</span>
                  {alone && <span className="block text-[12px] font-semibold">Comes alone, and marches where you send it</span>}
                  {post && <span className="block text-[12px] italic opacity-75">{whereIs(view, post)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** All heroes: how many may be out, who is, and what each is good at. */
export function HeroesBody({ view, order }: { view: NationView; order?(o: Order): unknown }) {
  const { posts, slots } = view.heroes;
  const list = (title: string, note: string, ids: readonly HeroId[]) => (
    <section className="space-y-1.5">
      <h3 className="border-b border-ink/25 pb-1 font-display text-[15px] font-semibold tracking-wide text-ink/85">{title}</h3>
      <p className="copy text-[14px] text-ink/75">{note}</p>
      <ul className="divide-y divide-ink/10">
        {ids.map((hero) => {
          const post = posts.find((p) => p.hero === hero);
          return (
            <li key={hero} className={`flex items-center gap-2.5 py-1.5 ${post && !isAway(post) ? 'bg-lit' : ''}`}>
              <OpensHero hero={hero} className="flex min-w-0 !shrink flex-1 items-center gap-2.5 hover:bg-ink/10">
                <Portrait hero={hero} size={44} />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[16px] font-bold">{HERO_NAME[hero]}</span>
                  <span className="copy block text-[14px] text-ink/80">{HERO_BONUS[hero]}</span>
                  {post && <span className="block text-[13px] font-semibold text-brass">{whereIs(view, post)}</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-ink/60" aria-hidden />
              </OpensHero>
              {post && !isAway(post) && order && (
                <button type="button" className="min-h-9 shrink-0 rounded-sm border border-ink/40 px-2 text-[14px] font-semibold hover:bg-ink/10" onClick={() => order({ type: 'hero', nation: view.me, hero })}>Call home</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
  return (
    <div className="space-y-3 font-body text-ink">
      <div className="rounded-sm border border-ink/20 bg-parchment-light/60 px-3 py-2 text-[15px]">
        <b>Heroes: {heroesOut(posts)} of {slots} out.</b>{' '}
        {slots < HEROES_MOST ? `Hold ${slots === 1 ? 'a whole region' : 'two whole regions'} and you may have ${slots + 1}. ` : ''}
        A hero lost with an army or a province is back after {DAYS_HERO_AWAY} days.
      </div>
      <p className="copy px-1 text-[14px] text-ink/80">A hero can also go alone: it marches, fights and takes towns as a small, strong troop of its own. Merge it with an army to join it. Choose a hero to read who it is.</p>
      {list('With an army or a fleet', 'Choose one of your armies and send a hero to it.', ARMY_HEROES)}
      {list('In a province', 'Choose one of your provinces and send a hero to it.', PROVINCE_HEROES)}
    </div>
  );
}

/** The button in the top bar; a dot says that another hero may be sent. */
export function HeroesButton({ view, open, onClick }: { view: NationView; open: boolean; onClick(): void }) {
  const free = view.heroes.slots - heroesOut(view.heroes.posts), label = free > 0 ? `${HEROES}: you can send ${free} more` : HEROES;
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={open} className={`relative flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light ${open ? 'text-amber-400' : 'text-amber-100/90'}`}>
      <UserRound className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>{HEROES}</span>
      {free > 0 && <span className="bar-badge absolute right-2 top-2 h-2.5 w-2.5 rounded-full border border-wood-dark bg-amber-400" aria-hidden />}
    </button>
  );
}

/** The list in its desktop frame. */
export function HeroesPanel({ view, order, onClose }: { view: NationView; order(o: Order): unknown; onClose(): void }) {
  return (
    <aside aria-label={HEROES} className="sized absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] flex-col p-2 sm:p-3">
      <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
          <header className="flex items-center gap-3 border-b border-ink/20 px-4 py-3">
            <h2 className="min-w-0 flex-1 font-display text-[26px] font-bold leading-[1.05] tracking-wide">{HEROES}<InfoDot about="heroes" /></h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3"><HeroesBody view={view} order={order} /></div>
        </div>
      </div>
    </aside>
  );
}
