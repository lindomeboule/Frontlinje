import { Crown, ListChecks, Mail, Map as MapIcon, Newspaper } from 'lucide-react';
import type { ReactNode } from 'react';
import { ReadyBadge } from '../ui/ToDo';
import { postBadgeLabel, TAB_LABEL, TABS_LABEL } from './text';

export type MobileTab = 'map' | 'armies' | 'realm' | 'paper' | 'post';

/** Height of the tab bar in CSS px; the sheet and overlays stop above it. */
export const TAB_BAR_H = 56;

const TAB: Record<MobileTab, { label: string; icon: ReactNode }> = {
  map: { label: TAB_LABEL.map, icon: <MapIcon className="h-5 w-5" aria-hidden /> },
  armies: { label: TAB_LABEL.armies, icon: <ListChecks className="h-5 w-5" aria-hidden /> },
  realm: { label: TAB_LABEL.realm, icon: <Crown className="h-5 w-5" aria-hidden /> },
  paper: { label: TAB_LABEL.paper, icon: <Newspaper className="h-5 w-5" aria-hidden /> },
  post: { label: TAB_LABEL.post, icon: <Mail className="h-5 w-5" aria-hidden /> },
};

/** The phone's tabs along the bottom edge. Post carries a badge with the number of waiting proposals, To do one with the provinces that can build. */
export function TabBar({ tabs, active, onTab, postCount, ready }: { tabs: MobileTab[]; active: MobileTab; onTab(t: MobileTab): void; postCount: number; ready: number }) {
  return (
    <nav
      aria-label={TABS_LABEL}
      className="wood-bar fixed inset-x-0 bottom-0 z-40 flex border-t border-amber-500/40 text-amber-50 shadow-[0_-4px_16px_rgba(0,0,0,0.5)]"
      // the home-indicator strip on an iPhone (viewport-fit=cover) is added below the buttons
      style={{ height: `calc(${TAB_BAR_H}px + env(safe-area-inset-bottom))`, paddingBottom: 'env(safe-area-inset-bottom)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}
    >
      {tabs.map((t) => (
        <button
          key={t}
          type="button"
          aria-current={active === t ? 'page' : undefined}
          onClick={() => onTab(t)}
          className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 font-body text-[15px] leading-none ${active === t ? 'text-amber-300' : 'text-amber-100/75'}`}
        >
          <span className="relative">
            {TAB[t].icon}
            {t === 'armies' && <ReadyBadge n={ready} className="-right-3.5 -top-2" />}
            {t === 'post' && postCount > 0 && (
              <span className="absolute -right-3 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#9b2a20] px-1 font-body text-[12px] font-bold text-amber-50" aria-label={postBadgeLabel(postCount)}>
                {postCount}
              </span>
            )}
          </span>
          <span className="truncate">{TAB[t].label}</span>
          {active === t && <span aria-hidden className="absolute inset-x-3 top-0 h-0.5 bg-amber-400" />}
        </button>
      ))}
    </nav>
  );
}
