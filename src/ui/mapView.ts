import type { ArmyId, ArmyView, NationView, ProvinceId, Terrain } from '../sim';
import { armyStance } from './diplomacyPanel';
const STANCE_WORD = { mine: '', enemy: ' (fiende)', ally: ' (allierad)', neutral: ' (fred)' } as const;
const STANCE_LABEL = { mine: ' (du)', enemy: ' (krig)', ally: ' (allierad)', neutral: '' } as const;
import { BUILDING_ICON } from './words';
import { polygonArea, reliefImage, scatter, wobblyEdge, wobblyOutline, type Point } from './terrainArt';

export interface Selection {
  army: ArmyId | null;
  province: ProvinceId | null;
}

export interface MapCallbacks {
  provinceClick(id: ProvinceId): void;
  armyClick(id: ArmyId): void;
}

export interface MapView {
  render(view: NationView, sel: Selection): void;
  /** Show the whole map. */
  fit(): void;
  /** Centre on a province, zoomed in to its surroundings. */
  focus(province: ProvinceId): void;
}

const NS = 'http://www.w3.org/2000/svg';
const TERRAIN_ICON: Record<Terrain, string> = { plain: '', forest: '♣ ', mountain: '▲ ', coast: '≈ ' };
export const TERRAIN_NAME: Record<Terrain, string> = { plain: 'Slätt', forest: 'Skog', mountain: 'Berg', coast: 'Kust' };

/** Province labels are hidden, and nation names shown, when a label would be smaller than this on screen. */
const MIN_LABEL_PX = 6.5;
const LABEL_KM = 7;
const ARMY_RADIUS_KM = 6.5;
const DRAG_PX = 4;

