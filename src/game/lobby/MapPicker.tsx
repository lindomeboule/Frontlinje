// The choice of map: a small picture of each, its year and how many can play. `strip`: in one row that is drawn sideways, where there is little room.
import { useEffect, useRef } from 'react';
import { layoutOf, MAPS, type MapId } from '../../world/scenarios';
import { worldPicture } from './worldPicture';

export function MapPicker({ value, onChange, solo = false, strip = false, small = false }: { /** all in sight in little room: four in a row */ small?: boolean; value: MapId; onChange(map: MapId): void; solo?: boolean; strip?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  // the map already chosen is in view when the row opens
  useEffect(() => {
    const div = row.current, on = div?.querySelector<HTMLElement>('label:has(:checked)');
    if (strip && div && on) div.scrollLeft = on.offsetLeft - div.offsetLeft - (div.clientWidth - on.clientWidth) / 2;
  }, [strip]);
  return (
    <fieldset className="flex min-w-0 shrink-0 flex-col gap-1">
      <legend className="mb-1 font-display text-[13px] font-semibold tracking-wide text-ink/80">Map</legend>
      <div ref={row} className={strip ? 'flex gap-2 overflow-x-auto pb-1.5' : small ? 'grid grid-cols-4 gap-1.5' : 'grid grid-cols-2 gap-2'}>
        {MAPS.map((m) => (
          <label key={m.id} className={`${strip ? 'w-[132px] shrink-0' : ''} relative flex cursor-pointer flex-col overflow-hidden rounded-sm border-2 focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-amber-500 ${m.id === value ? 'border-[#c98f2b] bg-wood text-amber-50' : 'border-ink/25 bg-parchment-light/60 hover:border-ink/50'}`}>
            <input type="radio" name="map" className="sr-only" checked={m.id === value} onChange={() => onChange(m.id)} />
            <img src={worldPicture(360, 150, undefined, m.id)} alt="" className={`block w-full object-cover ${small ? 'h-[46px]' : 'h-[72px] [@media(max-height:820px)]:h-[56px]'}`} />
            <span className="absolute right-1 top-1 rounded-sm bg-wood px-1.5 font-body text-[13px] font-semibold text-amber-100">{m.start[0]}</span>
            <span className={`pt-1 font-display font-semibold leading-tight ${small ? 'px-1.5 text-[13px]' : 'px-2 text-[15px]'}`}>{m.name}</span>
            <span className={`pb-1.5 font-body text-[13px] leading-tight opacity-80 ${small ? 'px-1.5' : 'px-2'}`}>{solo ? `${layoutOf(m.id).nations.length} countries` : `up to ${m.maxPlayers} players`}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
