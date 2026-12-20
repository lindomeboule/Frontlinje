// Dev-only page: the world map on its own, with the start owners. Open /world.html.
import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WORLD } from '../world/world';
import { nationColors } from './mapModel';
import { WorldMap } from './WorldMap';
import './styles.css';

function Preview() {
  const owners = useMemo(() => WORLD.provinces.map((p) => p.nation), []);
  const colors = useMemo(() => nationColors(WORLD), []);
  const sweden = WORLD.nations.findIndex((n) => n.name === 'Sverige');
  const [sel, setSel] = useState<number | null>(null);
  const [focus, setFocus] = useState(0);
  const enemies = useMemo(() => new Set([WORLD.nations.findIndex((n) => n.name === 'Ryssland')]), []);
  return (
    <div className="h-full">
      <WorldMap
        world={WORLD}
        owners={owners}
        colors={colors}
        player={sweden}
        enemies={enemies}
        selectedNation={sel === null ? null : owners[sel]}
        selectedProvince={sel}
        onSelect={setSel}
        focusPlayer={focus}
        describe={(p) => (owners[p] === sweden ? 'Ditt rike' : undefined)}
      />
      <button type="button" className="absolute right-4 top-4 h-11 rounded-sm border border-amber-500/40 bg-wood px-4 font-display text-amber-100" onClick={() => setFocus((f) => f + 1)}>
        Mitt rike
      </button>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
