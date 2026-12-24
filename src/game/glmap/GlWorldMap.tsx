// The world map drawn by the GPU: hands the scene to the renderer and turns mouse, keys and fingers into camera moves and clicks.
import { useEffect, useMemo, useRef, useState } from 'react';
import { TapTracker } from '../mobile/rules';
import type { ArmyMarker } from '../mapModel';
import { BoxHint, MapModes, MapTip, ZoomButtons } from '../map/MapChrome';
import { nationLabels, regionLabels } from '../map/nationLabels';
import type { DragPlan } from '../map/dragMarch';
import { LOOK_FILTER, onSettings, settings } from '../settings';
import type { Odds } from '../../sim';
import type { MapMode } from '../map/relations';
import { trackNeighbours } from '../map/routeOrders';
import { SEA_COLOR } from '../map/staticLayer';
import { nationCapitals as worldCapitals } from '../map/towns';
import type { WorldMapProps } from '../map/worldMapProps';
import { MapPointer } from '../ui/GuideRing';
import { MAP_LABEL, TRACK_TITLE } from '../screenText';
import { layoutOf } from '../../world/scenarios';
import { REGIONS } from '../../world/regions';
import type { World } from '../../world/world';
import { MapRenderer, type Hit, type Scene } from './renderer';

const NO_ARMIES: ArmyMarker[] = [];
const REGION_NAMES = REGIONS.map((r) => r.name.replace(/^The /, ''));
/** a mouse that moves less than this between press and release has clicked */
const CLICK_SLOP = 5;

// One renderer is kept and handed from screen to screen: building it takes about a second, showing it again nothing.
let spare: { map: MapRenderer; world: World; touch: boolean } | null = null;

/** losing the graphics this often within this time means they will be lost again: the SVG map takes over */
const LOSSES_MAX = 3, LOSSES_WITHIN_MS = 120000;
const losses: number[] = [];
function lostTooOften(): boolean {
  const now = Date.now();
  losses.push(now);
  while (now - losses[0] > LOSSES_WITHIN_MS) losses.shift();
  return losses.length >= LOSSES_MAX;
}

/** resolves when the page is in view: a browser gives no graphics to a hidden one */
const inView = (): Promise<void> =>
  document.visibilityState !== 'hidden'
    ? Promise.resolve()
    : new Promise((done) => {
        const on = () => {
          if (document.visibilityState === 'hidden') return;
          document.removeEventListener('visibilitychange', on);
          done();
        };
        document.addEventListener('visibilitychange', on);
      });

async function acquire(world: World, touch: boolean): Promise<MapRenderer> {
  if (spare && spare.world === world && spare.touch === touch) {
    const { map } = spare;
    spare = null;
    if (map.usable) return map;
  }
  await inView();
  try {
    return await MapRenderer.create(world, touch);
  } catch {
    // a picture that did not come, or graphics that were just being reset: once more, a little later
    await new Promise((r) => setTimeout(r, 1000));
    await inView();
    return MapRenderer.create(world, touch);
  }
}

function release(map: MapRenderer): void {
  map.stop();
  map.canvas.remove();
  if (!map.usable) return;
  map.onLost = () => {
    if (spare?.map === map) spare = null;
  };
  spare?.map.destroy();
  spare = { map, world: map.world, touch: map.touch };
}

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
/** A point of a province, near its town at x, y, where neither an army nor another province is hit; the town itself when there is none. Kept until the map is zoomed. */
let freeAt: { key: string; dx: number; dy: number } | null = null;
function freeLand(map: MapRenderer, province: number, x: number, y: number): [number, number] {
  const key = `${province}:${map.camera.s.toFixed(4)}`;
  if (freeAt?.key !== key) {
    const free = (dx: number, dy: number) => { const h = map.look(x + dx, y + dy); return h.province === province && !h.army && h.track === null; };
    // right and left first: the figures stand upwards from the town, its name lies under it
    let best: [number, number] = [0, 0];
    search: for (const r of [64, 50, 84, 38, 110]) for (const a of [0, 180, 20, 160, 40, 140, 60, 120, 90, -20, 200, -45, 225]) {
      const dx = r * Math.cos((a * Math.PI) / 180), dy = r * Math.sin((a * Math.PI) / 180);
      if (free(dx, dy) && free(dx + 10, dy) && free(dx - 10, dy) && free(dx, dy + 10) && free(dx, dy - 10)) { best = [dx, dy]; break search; }
    }
    freeAt = { key, dx: best[0], dy: best[1] };
  }
  return [x + freeAt!.dx, y + freeAt!.dy];
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName));

