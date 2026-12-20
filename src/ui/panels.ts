import { BUILDING_HELP, BUILDING_ICON, BUILDING_NAME, STOCK_ICON, STOCK_NAME, TREATY_NAME, UNIT_NAME } from './words';
import { SPEEDS, type Speed } from '../app/loop';
import {
  BUILDING_COST, BUILDINGS, canAfford, dailyYield, STEPS_PER_DAY, STEPS_PER_HOUR, STOCK_KEYS, UNIT_COST, UNIT_NEEDS, UNIT_TYPES,
  type ArmyId, type ArmyView, type Building, type GameEvent, type NationId, type NationView, type ProposalKind, type ProvinceId, type Stock,
  type Trade, type UnitType,
} from '../sim';
import { TERRAIN_NAME, type Selection } from './mapView';
import { actionsFor, attitude, diplomacyKey, proposalText, type DiplomacyAction } from './diplomacyPanel';
import { RELATION_NAME } from './words';

export interface PanelCallbacks {
  speed(s: Speed): void;
  newGame(): void;
  selectArmy(army: ArmyId): void;
  split(army: ArmyId, units: number): void;
  merge(army: ArmyId, into: ArmyId): void;
  halt(army: ArmyId): void;
  build(province: ProvinceId, building: Building): void;
  recruit(province: ProvinceId, unit: UnitType): void;
  declareWar(target: NationId): void;
  propose(target: NationId, kind: ProposalKind, trade?: Trade): void;
  respond(proposal: number, accept: boolean): void;
  cancelTreaty(target: NationId): void;
}

/** A price in words: "40 virke, 60 pengar". */
export function costText(cost: Partial<Stock>): string {
  return STOCK_KEYS.filter((k) => cost[k]).map((k) => `${cost[k]} ${STOCK_NAME[k]}`).join(', ');
}

function unitsText(army: ArmyView): string {
  return UNIT_TYPES.filter((t) => army.composition[t] > 0).map((t) => `${army.composition[t]} ${UNIT_NAME[t]}`).join(', ');
}

export interface Panels {
  render(view: NationView, sel: Selection, speed: Speed): void;
  /** Show a short message above the log for three seconds. */
  notice(text: string): void;
}

const SPEED_LABEL: Record<Speed, string> = { 0: 'Paus', 1: '1×', 10: '10×', 60: '60×', 600: '600×', 3600: '3600×', 7200: '7200×', 14400: '14 400×', 20000: '20 000×', 28800: '28 800×' };
const LOG_LINES = 30;

