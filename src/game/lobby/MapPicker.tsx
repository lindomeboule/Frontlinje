// The choice of map: a small picture of each, its year and how many can play.
import { layoutOf, MAPS, type MapId } from '../../world/scenarios';
import { worldPicture } from './worldPicture';

export function MapPicker({ value, onChange, solo = false }: { value: MapId; onChange(map: MapId): void; solo?: boolean }) {
  return (
    <fieldset className="flex shrink-0 flex-col gap-1">
      <legend className="mb-1 font-display text-[13px] font-semibold tracking-wide text-ink/80">Map</legend>
      <div className="grid grid-cols-2 gap-2">
        {MAPS.map((m) => (
          <label key={m.id} className={`relative flex cursor-pointer flex-col overflow-hidden rounded-sm border-2 focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-amber-500 ${m.id === value ? 'border-[#c98f2b] bg-wood text-amber-50' : 'border-ink/25 bg-parchment-light/60 hover:border-ink/50'}`}>
            <input type="radio" name="map" className="sr-only" checked={m.id === value} onChange={() => onChange(m.id)} />
            <img src={worldPicture(360, 150, undefined, m.id)} alt="" className="block h-[72px] w-full object-cover" />
            <span className="absolute right-1 top-1 rounded-sm bg-wood px-1.5 font-body text-[13px] font-semibold text-amber-100">{m.start[0]}</span>
            <span className="px-2 pt-1 font-display text-[15px] font-semibold leading-tight">{m.name}</span>
            <span className="px-2 pb-1.5 font-body text-[13px] leading-tight opacity-80">{solo ? `${layoutOf(m.id).nations.length} countries` : `up to ${m.maxPlayers} players`}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