interface BorderEdge {
  a: ProvinceId;
  /** -1 for the coastline */
  b: ProvinceId;
  d: string;
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

export function createMapView(svg: SVGSVGElement, on: MapCallbacks): MapView {
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const layers = {
    base: el('g', { class: 'base' }),
    provinces: el('g', { class: 'provinces' }),
    relief: el('image', { class: 'relief', preserveAspectRatio: 'none' }),
    marks: el('g', { class: 'terrain-marks' }),
    borders: el('path', { class: 'nation-borders' }),
    ownBorder: el('path', { class: 'own-border' }),
    fog: el('path', { class: 'fog', fill: 'url(#fog-hatch)' }),
    selected: el('path', { class: 'selected-province' }),
    labels: el('g', { class: 'province-labels' }),
    nationLabels: el('g', { class: 'nation-labels' }),
    route: el('polyline', { class: 'route' }),
    armies: el('g', { class: 'armies' }),
  };
  const defs = el('defs');
  const hatch = el('pattern', { id: 'fog-hatch', width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
  hatch.appendChild(el('rect', { width: 5, height: 5, fill: 'rgba(244,239,228,0.5)' }));
  hatch.appendChild(el('line', { x1: 0, y1: 0, x2: 0, y2: 5, stroke: 'rgba(29,39,51,0.45)', 'stroke-width': 1.6 }));
  defs.appendChild(hatch);
  const seaGradient = el('radialGradient', { id: 'sea-depth', gradientUnits: 'userSpaceOnUse' });
  seaGradient.appendChild(el('stop', { offset: '0', 'stop-color': '#a8d3e6' }));
  seaGradient.appendChild(el('stop', { offset: '0.55', 'stop-color': '#86bcd8' }));
  seaGradient.appendChild(el('stop', { offset: '1', 'stop-color': '#5f9cc0' }));
  defs.appendChild(seaGradient);
  svg.appendChild(defs);
  for (const layer of Object.values(layers)) svg.appendChild(layer);

  let builtFor = '';
  let ownerKey = '';
  let fogKey = '';
  let provinceShapes: string[] = [];
  let mapW = 1, mapH = 1;
  let box = { x: 0, y: 0, w: 1, h: 1 };
  let provincePaths: SVGPathElement[] = [];
  let provinceLabels: SVGTextElement[] = [];
  let edges: BorderEdge[] = [];
  let last: NationView | null = null;
  const armyNodes = new Map<ArmyId, SVGGElement>();

  // ---- view box: zoom and pan ------------------------------------------------

  function applyBox(): void {
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
    const rect = svg.getBoundingClientRect();
    const pxPerKm = rect.width && rect.height ? Math.min(rect.width / box.w, rect.height / box.h) : 1;
    svg.classList.toggle('zoom-far', pxPerKm * LABEL_KM < MIN_LABEL_PX);
  }

  function clampBox(): void {
    const maxW = Math.max(mapW, (mapH * box.w) / box.h) * 1.08, minW = Math.min(mapW, 150);
    const aspect = box.h / box.w;
    box.w = Math.max(minW, Math.min(maxW, box.w));
    box.h = box.w * aspect;
    // wider than the map: keep it centred; otherwise allow at most a quarter screen of sea
    box.x = box.w >= mapW ? (mapW - box.w) / 2 : Math.max(-box.w * 0.25, Math.min(mapW - box.w * 0.75, box.x));
    box.y = box.h >= mapH ? (mapH - box.h) / 2 : Math.max(-box.h * 0.25, Math.min(mapH - box.h * 0.75, box.y));
  }

  function fit(): void {
    const pad = 20;
    const rect = svg.getBoundingClientRect();
    const aspect = rect.width && rect.height ? rect.height / rect.width : mapH / mapW;
    let w = mapW + pad * 2, h = w * aspect;
    if (h < mapH + pad * 2) {
      h = mapH + pad * 2;
      w = h / aspect;
    }
    box = { x: mapW / 2 - w / 2, y: mapH / 2 - h / 2, w, h };
    applyBox();
  }

  function focus(province: ProvinceId): void {
    const p = last?.provinces[province];
    if (!p) return;
    const rect = svg.getBoundingClientRect();
    const aspect = rect.width && rect.height ? rect.height / rect.width : mapH / mapW;
    const w = Math.min(mapW * 1.3, 420);
    box = { x: p.center[0] - w / 2, y: p.center[1] - (w * aspect) / 2, w, h: w * aspect };
    clampBox();
    applyBox();
  }

  function toMap(clientX: number, clientY: number): [number, number] {
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return [pt.x, pt.y];
  }

  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const [mx, my] = toMap(e.clientX, e.clientY);
      const factor = e.deltaY > 0 ? 1.2 : 1 / 1.2;
      const before = box.w;
      box.w *= factor;
      box.h *= factor;
      clampBox();
      const applied = box.w / before;
      box.x = mx - (mx - box.x) * applied;
      box.y = my - (my - box.y) * applied;
      clampBox();
      applyBox();
    },
    { passive: false },
  );

  let drag: { x: number; y: number; moved: boolean; target: Element | null } | null = null;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, moved: false, target: e.target as Element };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) <= DRAG_PX) return;
    drag.moved = true;
    svg.classList.add('dragging');
    const ctm = svg.getScreenCTM();
    const scale = ctm ? ctm.a : 1;
    box.x -= dx / scale;
    box.y -= dy / scale;
    drag.x = e.clientX;
    drag.y = e.clientY;
    clampBox();
    applyBox();
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const { moved, target } = drag;
    drag = null;
    svg.classList.remove('dragging');
    if (moved || !target) return;
    const armyNode = target.closest('[data-army]');
    if (armyNode) return on.armyClick(Number(armyNode.getAttribute('data-army')));
    const provinceNode = target.closest('[data-province]');
    if (provinceNode) on.provinceClick(Number(provinceNode.getAttribute('data-province')));
  });
  window.addEventListener('resize', applyBox);

  // ---- building the map once per game ----------------------------------------

  function build(view: NationView): void {
    mapW = view.width;
    mapH = view.height;
    layers.provinces.replaceChildren();
    layers.base.replaceChildren();
    layers.marks.replaceChildren();
    layers.labels.replaceChildren();
    layers.armies.replaceChildren();
    armyNodes.clear();
    ownerKey = '';
    fogKey = '';
    provinceShapes = [];

    seaGradient.setAttribute('cx', String(mapW / 2));
    seaGradient.setAttribute('cy', String(mapH / 2));
    seaGradient.setAttribute('r', String(Math.max(mapW, mapH) * 0.85));
    layers.base.appendChild(el('rect', { class: 'sea', x: -mapW, y: -mapH, width: mapW * 3, height: mapH * 3, fill: 'url(#sea-depth)' }));
    const outlines: Point[][] = [];
    let peaksLit = '', peaksDark = '', trees = '', treeLights = '';

    provincePaths = [];
    provinceLabels = [];
    const shared = new Map<string, BorderEdge>();
    for (const p of view.provinces) {
      const outline = wobblyOutline(p.polygon);
      outlines.push(outline);
      const d = 'M' + outline.map(([x, y]) => `${x},${y}`).join('L') + 'Z';
      provinceShapes.push(d);

      const area = polygonArea(p.polygon);
      if (p.terrain === 'mountain')
        for (const [x, y] of scatter(p.polygon, p.center, Math.max(3, Math.min(9, Math.round(area / 330))), p.id + 1, 17).sort((a, b) => a[1] - b[1])) {
          const r = 4.2 + ((x * 7 + y * 13) % 10) / 5;
          peaksLit += `M${x - r},${y}L${x},${y - r * 1.35}L${x + r * 0.18},${y}Z`;
          peaksDark += `M${x + r * 0.18},${y}L${x},${y - r * 1.35}L${x + r},${y}Z`;
        }
      if (p.terrain === 'forest')
        for (const [x, y] of scatter(p.polygon, p.center, Math.max(6, Math.min(22, Math.round(area / 130))), p.id + 1, 17)) {
          trees += `M${x - 1.9},${y}a1.9,1.9 0 1,0 3.8,0a1.9,1.9 0 1,0 -3.8,0`;
          treeLights += `M${x - 1.5},${y - 0.6}a0.9,0.9 0 1,0 1.8,0a0.9,0.9 0 1,0 -1.8,0`;
        }
      const path = el('path', { d, class: 'province', 'data-province': p.id });
      path.appendChild(el('title'));
      layers.provinces.appendChild(path);
      provincePaths.push(path);

      const label = el('text', { x: p.center[0], y: p.center[1] - 3, class: 'province-label', 'data-province': p.id });
      layers.labels.appendChild(label);
      provinceLabels.push(label);

      for (let i = 0; i < p.polygon.length; i++) {
        const [x1, y1] = p.polygon[i];
        const [x2, y2] = p.polygon[(i + 1) % p.polygon.length];
        if (x1 === x2 && y1 === y2) continue;
        const forward = x1 < x2 || (x1 === x2 && y1 < y2);
        const key = forward ? `${x1},${y1},${x2},${y2}` : `${x2},${y2},${x1},${y1}`;
        const known = shared.get(key);
        if (known) known.b = p.id;
        else shared.set(key, { a: p.id, b: -1, d: 'M' + wobblyEdge([x1, y1], [x2, y2]).map(([x, y]) => `${x},${y}`).join('L') });
      }
    }
    edges = [...shared.values()];

    // the land as one raised slab: shallow water around it and a shadow under its south-east side
    const land = provinceShapes.join('');
    layers.base.appendChild(el('path', { d: land, class: 'shallows wide' }));
    layers.base.appendChild(el('path', { d: land, class: 'shallows' }));
    layers.base.appendChild(el('path', { d: land, class: 'land-shadow', transform: 'translate(3.2,4.2)' }));
    layers.base.appendChild(el('path', { d: land, class: 'land-side', transform: 'translate(1.3,1.8)' }));

    layers.marks.appendChild(el('path', { d: trees, class: 'trees' }));
    layers.marks.appendChild(el('path', { d: treeLights, class: 'tree-lights' }));
    layers.marks.appendChild(el('path', { d: peaksDark, class: 'peaks-dark' }));
    layers.marks.appendChild(el('path', { d: peaksLit, class: 'peaks-lit' }));

    layers.relief.removeAttribute('href');
    try {
      const rugged: Record<Terrain, number> = { plain: 0.08, coast: 0, forest: 0.3, mountain: 1 };
      const relief = reliefImage({
        width: mapW,
        height: mapH,
        shapes: view.provinces.map((p) => ({ outline: outlines[p.id], rugged: rugged[p.terrain] })),
      });
      if (relief) {
        layers.relief.setAttribute('href', relief.url);
        for (const k of ['x', 'y'] as const) layers.relief.setAttribute(k, String(relief[k]));
        layers.relief.setAttribute('width', String(relief.w));
        layers.relief.setAttribute('height', String(relief.h));
      }
    } catch {
      // the map works without shading
    }
    fit();
  }

  // ---- things that change only when a province changes hands -----------------

  function paintOwnership(view: NationView): void {
    let borders = '', own = '';
    for (const e of edges) {
      const oa = view.provinces[e.a].owner;
      const ob = e.b === -1 ? -1 : view.provinces[e.b].owner;
      if (oa === ob) continue;
      borders += e.d;
      if (oa === view.me || ob === view.me) own += e.d;
    }
    layers.borders.setAttribute('d', borders);
    layers.ownBorder.setAttribute('d', own);

    for (const p of view.provinces) {
      const nation = view.nations[p.owner];
      const path = provincePaths[p.id];
      path.setAttribute('fill', nation ? nation.color : '#bbb');
      const capitalOf = view.nations.find((n) => n.alive && n.capital === p.id);
      provinceLabels[p.id].textContent =
        (capitalOf ? '★ ' : TERRAIN_ICON[p.terrain]) + p.name + (p.buildings.length ? ' ' + p.buildings.map((b) => BUILDING_ICON[b]).join('') : '');
      provinceLabels[p.id].classList.toggle('capital', !!capitalOf);
      path.querySelector('title')!.textContent =
        `${p.name} – ${nation ? nation.name : 'Ingen'} (${TERRAIN_NAME[p.terrain]})` + (capitalOf ? ' – huvudstad' : '');
    }

    layers.nationLabels.replaceChildren();
    for (const nation of view.nations) {
      if (!nation.alive) continue;
      let sx = 0, sy = 0, count = 0;
      for (const p of view.provinces)
        if (p.owner === nation.id) {
          sx += p.center[0];
          sy += p.center[1];
          count++;
        }
      if (!count) continue;
      const stance = armyStance(view, nation.id);
      const text = el('text', { x: sx / count, y: sy / count, class: 'nation-label ' + stance });
      text.textContent = nation.name + STANCE_LABEL[stance];
      // sized to fit inside the nation's land
      const fit = (Math.sqrt(count) * 55) / (text.textContent.length * 0.58);
      text.style.fontSize = Math.max(9, Math.min(22, fit)).toFixed(1) + 'px';
      layers.nationLabels.appendChild(text);
    }
  }

  // ---- armies ----------------------------------------------------------------

  function armyPosition(view: NationView, army: ArmyView, slot: number, slots: number): [number, number] {
    const from = view.provinces[army.at];
    if (army.path.length) {
      const to = view.provinces[army.path[0]];
      const road = from.neighbors.find((e) => e.to === to.id);
      const t = road ? Math.min(1, army.progressM / (road.km * 1000)) : 0;
      return [from.center[0] + (to.center[0] - from.center[0]) * t, from.center[1] + (to.center[1] - from.center[1]) * t];
    }
    const spread = ARMY_RADIUS_KM * 2.3;
    return [from.center[0] + (slot - (slots - 1) / 2) * spread, from.center[1] + 9];
  }

  function paintArmies(view: NationView, sel: Selection): Map<ArmyId, [number, number]> {
    const standing = new Map<ProvinceId, ArmyView[]>();
    for (const a of view.armies)
      if (!a.path.length) {
        const list = standing.get(a.at);
        if (list) list.push(a);
        else standing.set(a.at, [a]);
      }
    const positions = new Map<ArmyId, [number, number]>();
    const seen = new Set<ArmyId>();
    for (const army of view.armies) {
      seen.add(army.id);
      let node = armyNodes.get(army.id);
      if (!node) {
        node = el('g', { 'data-army': army.id });
        node.appendChild(el('circle', { r: ARMY_RADIUS_KM }));
        node.appendChild(el('text', { y: 0.5 }));
        node.appendChild(el('title'));
        layers.armies.appendChild(node);
        armyNodes.set(army.id, node);
      }
      const group = standing.get(army.at);
      const slot = army.path.length || !group ? 0 : group.indexOf(army);
      const pos = armyPosition(view, army, slot, army.path.length || !group ? 1 : group.length);
      positions.set(army.id, pos);
      const owner = view.nations[army.owner];
      node.setAttribute('transform', `translate(${pos[0].toFixed(1)},${pos[1].toFixed(1)})`);
      node.setAttribute(
        'class',
        'army' +
          ' ' + armyStance(view, army.owner) +
          (army.inBattle ? ' battle' : '') +
          (sel.army === army.id ? ' selected' : ''),
      );
      (node.firstChild as SVGCircleElement).setAttribute('fill', owner ? owner.color : '#888');
      node.children[1].textContent = String(army.units);
      node.children[2].textContent =
        `${army.owner === view.me ? 'Din armé' : 'Armé från ' + (owner ? owner.name : '?') + STANCE_WORD[armyStance(view, army.owner)]}: ${army.units} enheter` +
        (army.inBattle ? ' – i strid' : '');
    }
    for (const [id, node] of armyNodes)
      if (!seen.has(id)) {
        node.remove();
        armyNodes.delete(id);
      }
    return positions;
  }

  // ---- public ----------------------------------------------------------------

  function render(view: NationView, sel: Selection): void {
    last = view;
    const signature = `${view.width}x${view.height}:${view.provinces.length}:${view.provinces[0]?.name}:${view.me}`;
    if (signature !== builtFor) {
      builtFor = signature;
      build(view);
    }
    const key = view.provinces.map((p) => p.owner + p.buildings.map((b) => b[0] + b[1]).join('')).join(',') + '|' + view.nations.map((n) => (n.alive ? n.capital + (n.relation ?? '') : 'x')).join(',');
    if (key !== ownerKey) {
      ownerKey = key;
      paintOwnership(view);
    }
    const hidden = view.provinces.filter((p) => !p.visible).map((p) => p.id);
    if (hidden.join(',') !== fogKey) {
      fogKey = hidden.join(',');
      layers.fog.setAttribute('d', hidden.map((id) => provinceShapes[id]).join(''));
    }

    layers.selected.setAttribute('d', sel.province === null ? '' : (provinceShapes[sel.province] ?? ''));

    const positions = paintArmies(view, sel);
    const army = sel.army === null ? undefined : view.armies.find((a) => a.id === sel.army);
    const start = army ? positions.get(army.id) : undefined;
    layers.route.setAttribute(
      'points',
      army && start && army.path.length
        ? [start, ...army.path.map((id) => view.provinces[id].center)].map(([x, y]) => `${x},${y}`).join(' ')
        : '',
    );
  }

  return { render, fit, focus };
}