/** the way an army being dragged would take, over the map */
const ODDS_TONE: Record<Odds, string> = { free: 'text-[#b9d98a]', good: 'text-[#b9d98a]', even: 'text-[#ffd98a]', poor: 'text-[#ff9d8a]', unknown: 'text-amber-50/75' };

function DragLine({ plan, toPx }: { plan: DragPlan; toPx(p: [number, number]): [number, number] }) {
  const points = plan.line.map((p) => toPx(p).map((v) => v.toFixed(1)).join(',')).join(' '), [x, y] = toPx(plan.end), ok = plan.order !== null;
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
        <polyline points={points} fill="none" stroke="#2a1d12" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
        <polyline points={points} fill="none" stroke="#ffd35a" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={x} cy={y} r={11} fill={ok ? '#ffd35a' : '#c8402f'} stroke="#2a1d12" strokeWidth={3} />
        <circle cx={x} cy={y} r={3.5} fill="#2a1d12" />
      </svg>
      {plan.label && (
        <div role="status" className={`pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-sm border border-amber-500/50 px-2.5 py-1 font-body text-[15px] font-semibold text-amber-50 ${ok ? 'bg-[#14232e]' : 'bg-[#7a231d]'}`} style={{ left: x, top: y > 90 ? y - 52 : y + 22 }}>
          {plan.label}
          {plan.attack && <div className="text-center text-[#ff9d8a]">Attack without warning</div>}
          {plan.odds && <div className={`text-center ${ODDS_TONE[plan.odds.odds]}`}>{plan.odds.text}</div>}
        </div>
      )}
    </>
  );
}

