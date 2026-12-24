// What lies round the map on a desktop: the label by the pointer, the map modes, the zoom buttons. Both maps use it.
import { BoxSelect, X } from 'lucide-react';
import { CHOOSE_SEVERAL, ZOOM_IN, ZOOM_OUT, ZOOM_RESET } from '../screenText';
import { InfoDot } from '../ui/InfoDot';
import { MAP_MODE_LABEL, MAP_MODES, type MapMode } from './relations';

/** the label by the pointer; `x`, `y` are px of the window */
export function MapTip({ x, y, title, name, text }: { x: number; y: number; title: string; name?: string; text?: string }) {
  return (
    <div
      className="pointer-events-none fixed z-30 max-w-[16rem] rounded-[3px] border border-amber-500/70 bg-wood-dark/95 px-3 py-2 font-body text-amber-50 shadow-[0_6px_18px_rgba(0,0,0,0.55),inset_0_0_0_1px_rgba(0,0,0,0.6)]"
      style={{ left: x + 16, top: y + 14 }}
    >
      <div className="font-display text-[15px] font-semibold leading-tight tracking-wide text-amber-200">{title}</div>
      {name && name !== title ? <div className="text-[14px] italic leading-snug text-amber-50/85">{name}</div> : null}
      {text && <div className="text-[13px] leading-snug text-amber-50/70">{text}</div>}
    </div>
  );
}

/** on a phone the choice sits in the Map tab menu (MobileShell), clear of the sheet */
export function MapModes({ mode, onMode }: { mode: MapMode; onMode(m: MapMode): void }) {
  return (
    <div role="group" aria-label="Map mode" className="absolute bottom-4 left-[12.75rem] z-20 flex overflow-hidden rounded-sm border border-amber-500/40 bg-wood/90 shadow-lg">
      {MAP_MODES.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => onMode(m)}
          className={`h-11 px-3 font-display text-[14px] tracking-wide focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${mode === m ? 'bg-wood-light text-amber-100' : 'text-amber-100/70 hover:bg-wood-light'}`}
        >
          {MAP_MODE_LABEL[m]}
        </button>
      ))}
      <span className="flex items-center"><InfoDot about="mapModes" dark /></span>
    </div>
  );
}

/** `right`: before a game the panel stands to the left, so the buttons go to the other side, one above the other */
export function ZoomButtons({ onZoom, onReset, right, boxing, onBoxing }: { onZoom(factor: number): void; onReset(): void; right?: boolean; boxing?: boolean; onBoxing?(on: boolean): void }) {
  const buttons: [string, string, () => void][] = [
    ['+', ZOOM_IN, () => onZoom(1.6)],
    ['−', ZOOM_OUT, () => onZoom(1 / 1.6)],
    ['⤢', ZOOM_RESET, onReset],
  ];
  return (
    <div className={`absolute bottom-4 ${right ? 'right-4 flex-col' : 'left-4'} z-20 flex overflow-hidden rounded-sm border border-amber-500/40 bg-wood/90 shadow-lg`}>
      {buttons.map(([label, title, onClick]) => (
        <button
          key={title}
          type="button"
          title={title}
          aria-label={title}
          onClick={onClick}
          className="h-11 w-11 font-display text-lg text-amber-100/90 hover:bg-wood-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          {label}
        </button>
      ))}
      {onBoxing && (
        <button
          type="button" title={`${CHOOSE_SEVERAL} (or hold Shift and drag)`} aria-label={CHOOSE_SEVERAL} aria-pressed={!!boxing} onClick={() => onBoxing(!boxing)}
          className={`flex h-11 w-11 items-center justify-center border-l border-amber-500/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${boxing ? 'bg-amber-500 text-wood-dark' : 'text-amber-100/90 hover:bg-wood-light'}`}
        >
          <BoxSelect className="h-5 w-5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** while the next drag draws a box: what to do, and the way out of it */
export function BoxHint({ touch, onStop }: { touch: boolean; onStop(): void }) {
  return (
    <div role="status" className={`pointer-events-none absolute left-1/2 z-20 flex w-max max-w-[94vw] -translate-x-1/2 items-center gap-1 rounded-sm border border-amber-500/60 bg-wood/95 pl-4 font-body text-[15px] text-amber-50 shadow-lg ${touch ? 'top-20' : 'bottom-20'}`}>
      {touch ? 'Draw a box round your armies with a finger' : 'Draw a box round your armies'}
      <button type="button" aria-label="Stop choosing" onClick={onStop} className="pointer-events-auto flex h-11 w-11 items-center justify-center"><X className="h-4 w-4" aria-hidden /></button>
    </div>
  );
}
