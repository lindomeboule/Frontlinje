// The player's whole country in the country panel, rather than one place in it: how it stands, and the way to the capital.
import { ChevronRight } from 'lucide-react';
import type { CountryInfo } from './CountryPanel';

export const BUILD_IN = 'Build and recruit in';

export const wholeCountry = (info: CountryInfo, capital: string, onCapital: () => void): CountryInfo => ({
  ...info, province: undefined, signs: undefined, place: undefined,
  home: (
    <button type="button" data-guide="capital" onClick={onCapital} className="flex min-h-11 w-full items-center gap-2 rounded-sm border border-ink/35 px-3 text-left font-body text-[16px] font-semibold hover:bg-ink/10">
      <span className="min-w-0 flex-1">{BUILD_IN} {capital}</span><ChevronRight className="h-5 w-5 shrink-0" aria-hidden />
    </button>
  ),
});