export function GlWorldMap(props: WorldMapProps & { onFail(): void }) {
  const { world, owners, colors, player } = props, layout = layoutOf(props.map);
  const touch = props.touch === true;
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const [map, setMap] = useState<MapRenderer | null>(null);
  /** goes up when the graphics were lost: a new renderer is made */
  const [round, setRound] = useState(0);
  const [hover, setHover] = useState<(Hit & { x: number; y: number }) | null>(null);
  const [drag, setDrag] = useState<DragPlan | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ownBoxing, setOwnBoxing] = useState(false);
  const boxing = !!props.onBox && (props.boxing ?? ownBoxing);
  const box1 = useRef({ on: boxing, set: (_: boolean) => {} });
  box1.current = { on: boxing, set: props.onBoxing ?? setOwnBoxing };
  const [ownMode, setOwnMode] = useState<MapMode>('nations');
  const mode = props.mapMode ?? ownMode;

  useEffect(() => {
    let gone = false, mine: MapRenderer | null = null, observer: ResizeObserver | null = null;
    acquire(world, touch).then(
      (m) => {
        if (gone) return release(m);
        mine = m;
        m.onLost = () => {
          mine = null;
          setMap(null);
          m.canvas.remove();
          if (lostTooOften()) latest.current.onFail();
          else setRound((r) => r + 1);
        };
        const box = host.current!, { canvas } = m;
        canvas.className = 'absolute inset-0 block h-full w-full cursor-grab';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', MAP_LABEL);
        canvas.style.touchAction = 'none';
        box.append(canvas);
        const fit = () => {
          const r = box.getBoundingClientRect();
          m.resize(r.width, r.height);
        };
        observer = new ResizeObserver(fit);
        observer.observe(box);
        fit();
        m.start();
        setMap(m);
      },
      (e: unknown) => {
        console.warn('The map falls back to SVG:', e);
        if (!gone) latest.current.onFail();
      },
    );
    return () => {
      gone = true;
      observer?.disconnect();
      if (mine) release(mine);
      setMap(null);
    };
  }, [world, touch, round]);

  // ---- the scene ----
  const nameKey = (props.nationNames ?? layout.names).join('|');
  const names = useMemo(() => nameKey.split('|'), [nameKey]);
  const ownerKey = owners.join(',');
  const heldOwners = useMemo(() => owners, [ownerKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const capKey = props.nationCapitals?.join(',');
  const capitalOf = useMemo(() => props.nationCapitals ?? (props.map ? layout.capitals.map((c) => c ?? -1) : worldCapitals(world)), [world, layout, props.map, capKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const nationNames = useMemo(() => nationLabels(world, layout.nowhere < 0 ? heldOwners : heldOwners.map((o) => (o === layout.nowhere ? -1 : o)), names, capitalOf), [world, layout, heldOwners, names, capitalOf]);
  // the regions map names the regions instead
  const regions = mode === 'regions' && world.provinces.length === layout.regions.length;
  const regionNames = useMemo(() => (regions ? { labels: regionLabels(world, layout.regions as number[], REGION_NAMES), names: REGION_NAMES } : null), [world, layout, regions]);
  const labels = regionNames?.labels ?? nationNames;
  const capitals = useMemo(() => new Set(capitalOf.filter((_, n) => props.map === undefined || layout.sizes[n] > 0)), [capitalOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const orderFrom = props.armies?.find((a) => a.id === props.selectedArmy)?.orderFrom;
  const tracks = useMemo(() => (orderFrom === undefined || touch ? null : { from: orderFrom, to: trackNeighbours(world, orderFrom) }), [world, orderFrom, touch]);
  const scene: Scene = {
    owners: heldOwners, colors, player, sides: props.sides, mode, terrain: props.terrain, fogged: props.fogged, candidates: props.candidates, paved: props.paved,
    harbours: props.harbours, capitals, banners: props.banners, labels, names: regionNames?.names ?? names, marks: props.marks, flights: props.flights, signs: props.signs, armies: props.armies ?? NO_ARMIES, selectedArmy: props.selectedArmy ?? null,
    selectedNation: props.selectedNation, selectedProvince: props.selectedProvince, tracks, touch,
    map: props.map, ordering: drag !== null || orderFrom !== undefined,
  };
  // every render: the renderer compares part by part and does only what is needed
  useEffect(() => map?.update(scene));

  // ---- flights ----
  // a phone's sheet lies over the lower part of the map: what is flown to comes to the middle of what is left
  const covered = useRef(0);
  covered.current = props.covered ?? 0;
  const flyTo = (x: number, y: number, s: number, seconds: number) => map?.camera.flyTo(x, y + covered.current / 2 / s, s, seconds);
  /** the sheet that opens along with the flight has its height a moment later */
  const soon = (fly: () => void) => {
    const t = window.setTimeout(fly, touch ? 40 : 0);
    return () => window.clearTimeout(t);
  };
  const flyToNation = (nation: number) => {
    if (!map) return;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of world.provinces)
      if (owners[p.id] === nation)
        for (const poly of p.shape) for (const [x, y] of poly[0]) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
    if (x1 < x0) return;
    const { camera } = map;
    flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.min(0.6, (touch ? 0.85 : 0.52) * Math.min(camera.vw / (x1 - x0 + 1), (camera.vh - covered.current) / (y1 - y0 + 1))), calm() ? 0 : 0.9);
    map.wake();
  };
  useEffect(() => {
    if (props.focusPlayer !== undefined && player !== null) return soon(() => flyToNation(player));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, props.focusPlayer]);

  useEffect(() => {
    const place = props.place;
    if (!map || !place) return;
    if (place.country) return soon(() => flyToNation(owners[place.province]));
    const [x, y] = world.provinces[place.province].center;
    return soon(() => {
      flyTo(x, y, Math.max(map.camera.s, 0.4), calm() ? 0 : 0.9);
      map.wake();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, props.place]);

  useEffect(() => {
    const a = props.armies?.find((m) => m.id === props.selectedArmy);
    if (!map || props.focusArmy === undefined || !a) return;
    return soon(() => {
      flyTo(a.x, a.y, Math.max(map.camera.s, touch ? 0.4 : 0.3), calm() ? 0 : 0.7);
      map.wake();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, props.focusArmy]);

  // ---- mouse, fingers, keys ----
  useEffect(() => {
    if (!map) return;
    const { canvas, camera } = map, taps = new TapTracker(), down = new Map<number, [number, number]>();
    const off: (() => void)[] = [];
    const on = <E extends Event>(el: EventTarget, type: string, fn: (e: E) => void, options?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, options);
      off.push(() => el.removeEventListener(type, fn as EventListener, options));
    };
    const at = (e: MouseEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    let moved = 0, when = 0;
    /** the own army under the pointer when it went down, and what letting go now would do */
    let mates: number[] = []; // the others drawn as one with it: they go along
    let grabbed: number | null = null, plan: DragPlan | null = null;
    /** the corner a box was begun at, screen px */
    let corner: [number, number] | null = null;
    const letGo = () => {
      grabbed = plan = null;
      setDrag(null);
    };
    const point = (e: MouseEvent) => {
      const [x, y] = at(e), hit = map.look(x, y);
      map.setHover(hit.province, hit.track);
      canvas.style.cursor = box1.current.on ? 'crosshair' : hit.army || hit.track !== null ? 'pointer' : 'grab';
      setHover(hit.army || hit.province !== null ? { ...hit, x: e.clientX, y: e.clientY } : null);
    };
    const forget = () => {
      map.setHover(null, null);
      setHover(null);
    };
    const click = (x: number, y: number) => {
      const p = latest.current, hit = map.look(x, y);
      if (hit.army?.gathered) {
        // several armies on one spot of the screen: come so close that they part
        camera.flyTo(hit.army.x, hit.army.y, Math.max(camera.s * 2.2, 1 / 2.4), calm() ? 0 : 0.6);
        return map.wake();
      }
      // several at one place: all of them are chosen, and let go of with one more click
      if (hit.army?.stack && hit.army.side === 'self' && p.onBox && (hit.army.chosen || !p.armies?.some((a) => a.chosen))) return p.onBox(hit.army.chosen ? [] : hit.army.stack);
      if (hit.army) return p.onArmyClick?.(hit.army.id);
      if (hit.province !== null && latest.current.owners[hit.province] === layoutOf(p.map).nowhere) hit.province = null; // land outside the map is as good as sea
      if (hit.province === null && touch && p.onTapEmpty) return p.onTapEmpty();
      p.onSelect(hit.province);
    };
    /** the right button: where the chosen army is to go. A pile of armies counts as the place it stands at. */
    const aim = (x: number, y: number) => {
      const p = latest.current, { army, track, province } = map.look(x, y);
      if (army && !army.gathered && !army.stack) return p.onOrder?.({ army: army.id });
      if (track !== null) return p.onOrder?.({ track });
      if (province !== null && p.owners[province] !== layoutOf(p.map).nowhere) p.onOrder?.({ province });
    };
    on<MouseEvent>(canvas, 'contextmenu', (e) => {
      e.preventDefault();
      if (touch || (e as PointerEvent).pointerType === 'touch') return; // a finger held down is on its way to drag
      // ctrl and a click on a Mac: what the first button had begun is let go
      down.clear();
      taps.cancel();
      letGo();
      map.held = false;
      aim(...at(e));
    });

    on<PointerEvent>(canvas, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      down.set(e.pointerId, at(e));
      taps.down(e.pointerId, e.clientX, e.clientY);
      // a finger drags only the army already chosen, so that moving the map never moves an army
      const p = latest.current, army = down.size === 1 && p.onArmyDrag ? map.look(...at(e)).army : null;
      letGo();
      if (down.size > 1) {
        // a second finger: the map is moved after all
        corner = null;
        setBox(null);
      } else if (p.onBox && (box1.current.on || (e.shiftKey && e.pointerType === 'mouse'))) {
        corner = at(e);
        grabbed = null;
      } else if (army?.movable && (e.pointerType === 'mouse' || army.id === p.selectedArmy || army.chosen)) (grabbed = army.id), (mates = (army.stack ?? []).filter((id) => id !== army.id));
      camera.stop();
      moved = 0;
      when = e.timeStamp;
      map.held = true;
      map.wake();
    });
    on<PointerEvent>(canvas, 'pointermove', (e) => {
      const last = down.get(e.pointerId), now = at(e);
      if (!last) {
        if (e.pointerType !== 'touch') point(e);
        return;
      }
      taps.move(e.pointerId, e.clientX, e.clientY);
      const other = [...down].find(([id]) => id !== e.pointerId)?.[1];
      const dx = now[0] - last[0], dy = now[1] - last[1];
      if (other) {
        letGo();
        // two fingers: the map follows the point between them, and their distance is the zoom
        camera.dragBy(dx / 2, dy / 2, 1);
        const before = Math.hypot(last[0] - other[0], last[1] - other[1]), after = Math.hypot(now[0] - other[0], now[1] - other[1]);
        if (before > 0 && after > 0) camera.zoomBy(after / before, (now[0] + other[0]) / 2, (now[1] + other[1]) / 2, true);
      } else {
        moved += Math.abs(dx) + Math.abs(dy);
        if (corner) {
          setBox({ x: Math.min(corner[0], now[0]), y: Math.min(corner[1], now[1]), w: Math.abs(now[0] - corner[0]), h: Math.abs(now[1] - corner[1]) });
          forget();
          down.set(e.pointerId, now);
          return;
        }
        if (grabbed !== null) {
          if (moved > CLICK_SLOP) {
            plan = latest.current.onArmyDrag?.(grabbed, camera.toKm(...now), 1 / camera.s, map.look(...now).province) ?? null;
            canvas.style.cursor = plan?.order ? 'grabbing' : 'not-allowed';
            setDrag(plan);
            forget();
          }
          down.set(e.pointerId, now);
          return;
        }
        camera.dragBy(dx, dy, (e.timeStamp - when) / 1000);
        when = e.timeStamp;
        if (moved > CLICK_SLOP && e.pointerType === 'mouse') {
          canvas.style.cursor = 'grabbing';
          forget();
        }
      }
      down.set(e.pointerId, now);
      map.wake();
    });
    const lift = (e: PointerEvent, cancelled: boolean) => {
      if (!down.delete(e.pointerId)) return;
      if (corner) {
        const [ax, ay] = corner, [bx, by] = at(e);
        corner = null;
        setBox(null);
        map.held = false;
        taps.up(e.pointerId, e.clientX, e.clientY);
        if (cancelled || moved <= CLICK_SLOP) return;
        const inside = (latest.current.armies ?? []).filter((m) => {
          if (m.side !== 'self') return false;
          const [x, y] = camera.toPx(m.x, m.y);
          // the whole figure counts, from its feet to its head
          return x + 12 >= Math.min(ax, bx) && x - 12 <= Math.max(ax, bx) && y >= Math.min(ay, by) && y - 44 <= Math.max(ay, by);
        });
        // an empty box: it may be tried again at once
        if (inside.length) box1.current.set(false);
        latest.current.onBox?.(inside.map((m) => m.id));
        return;
      }
      const order = cancelled ? null : plan?.order;
      letGo();
      if (order) for (const army of [null, ...mates]) latest.current.onArmyDrop?.(army !== null && 'army' in order ? ({ ...order, army } as typeof order) : order);
      mates = [];
      map.held = down.size > 0;
      const tapped = taps.up(e.pointerId, e.clientX, e.clientY) && !cancelled;
      if (cancelled) taps.cancel();
      // held still before it was let go, or the last finger of a pinch: the map stays where it is
      if (e.timeStamp - when > 60 || down.size || tapped) camera.stop();
      if (e.pointerType === 'mouse') canvas.style.cursor = 'grab';
      if (tapped && (e.pointerType !== 'mouse' || moved <= CLICK_SLOP)) {
        // a finger on a big screen has no right button: with an army chosen it says where to go, except on an own army
        const p = latest.current, own = p.armies?.find((m) => m.id === map.look(...at(e)).army?.id)?.side === 'self';
        if (e.pointerType === 'touch' && !touch && p.selectedArmy != null && !own) aim(...at(e));
        else click(...at(e));
      }
      map.wake();
    };
    on<PointerEvent>(canvas, 'pointerup', (e) => lift(e, false));
    on<PointerEvent>(canvas, 'pointercancel', (e) => lift(e, true));
    on<PointerEvent>(canvas, 'lostpointercapture', (e) => lift(e, true));
    on(canvas, 'pointerleave', () => down.size || forget());
    on<WheelEvent>(
      canvas,
      'wheel',
      (e) => {
        e.preventDefault();
        const px = e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode ? 400 : 1);
        // a trackpad pinch arrives as small wheel steps with ctrl
        camera.zoomBy(Math.exp(-px * 0.0019 * (e.ctrlKey ? 5 : 1)), ...at(e));
        map.wake();
      },
      { passive: false },
    );

    const held = new Set<string>();
    const steer = () => {
      const is = (...codes: string[]) => Number(codes.some((c) => held.has(c)));
      map.keys = { right: is('KeyD', 'ArrowRight') - is('KeyA', 'ArrowLeft'), down: is('KeyS', 'ArrowDown') - is('KeyW', 'ArrowUp') };
      map.wake();
    };
    on<KeyboardEvent>(window, 'keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || typing(e.target)) return;
      if (e.key === 'Escape' && grabbed !== null) letGo();
      if (e.key === 'Escape' && box1.current.on) box1.current.set(false);
      if (/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
        // the arrows scroll a panel that has the focus; the letters are always the map's
        if (e.code.startsWith('Arrow') && e.target !== document.body && e.target !== canvas) return;
        held.add(e.code);
        steer();
      } else if (e.key === '+' || e.key === '-') {
        camera.zoomBy(e.key === '+' ? 1.6 : 1 / 1.6, camera.vw / 2, camera.vh / 2);
        map.wake();
      }
    });
    on<KeyboardEvent>(window, 'keyup', (e) => held.delete(e.code) && steer());
    on(window, 'blur', () => {
      held.clear();
      steer();
    });
    return () => {
      off.forEach((f) => f());
      held.clear();
      map.held = false;
      forget();
      letGo();
    };
  }, [map, touch]);

  // the player's settings: the look lies over the finished picture
  useEffect(() => {
    if (!map) return;
    const apply = () => {
      map.canvas.style.filter = LOOK_FILTER[settings().look];
      map.restyle();
    };
    apply();
    return onSettings(apply);
  }, [map]);

  const { camera } = map ?? {};
  const over = !touch && hover && map ? hover : null;
  const nation = over ? (over.army ? null : owners[over.province!]) : null;
  return (
    <div className="relative h-full w-full select-none overflow-hidden" style={{ background: SEA_COLOR }}>
      <div ref={host} className="absolute inset-0" />
      {box && <div className="pointer-events-none absolute border-2 border-amber-300 bg-amber-300/20" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
      {boxing && !box && <BoxHint touch={touch} onStop={() => box1.current.set(false)} />}
      {drag && camera && <DragLine plan={drag} toPx={(p) => camera.toPx(...p)} />}
      {props.guide && camera && (
        <MapPointer
          guide={props.guide}
          place={() => {
            const g = props.guide!, a = g.army === undefined ? undefined : props.armies?.find((m) => m.id === g.army);
            const km: [number, number] | undefined = a ? [a.x, a.y] : g.province === undefined ? undefined : world.provinces[g.province].center;
            if (!km) return null;
            const [x, y] = camera.toPx(...km);
            if (g.land) {
              const p = freeLand(map!, g.province!, x, y);
              return p[0] > 0 && p[1] > 0 && p[0] < camera.vw && p[1] < camera.vh ? p : null;
            }
            return x > 0 && y > 0 && x < camera.vw && y < camera.vh ? [x, a ? y - 16 : y] : null;
          }}
        />
      )}
      {over && over.army && <MapTip x={over.x} y={over.y} title={over.army.title} />}
      {over && nation !== null && (
        <MapTip x={over.x} y={over.y} title={names[nation]} name={world.provinces[over.province!].name} text={over.track !== null ? TRACK_TITLE : props.describe?.(over.province!)} />
      )}
      {props.sides && !touch && <MapModes mode={mode} onMode={props.onMapMode ?? setOwnMode} />}
      {!touch && (
        <ZoomButtons
          right={!props.sides}
          boxing={props.onBox && boxing}
          onBoxing={props.onBox && ((on) => box1.current.set(on))}
          onZoom={(f) => (camera?.zoomBy(f, camera.vw / 2, camera.vh / 2), map?.wake())}
          onReset={() => (camera?.showAll(calm() ? 0 : 0.6), map?.wake())}
        />
      )}
    </div>
  );
}
