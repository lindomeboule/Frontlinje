// Spies in the country panel: sending one, what it does and what it has found out; at home, the guards and where the others are.
import { inTime, rate, rateWord } from '../realTime';
import { useState } from 'react';
import { guardsOf, isHostile, MISSIONS, SPIES_FROM_DAY, SPIES_MOST, SPY_COST, SPY_PAY, STEPS_PER_DAY, STEPS_PER_HOUR, STOCK_KEYS, type NationView, type Order, type Resource, type Spy, type SpyMission, type UnitType } from '../../sim';
import { GUARD_RISK, SPY_RISK, SPY_TRAVEL_STEPS } from '../../sim/balance';
import type { SavedReport } from '../../match/history';
import { goodsSprite, Sprite } from '../art/sprites';
import { BUILDING_NAME, buildingName, HERO_NAME, MISSION_HELP, MISSION_NAME, unitNamed, UNIT_NAME } from '../words';
import { Section } from './parts';

const button = 'min-h-9 rounded-sm border border-ink/40 px-3 text-[14px] font-semibold hover:bg-ink/10 disabled:opacity-45';
const hoursTo = (view: NationView, tick: number): number => (tick - view.tick) / STEPS_PER_HOUR;

function MissionPick({ value, war, label, onChange }: { value: SpyMission; war: boolean; label: string; onChange(m: SpyMission): void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as SpyMission)} className="h-9 min-w-0 flex-1 rounded-sm border border-ink/30 bg-parchment-light px-2 text-[15px]">
      {MISSIONS.map((m) => <option key={m} value={m} disabled={isHostile(m) && !war}>{MISSION_NAME[m]}{isHostile(m) && !war ? ' (only in war)' : ''}</option>)}
    </select>
  );
}

/** One of the player's spies in the country shown. */
function AtWork({ view, spy, war, order }: { view: NationView; spy: Spy; war: boolean; order(o: Order): unknown }) {
  return (
    <li className="space-y-1.5 px-2 py-2">
      <div className="flex items-center gap-2.5">
        <Sprite name="spy" size={44} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[16px] font-bold">{spy.ready > view.tick ? `There in ${inTime(hoursTo(view, spy.ready))}` : MISSION_NAME[spy.mission]}</div>
          <div className="copy text-[13px] text-ink/75">{MISSION_HELP[spy.mission]} At least {SPY_RISK[spy.mission]}% risk of being caught each day.</div>
        </div>
      </div>
      <div className="flex gap-2">
        <MissionPick label="Mission" value={spy.mission} war={war} onChange={(mission) => order({ type: 'spy', nation: view.me, spy: spy.id, target: spy.at, mission })} />
        <button type="button" className={button} onClick={() => order({ type: 'spy', nation: view.me, spy: spy.id, target: view.me, mission: 'watch' })}>Bring home</button>
      </div>
    </li>
  );
}

/** For another country: the spies there, and sending one. */
export function SpiesAbroad({ view, nation, order }: { view: NationView; nation: number; order(o: Order): unknown }) {
  const [mission, setMission] = useState<SpyMission>('watch');
  const spies = view.spies, there = spies.filter((s) => s.at === nation), other = spies.find((s) => s.at !== nation);
  const war = view.nations[nation].relation === 'war', chosen = isHostile(mission) && !war ? 'watch' : mission;
  const early = view.tick < SPIES_FROM_DAY * STEPS_PER_DAY, full = spies.length >= SPIES_MOST;
  return (
    <Section title="Spies" info="spies">
      <div className="rounded-sm border border-ink/20 bg-parchment-light/60 font-body">
        {there.length > 0 && <ul className="divide-y divide-ink/10">{there.map((s) => <AtWork key={s.id} view={view} spy={s} war={war} order={order} />)}</ul>}
        {early ? (
          <p className="copy px-3 py-2 text-[14px] text-ink/75">Spies can be sent abroad from day {SPIES_FROM_DAY + 1}.</p>
        ) : there.length === 0 && (
          <div className="space-y-1.5 px-2 py-2">
            <div className="flex items-center gap-2.5">
              <Sprite name="spy" size={44} />
              <p className="copy flex-1 text-[13px] leading-snug text-ink/80">{MISSION_HELP[chosen]} At least {SPY_RISK[chosen]}% risk of being caught each day.</p>
            </div>
            <div className="flex gap-2">
              <MissionPick label="Mission for a new spy" value={chosen} war={war} onChange={setMission} />
              {full && other ? (
                <button type="button" className={button} onClick={() => order({ type: 'spy', nation: view.me, spy: other.id, target: nation, mission: chosen })}>
                  Move the one {other.at === view.me ? 'at home' : `in ${view.nations[other.at].name}`}
                </button>
              ) : (
                <button type="button" className={button} disabled={view.stock.money < SPY_COST} onClick={() => order({ type: 'spy', nation: view.me, target: nation, mission: chosen })}>
                  Send a spy · {SPY_COST} money
                </button>
              )}
            </div>
            <p className="copy text-[12px] text-ink/65">Takes {inTime(SPY_TRAVEL_STEPS / STEPS_PER_HOUR)}, then {SPY_PAY} money a day.</p>
          </div>
        )}
      </div>
    </Section>
  );
}