export function formatDate(tick: number): string {
  const day = Math.floor(tick / STEPS_PER_DAY) + 1;
  const minutes = (tick % STEPS_PER_DAY) * 10;
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `Dag ${day}, ${hh}:${mm}`;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Hours of marching left for an army on its planned route. */
export function hoursLeft(view: NationView, army: ArmyView): number {
  let metres = -army.progressM;
  let from = army.at;
  for (const to of army.path) {
    const road = view.provinces[from].neighbors.find((e) => e.to === to);
    metres += (road ? road.km : 0) * 1000;
    from = to;
  }
  return Math.max(1, Math.ceil(metres / Math.max(1, army.speedM) / STEPS_PER_HOUR));
}

export function describeEvent(view: NationView, e: GameEvent): string | null {
  const nation = (id: number) => (id === view.me ? 'du' : (view.nations[id]?.name ?? 'okänd nation'));
  const province = (id: number) => view.provinces[id]?.name ?? 'okänd provins';
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  switch (e.type) {
    case 'arrived':
      return e.nation === view.me ? `Din armé kom fram till ${province(e.province)}.` : null;
    case 'battle':
      return `Strid i ${province(e.province)} mellan ${e.nations.map(nation).join(' och ')}.`;
    case 'armyDestroyed':
      return e.nation === view.me
        ? `Din armé förintades vid ${province(e.province)}.`
        : `En armé från ${nation(e.nation)} förintades vid ${province(e.province)}.`;
    case 'conquered':
      return `${cap(nation(e.nation))} erövrade ${province(e.province)} från ${e.from === view.me ? 'dig' : nation(e.from)}.`;
    case 'built':
      return `${cap(BUILDING_NAME[e.building])} färdig i ${province(e.province)}.`;
    case 'recruited':
      return `Ny enhet (${UNIT_NAME[e.unit]}) i ${province(e.province)}.`;
    case 'starving':
      return e.nation === view.me
        ? `Maten är slut! ${e.deserted} ${e.deserted === 1 ? 'enhet deserterade' : 'enheter deserterade'}, och moralen sjunker i hela landet.`
        : null;
    case 'uprising':
      return e.nation === view.me
        ? `Uppror i ${province(e.province)}: ingen produktion i dag, och bygge och rekrytering avbröts.`
        : `Uppror i ${province(e.province)}.`;
    case 'eliminated':
      return e.nation === view.me ? 'Du är utslagen.' : `${cap(nation(e.nation))} är utslaget.`;
    case 'victory': {
      const together = e.allies.length ? ` tillsammans med ${e.allies.map(nation).join(' och ')}` : '';
      if (e.nation === view.me) return `Du har vunnit${together}!`;
      if (e.allies.includes(view.me)) return `Du har vunnit tillsammans med ${nation(e.nation)}!`;
      return `${cap(nation(e.nation))} har vunnit${together}.`;
    }
    case 'warDeclared':
      return `${cap(nation(e.nation))} förklarade krig mot ${e.target === view.me ? 'dig' : nation(e.target)}.`;
    case 'treatyBroken':
      return `${cap(nation(e.nation))} sade upp ${TREATY_NAME[e.kind]} med ${e.target === view.me ? 'dig' : nation(e.target)}.`;
    case 'proposed':
      return e.target === view.me ? `${cap(nation(e.nation))} föreslår ${TREATY_NAME[e.kind]}.` : null;
    case 'rejected':
      return e.target === view.me ? `${cap(nation(e.nation))} avböjde ditt förslag om ${TREATY_NAME[e.kind]}.` : null;
    case 'treaty':
      if (e.kind === 'trade') return e.target === view.me ? `${cap(nation(e.nation))} tackade ja till din handel.` : 'Handeln är klar.';
      return `${cap(nation(e.nation))} och ${nation(e.target)} har slutit ${TREATY_NAME[e.kind]}.`;
  }
}

/** Changes exactly when the side panel has to be rebuilt. Marching progress alone does not count. */
export function sidePanelKey(view: NationView, sel: Selection): string {
  const me = view.nations[view.me];
  const army = sel.army === null ? undefined : view.armies.find((a) => a.id === sel.army);
  const province = sel.province === null ? undefined : view.provinces[sel.province];
  const brief = (a: ArmyView) => [a.id, a.owner, a.units, a.at, Math.min(a.path.length, 2), a.inBattle];
  return JSON.stringify([
    sel,
    army && brief(army),
    province && [province.owner, province.morale, province.visible, province.buildings, province.construction, province.recruiting],
    province && province.owner === view.me && view.stock,
    province && view.armies.filter((a) => a.at === province.id).map(brief),
    army && view.armies.filter((a) => a.at === army.at && a.owner === view.me).map(brief),
    view.nations.map((n) => (n.alive ? n.capital : -1)),
    me?.alive,
    view.winner,
  ]);
}

export function createPanels(root: HTMLElement, on: PanelCallbacks): Panels {
  // ---- top bar ---------------------------------------------------------------
  const top = h('header', 'topbar');
  top.appendChild(h('strong', 'brand', 'Frontlinje'));
  const date = h('span', 'date');
  top.appendChild(date);
  const speeds = h('div', 'speeds');
  const speedButtons = new Map<Speed, HTMLButtonElement>();
  for (const s of SPEEDS) {
    const b = h('button', '', SPEED_LABEL[s]);
    b.type = 'button';
    b.title = s === 0 ? 'Pausa (mellanslag)' : `Speltiden går ${s} gånger snabbare än verklig tid`;
    b.addEventListener('click', () => {
      b.blur(); // keep the space bar free for pause
      on.speed(s);
    });
    speeds.appendChild(b);
    speedButtons.set(s, b);
  }
  top.appendChild(speeds);
  const stockBar = h('div', 'stock');
  const stockCells = new Map<string, HTMLElement>();
  for (const k of STOCK_KEYS) {
    const cell = h('span', 'stock-cell');
    stockBar.appendChild(cell);
    stockCells.set(k, cell);
  }
  const diplomacyButton = h('button', 'diplomacy-button', 'Diplomati');
  diplomacyButton.type = 'button';
  diplomacyButton.title = 'Krig, fred, allianser och handel med andra nationer';
  diplomacyButton.addEventListener('click', () => {
    diplomacyButton.blur(); // keep the space bar free for pause
    diplomacyOpen = !diplomacyOpen;
    tradeWith = null;
    sideKey = '';
    if (lastView && lastSel) render(lastView, lastSel, lastSpeed);
  });
  top.appendChild(diplomacyButton);
  const status = h('span', 'status');
  top.appendChild(status);
  const score = h('span', 'score');
  top.appendChild(score);
  const fresh = h('button', 'new-game', 'Nytt spel');
  fresh.type = 'button';
  fresh.addEventListener('click', () => on.newGame());
  top.appendChild(fresh);

  // ---- side panel, notice and log ----------------------------------------------
  const side = h('aside', 'side');
  const notice = h('div', 'notice');
  const log = h('ol', 'log');
  root.append(top, stockBar, side, notice, log);

  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let sideKey = '';
  /** the side panel shows diplomacy instead of the selection until something is selected on the map */
  let diplomacyOpen = false;
  let diplomacySel = '';
  let tradeWith: NationId | null = null;
  let lastView: NationView | null = null;
  let lastSel: Selection | null = null;
  let lastSpeed: Speed = 0;
  let stateValue: HTMLElement | null = null;
  let logKey = '\u0000';

  function button(text: string, onClick: () => void): HTMLButtonElement {
    const b = h('button', '', text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function row(label: string, value: string): HTMLElement {
    const r = h('div', 'row');
    r.append(h('span', 'label', label), h('span', 'value', value));
    return r;
  }

  function armyState(view: NationView, army: ArmyView): string {
    const here = view.provinces[army.at].name;
    if (army.inBattle) return `I strid vid ${here}`;
    if (!army.path.length) return `Står i ${here}`;
    const goal = view.provinces[army.path[army.path.length - 1]].name;
    return army.owner === view.me ? `På väg till ${goal}, framme om ${hoursLeft(view, army)} h` : `På marsch från ${here}`;
  }

  function renderDiplomacy(view: NationView): void {
    side.appendChild(h('h2', '', 'Diplomati'));
    const me = view.nations[view.me];
    const incoming = view.proposals.filter((p) => p.to === view.me && !p.rejected);
    if (incoming.length) {
      side.appendChild(h('h3', '', 'Förslag till dig'));
      for (const p of incoming) {
        const line = h('div', 'proposal');
        line.appendChild(h('span', '', proposalText(view, p) + ' Gäller till ' + formatDate(p.expires) + '.'));
        const box = h('span', 'yes-no');
        box.append(button('Ja', () => on.respond(p.id, true)), button('Nej', () => on.respond(p.id, false)));
        line.appendChild(box);
        side.appendChild(line);
      }
    }
    side.appendChild(h('h3', '', 'Nationer'));
    const rank = { war: 0, alliance: 1, passage: 2, peace: 3 } as const;
    const others = view.nations
      .filter((n) => n.alive && n.id !== view.me)
      .sort((a, b) => rank[a.relation ?? 'peace'] - rank[b.relation ?? 'peace'] || b.provinces - a.provinces || a.id - b.id);
    if (!others.length) side.appendChild(h('p', 'hint', 'Inga andra nationer finns kvar.'));
    for (const n of others) {
      const card = h('div', 'nation-card ' + (n.relation ?? ''));
      const head = h('div', 'nation-head');
      const sw = h('span', 'symbol swatch');
      sw.style.background = n.color;
      head.append(sw, h('strong', '', n.name));
      card.appendChild(head);
      const wars = n.atWarWith.map((id) => (id === view.me ? 'dig' : view.nations[id].name));
      card.appendChild(
        h('div', 'nation-facts',
          `${RELATION_NAME[n.relation ?? 'peace']} · ${n.provinces} provinser · ${attitude(n.opinionOfMe)} mot dig` +
            (wars.length ? ' · i krig med ' + wars.join(', ') : '')),
      );
      if (me?.alive && view.winner === null) {
        const box = h('div', 'nation-actions');
        for (const a of actionsFor(view, n.id)) {
          const b = button(a.label, () => act(view, n.id, a.action));
          b.title = a.disabled ?? a.help;
          b.disabled = a.disabled !== null;
          if (a.action === 'declareWar') b.classList.add('danger');
          box.appendChild(b);
        }
        card.appendChild(box);
        if (tradeWith === n.id) card.appendChild(tradeForm(view, n.id));
      }
      side.appendChild(card);
    }
  }

  function act(view: NationView, target: NationId, action: DiplomacyAction): void {
    const name = view.nations[target].name;
    if (action === 'trade') {
      tradeWith = tradeWith === target ? null : target;
      sideKey = '';
      if (lastSel) render(view, lastSel, lastSpeed);
    } else if (action === 'declareWar') {
      if (window.confirm(`Förklara krig mot ${name}? Kriget börjar direkt.`)) on.declareWar(target);
    } else if (action === 'cancelTreaty') {
      if (window.confirm(`Säga upp avtalet med ${name}? Era arméer i varandras land går hem.`)) on.cancelTreaty(target);
    } else on.propose(target, action);
  }

  function tradeForm(view: NationView, target: NationId): HTMLElement {
    const form = h('form', 'trade-form');
    const goods = (selected: string) => {
      const sel = h('select');
      for (const k of STOCK_KEYS) {
        const o = h('option', '', STOCK_ICON[k] + ' ' + STOCK_NAME[k]);
        o.value = k;
        o.selected = k === selected;
        sel.appendChild(o);
      }
      return sel;
    };
    const amount = (v: number) => {
      const i = h('input');
      i.type = 'number';
      i.min = '1';
      i.value = String(v);
      return i;
    };
    const give = goods('money'), giveAmount = amount(50), get = goods('food'), getAmount = amount(20);
    const r1 = h('label', '', 'Du ger ');
    r1.append(giveAmount, give);
    const r2 = h('label', '', 'Du får ');
    r2.append(getAmount, get);
    const send = h('button', '', 'Skicka förslag');
    send.type = 'submit';
    form.append(r1, r2, send);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      tradeWith = null;
      sideKey = '';
      on.propose(target, 'trade', {
        give: give.value as Trade['give'], giveAmount: Number(giveAmount.value),
        get: get.value as Trade['get'], getAmount: Number(getAmount.value),
      });
    });
    form.appendChild(h('p', 'hint', `Du har ${view.stock.money} pengar och ${view.stock.food} mat. Datornationer tackar ja när de tjänar på bytet och har råd.`));
    return form;
  }

  function renderSide(view: NationView, sel: Selection): void {
    side.replaceChildren();
    stateValue = null;
    if (diplomacyOpen) {
      renderDiplomacy(view);
      return;
    }
    const me = view.nations[view.me];
    const army = sel.army === null ? undefined : view.armies.find((a) => a.id === sel.army);
    const province = sel.province === null ? undefined : view.provinces[sel.province];

    if (army) {
      side.appendChild(h('h2', '', army.owner === view.me ? 'Din armé' : 'Fientlig armé'));
      side.appendChild(row('Enheter', unitsText(army)));
      const stateRow = row('Läge', armyState(view, army));
      stateValue = stateRow.querySelector<HTMLElement>('.value');
      side.appendChild(stateRow);
      if (army.owner === view.me && me?.alive && view.winner === null) {
        if (army.inBattle) side.appendChild(h('p', 'hint', 'En armé i strid kan inte ta emot order.'));
        else {
          side.appendChild(h('p', 'hint', 'Klicka på en provins på kartan för att marschera dit.'));
          const actions = h('div', 'actions');
          if (army.path.length > 1)
            actions.appendChild(
              button('Stanna i ' + view.provinces[army.path[0]].name, () => on.halt(army.id)),
            );
          if (!army.path.length) {
            if (army.units > 1) {
              const count = h('input');
              count.type = 'number';
              count.min = '1';
              count.max = String(army.units - 1);
              count.value = String(Math.floor(army.units / 2));
              count.setAttribute('aria-label', 'Antal enheter att dela av');
              const wrap = h('div', 'split');
              wrap.append(count, button('Dela av', () => on.split(army.id, Number(count.value))));
              actions.appendChild(wrap);
            }
            const others = view.armies.filter(
              (a) => a.owner === view.me && a.id !== army.id && a.at === army.at && !a.path.length && !a.inBattle,
            );
            for (const other of others)
              actions.appendChild(button(`Slå ihop med armé på ${other.units}`, () => on.merge(army.id, other.id)));
          }
          side.appendChild(actions);
        }
      }
    } else if (province) {
      const owner = view.nations[province.owner];
      side.appendChild(h('h2', '', province.name));
      side.appendChild(row('Ägare', province.owner === view.me ? 'Du' : (owner?.name ?? 'Ingen')));
      side.appendChild(row('Terräng', TERRAIN_NAME[province.terrain]));
      side.appendChild(row('Moral', province.morale === null ? 'okänd' : String(province.morale)));
      if (view.nations.some((n) => n.alive && n.capital === province.id)) side.appendChild(row('Huvudstad', 'Ja'));
      const yields = province.morale === null ? '' : ` (${dailyYield({ morale: province.morale, buildings: province.buildings })[0]} per dygn)`;
      side.appendChild(row('Ger', STOCK_ICON[province.resource] + ' ' + STOCK_NAME[province.resource] + yields));
      if (province.visible)
        side.appendChild(
          row('Byggnader', province.buildings.length ? province.buildings.map((b) => BUILDING_ICON[b] + ' ' + BUILDING_NAME[b]).join(', ') : 'inga'),
        );
      if (province.owner === view.me && me?.alive && view.winner === null) {
        const priced = (text: string, cost: Partial<Stock>, help: string, onClick: () => void) => {
          const b = button(text, onClick);
          b.className = 'priced';
          b.appendChild(h('small', '', costText(cost)));
          b.title = help;
          if (!canAfford(view.stock, cost)) {
            b.disabled = true;
            b.title = help + ' Du har inte råd just nu.';
          }
          return b;
        };
        side.appendChild(h('h3', '', 'Bygg'));
        if (province.construction)
          side.appendChild(h('p', 'hint', `Bygger ${BUILDING_NAME[province.construction.building]}, klar ${formatDate(province.construction.done)}.`));
        else {
          const missing = BUILDINGS.filter((b) => !province.buildings.includes(b));
          const box = h('div', 'actions');
          for (const b of missing)
            box.appendChild(priced(BUILDING_ICON[b] + ' ' + BUILDING_NAME[b], BUILDING_COST[b], BUILDING_HELP[b], () => on.build(province.id, b)));
          side.appendChild(missing.length ? box : h('p', 'hint', 'Allt är byggt här.'));
        }
        side.appendChild(h('h3', '', 'Rekrytera'));
        const allowed = UNIT_TYPES.filter((t) => province.buildings.includes(UNIT_NEEDS[t]));
        if (province.recruiting)
          side.appendChild(h('p', 'hint', `Rekryterar ${UNIT_NAME[province.recruiting.unit]}, klar ${formatDate(province.recruiting.done)}.`));
        else if (!allowed.length) side.appendChild(h('p', 'hint', 'Bygg en kasern eller fabrik här för att kunna rekrytera.'));
        else {
          const box = h('div', 'actions');
          for (const t of allowed) box.appendChild(priced(UNIT_NAME[t], UNIT_COST[t], 'Äter 1 mat per dygn.', () => on.recruit(province.id, t)));
          side.appendChild(box);
        }
      }
      const here = view.armies.filter((a) => a.at === province.id && !a.path.length);
      if (here.length) {
        side.appendChild(h('h3', '', 'Arméer här'));
        for (const a of here) {
          const line = h('div', 'army-line');
          const mine = a.owner === view.me;
          line.appendChild(h('span', '', `${mine ? 'Din' : (view.nations[a.owner]?.name ?? '?')}: ${unitsText(a)}`));
          if (mine) line.appendChild(button('Välj', () => on.selectArmy(a.id)));
          side.appendChild(line);
        }
      } else if (!province.visible) side.appendChild(h('p', 'hint', 'Provinsen ligger utom synhåll. Arméer här syns inte.'));
    } else {
      side.appendChild(h('h2', '', 'Så spelar du'));
      const list = h('ul', 'help');
      for (const line of [
        'Klicka på en av dina arméer (brickan med vit ring) för att välja den.',
        'Klicka sedan på en provins för att marschera dit.',
        'Alla börjar i fred. Under Diplomati förklarar du krig, sluter fred och allianser, ber om genomfart och handlar.',
        'Du kan bara marschera in i land du är i krig med eller har genomfartsrätt eller allians med.',
        'En armé som står ensam i en fientlig provins erövrar den.',
        'Klicka på en egen provins för att bygga och rekrytera. Kasern ger infanteri och kavalleri, fabrik ger artilleri och pansarbil.',
        'Varje provins ger en resurs och pengar varje dygn. Varje enhet äter 1 mat per dygn; tar maten slut sjunker moralen.',
        'Den som äger 60 % av provinserna vinner. Allierades provinser räknas in, men du måste själv äga minst 30 %.',
        'Zooma med mushjulet, dra för att flytta kartan.',
      ])
        list.appendChild(h('li', '', line));
      side.appendChild(list);
    }

    // legend: always at the bottom of the side panel
    const legend = h('div', 'legend');
    legend.appendChild(h('h3', '', 'Teckenförklaring'));
    const item = (symbolClass: string, symbol: string, text: string) => {
      const li = h('div', 'legend-item');
      const sym = h('span', 'symbol ' + symbolClass, symbol);
      if (symbolClass === 'swatch' && me) sym.style.background = me.color;
      li.append(sym, h('span', '', text));
      legend.appendChild(li);
    };
    item('swatch', '', 'Ditt land (gul gräns)');
    item('', '★', 'Huvudstad');
    item('badge mine', '5', 'Din armé, antal enheter');
    item('badge enemy', '5', 'Fiendens armé (krig)');
    item('badge ally', '5', 'Allierad armé');
    item('badge neutral', '5', 'Armé från nation i fred');
    item('badge battle', '5', 'Armé i strid');
    item('', '- - -', 'Planerad marsch');
    item('', '♣ ▲ ≈', 'Skog, berg, kust');
    item('', '⚑ ⚙ ♜ ≡', 'Kasern, fabrik, fästning, järnväg');
    item('fog', '', 'Utom synhåll (streckat)');
    side.appendChild(legend);
  }

  function render(view: NationView, sel: Selection, speed: Speed): void {
    lastView = view;
    lastSel = sel;
    lastSpeed = speed;
    // selecting something on the map closes the diplomacy panel
    const selText = JSON.stringify(sel);
    if (selText !== diplomacySel) {
      diplomacySel = selText;
      if (sel.army !== null || sel.province !== null) diplomacyOpen = false;
    }
    const waiting = view.proposals.filter((p) => p.to === view.me && !p.rejected).length;
    const label = waiting ? `Diplomati (${waiting})` : 'Diplomati';
    if (diplomacyButton.textContent !== label) diplomacyButton.textContent = label;
    diplomacyButton.classList.toggle('active', diplomacyOpen);
    diplomacyButton.classList.toggle('waiting', waiting > 0);
    date.textContent = formatDate(view.tick);
    for (const [s, b] of speedButtons) b.classList.toggle('active', s === speed);

    const me = view.nations[view.me];
    const total = view.provinces.length;
    status.textContent = me && !me.alive ? 'Du är utslagen' : '';
    score.textContent = me && me.alive ? `Dina provinser: ${me.provinces} av ${total} (seger vid ${Math.ceil(total * 0.6)})` : '';

    for (const k of STOCK_KEYS) {
      const cell = stockCells.get(k)!;
      const net = k === 'food' ? view.income.food - view.upkeep : view.income[k];
      const text = `${STOCK_ICON[k]} ${view.stock[k]} (${net >= 0 ? '+' : '−'}${Math.abs(net)})`;
      if (cell.textContent !== text) cell.textContent = text;
      cell.title = k === 'food'
        ? `Mat: ${view.stock.food} i lager. Provinserna ger ${view.income.food} per dygn, enheterna äter ${view.upkeep}.`
        : `${STOCK_NAME[k].charAt(0).toUpperCase() + STOCK_NAME[k].slice(1)}: ${view.stock[k]} i lager, +${view.income[k]} per dygn.`;
      cell.classList.toggle('short', net < 0);
    }
    stockBar.hidden = !(me && me.alive);

    const key = diplomacyOpen ? 'd' + diplomacyKey(view) + tradeWith : sidePanelKey(view, sel);
    // while the player is typing in the split box or the trade form, leave the panel alone
    const active = document.activeElement;
    const typing = (active instanceof HTMLInputElement || active instanceof HTMLSelectElement) && side.contains(active);
    if (key !== sideKey && !typing) {
      sideKey = key;
      renderSide(view, sel);
    }
    // the marching time ticks down without rebuilding the panel (a rebuild would swallow clicks)
    const army = sel.army === null ? undefined : view.armies.find((a) => a.id === sel.army);
    if (army && stateValue) stateValue.textContent = armyState(view, army);

    const lines: string[] = [];
    for (let i = view.events.length - 1; i >= 0 && lines.length < LOG_LINES; i--) {
      const text = describeEvent(view, view.events[i]);
      if (text) lines.push(`${formatDate(view.events[i].tick)}  ${text}`);
    }
    const newKey = lines.join('\n');
    if (newKey !== logKey) {
      logKey = newKey;
      log.replaceChildren(...(lines.length ? lines : ['Inget har hänt ännu. Välj en fart uppe till vänster för att starta klockan.']).map((t) => h('li', '', t)));
    }
  }

  return {
    render,
    notice(text: string) {
      notice.textContent = text;
      notice.classList.add('show');
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => notice.classList.remove('show'), 3000);
    },
  };
}
