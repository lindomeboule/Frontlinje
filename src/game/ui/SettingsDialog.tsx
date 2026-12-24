// The settings: every change shows at once on the map behind.
import { Settings as Gear, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect } from 'react';
import { CHOICES, setSettings, useSettings, type Settings } from '../settings';
import { openTellUs } from './TellUs';
import { playMarch } from '../sound';

const LABEL = 'Settings';
const ROWS: { key: keyof typeof CHOICES; name: string; note: string; names: Record<string, string> }[] = [
  { key: 'graphics', name: 'Graphics', note: 'Choose Light if the map is slow, or to save the battery.', names: { light: 'Light', standard: 'Standard', high: 'High' } },
  { key: 'look', name: 'Look of the map', note: 'Only you see it.', names: { classic: 'Classic', parchment: 'Old map', winter: 'Winter', night: 'Night' } },
  { key: 'armies', name: 'Armies', note: 'Badges give a calmer map.', names: { figures: 'Soldiers', badges: 'Badges only' } },
  { key: 'text', name: 'Size of the panels', note: 'They are a little bigger on a big screen from the start.', names: { normal: 'Normal', large: 'Large', largest: 'Largest' } },
  { key: 'towns', name: 'Town names', note: 'Shown when you come close.', names: { all: 'All towns', capitals: 'Capitals only' } },
];

export function SettingsDialog({ onClose, onKeys }: { onClose(): void; /** a desktop: opens the list of keys */ onKeys?(): void }) {
  const s = useSettings();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const Sound = s.volume ? Volume2 : VolumeX;
  return (
    <div className="pointer-events-auto absolute inset-0 z-[45] flex items-center justify-center p-3" onClick={onClose}>
      <section role="dialog" aria-label={LABEL} onClick={(e) => e.stopPropagation()} className="wood-frame flex max-h-full w-[min(94vw,420px)] flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-2xl">
        <div className="parchment min-h-0 space-y-3 overflow-y-auto rounded-[2px] px-4 pb-5 pt-3 font-body text-ink">
          <header className="flex items-center gap-2">
            <h2 className="flex-1 font-display text-[24px] font-bold">{LABEL}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10"><X className="h-5 w-5" aria-hidden /></button>
          </header>
          {ROWS.filter((r) => onKeys || r.key !== 'text').map((r) => (
            <fieldset key={r.key}>
              <legend className="text-[16px] font-semibold">{r.name}</legend>
              <div className="mt-1 flex overflow-hidden rounded-sm border border-ink/35">
                {CHOICES[r.key].map((v) => (
                  <button key={v} type="button" aria-pressed={s[r.key] === v} onClick={() => setSettings({ [r.key]: v } as Partial<Settings>)} className={`min-h-9 flex-1 border-l border-ink/25 px-1 text-[15px] first:border-l-0 ${s[r.key] === v ? 'chosen font-bold' : 'hover:bg-ink/10'}`}>{r.names[v]}</button>
                ))}
              </div>
              <p className="mt-0.5 text-[13px] text-ink/70">{r.note}</p>
            </fieldset>
          ))}
          <div>
            <label htmlFor="volume" className="flex items-center gap-2 text-[16px] font-semibold"><Sound className="h-4 w-4" aria-hidden /> Sound <span className="ml-auto font-normal">{s.volume ? `${s.volume}%` : 'Off'}</span></label>
            <input id="volume" type="range" min={0} max={100} step={5} value={s.volume} onChange={(e) => setSettings({ volume: Number(e.target.value) })} onPointerUp={playMarch} onKeyUp={playMarch} className="ledger-range w-full" />
            <p className="text-[13px] text-ink/70">You hear your armies set out, and your battles.</p>
          </div>
          <button type="button" onClick={() => { onClose(); openTellUs(); }} className="h-10 w-full rounded-sm border border-ink/40 text-[16px] font-semibold hover:bg-ink/10">Tell us what is wrong or hard</button>
          {onKeys && <button type="button" onClick={onKeys} className="h-10 w-full rounded-sm border border-ink/40 text-[16px] font-semibold hover:bg-ink/10">Keyboard shortcuts</button>}
        </div>
      </section>
    </div>
  );
}

export function SettingsButton({ onClick }: { onClick(): void }) {
  return (
    <button type="button" onClick={onClick} aria-label={LABEL} title={LABEL} className="flex h-11 w-11 items-center justify-center rounded-sm text-amber-100/90 hover:bg-wood-light">
      <Gear className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>{LABEL}</span>
    </button>
  );
}