/** For the player's own country: guards, and where the other spies are. */
export function SpiesHome({ view, order }: { view: NationView; order(o: Order): unknown }) {
  const spies = view.spies, home = spies.filter((s) => s.at === view.me), away = spies.filter((s) => s.at !== view.me);
  const guards = guardsOf({ nations: view.nations.map((n) => (n.id === view.me ? { spies } : {})) as never, tick: view.tick }, view.me);
  return (
    <Section title={`Spies · ${spies.length} of ${SPIES_MOST}`} info="spies">
      <div className="space-y-2 rounded-sm border border-ink/20 bg-parchment-light/60 px-2 py-2 font-body">
        <div className="flex items-center gap-2.5">
          <Sprite name="spy" size={44} />
          <p className="copy flex-1 text-[14px] leading-snug">
            {guards ? `${guards} on guard at home: the risk for enemy spies here is ${guards * GUARD_RISK} points higher.` : `A spy at home stands guard, and makes it ${GUARD_RISK} points likelier that enemy spies here are caught.`} To send one abroad, choose another country.
          </p>
        </div>
        {away.length > 0 && (
          <ul className="text-[14px]">
            {away.map((s) => <li key={s.id}><b>{view.nations[s.at].name}</b>: {MISSION_NAME[s.mission].toLowerCase()}{s.ready > view.tick ? `, there in ${inTime(hoursTo(view, s.ready))}` : ''}</li>)}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {spies.length < SPIES_MOST && <button type="button" className={button} disabled={view.stock.money < SPY_COST} onClick={() => order({ type: 'spy', nation: view.me, target: view.me, mission: 'watch' })}>Hire a guard · {SPY_COST} money</button>}
          {home.length > 0 && <button type="button" className={button} onClick={() => order({ type: 'dismissSpy', nation: view.me, spy: home[0].id })}>Dismiss a guard</button>}
        </div>
      </div>
    </Section>
  );
}

/** What spies reported on earlier days, the latest first (kept for silver and gold members). */
export function OldReports({ reports }: { reports: SavedReport[] }) {
  if (!reports.length) return null;
  return (
    <Section title="Earlier reports">
      <ul className="max-h-80 space-y-1.5 overflow-y-auto font-body text-[14px]">
        {reports.map((r) => (
          <li key={r.day} className="rounded-sm border border-ink/15 bg-parchment-light/60 px-2 py-1.5">
            <div className="font-bold">Day {r.day}</div>
            {r.stock && <div className="flex flex-wrap gap-x-2.5">{STOCK_KEYS.map((k) => <span key={k} className="flex items-center gap-0.5"><Sprite name={goodsSprite(k as Resource | 'money')} size={18} />{r.stock![k]}</span>)}</div>}
            {r.units && <div>{Object.entries(r.units).map(([t, n]) => unitNamed(t as UnitType, n)).join(', ') || 'No armies'}</div>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** What a spy has read in another country's books; null without one. */
export function BooksReport({ view, nation }: { view: NationView; nation: number }) {
  const b = view.books.find((x) => x.nation === nation);
  if (!b) return null;
  const place = (id: number) => view.provinces[id].name;
  return (
    <>
      <Section title="From your spy: the stores">
        <table className="w-full font-body text-[15px]">
          <thead><tr className="border-b border-ink/25 text-left text-[13px] text-ink/70"><th className="font-normal">Good</th><th className="text-right font-normal">In store</th><th className="text-right font-normal">Makes {rateWord()}</th></tr></thead>
          <tbody>
            {STOCK_KEYS.map((k) => (
              <tr key={k} className="border-b border-ink/10">
                <td className="py-1"><Sprite name={goodsSprite(k as Resource | 'money')} size={24} /></td>
                <td className="text-right font-bold">{b.stock[k].toLocaleString('en-GB')}</td>
                <td className="text-right">{k === 'money' ? `${rate(b.income.money)} after pay` : rate(b.income[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section title="What is being made">
        {b.works.length ? (
          <ul className="space-y-0.5 font-body text-[15px]">
            {b.works.map((w) => <li key={`${w.province}${w.building ?? w.unit}`}><b>{place(w.province)}</b>: {w.building ? buildingName(w.building, view.provinces[w.province].resource) || BUILDING_NAME[w.building] : UNIT_NAME[w.unit!]}, done in {inTime(hoursTo(view, w.done))}</li>)}
          </ul>
        ) : <p className="font-body text-[14px] italic text-ink/70">Nothing just now.</p>}
      </Section>
      <Section title="Heroes">
        <p className="font-body text-[15px]">{b.heroes.length ? b.heroes.map((h) => `${HERO_NAME[h.hero]}${h.province !== undefined ? ` in ${place(h.province)}` : h.army !== undefined ? ' with an army' : ' (away)'}`).join(', ') : 'None sent out.'}</p>
      </Section>
    </>
  );
}
