// What a visitor sees first: what the game is, and the two ways in. Whoever is logged in goes straight to the games.
import { Bot, CalendarClock, Globe2, Hourglass, Swords, type LucideIcon } from 'lucide-react';
import { SOLO_PATH } from '../../net/routes';
import { WELCOME } from './text';

const ICONS: LucideIcon[] = [Globe2, Hourglass, CalendarClock];

export function Welcome({ play }: { /** where "Play now" leads: a game one can join, or a new one */ play: string }) {
  return (
    <section aria-label={WELCOME.title} className="wood-frame rounded-sm border border-amber-500/50 p-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
      <div className="parchment overflow-hidden rounded-[2px] border border-amber-600/40 text-ink">
        <div className="relative">
          <img src="/welcome.jpg" alt={WELCOME.picture} width={1600} height={640} className="block h-[250px] w-full object-cover sm:h-[300px]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#14242f] via-[#14242f]/75 to-transparent sm:from-[#14242f]/90 sm:via-[#14242f]/35" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 p-4 text-amber-50 [text-shadow:0_2px_6px_rgba(0,0,0,0.8)] sm:p-6">
            <h1 className="font-display text-[26px] font-bold leading-tight tracking-wide sm:text-[40px]">{WELCOME.title}</h1>
            <p className="mt-1 max-w-[620px] font-body text-[16px] leading-snug sm:text-[19px]">{WELCOME.lead}</p>
          </div>
        </div>
        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <div className="flex flex-col gap-2 sm:flex-row">
            <a href={play} className="seal flex min-h-[52px] items-center justify-center gap-2 rounded-sm px-8 font-display text-[18px] font-semibold tracking-wide text-amber-50"><Swords className="h-5 w-5" aria-hidden /> {WELCOME.play}</a>
            <a href={SOLO_PATH} className="flex min-h-[52px] items-center justify-center gap-2 rounded-sm border border-ink/40 px-3 font-display text-[14px] sm:px-6 sm:text-[16px] font-semibold tracking-wide hover:bg-ink/10"><Bot className="h-5 w-5" aria-hidden /> {WELCOME.practise}</a>
          </div>
          <ul className="grid gap-3 sm:grid-cols-3 sm:gap-5">
            {WELCOME.points.map(([name, text], i) => {
              const Icon = ICONS[i];
              return (
                <li key={name} className="flex gap-3">
                  <Icon className="mt-0.5 h-6 w-6 shrink-0 text-[#7a5a2e]" aria-hidden />
                  <div className="font-body text-[16px] leading-snug"><h2 className="font-display text-[16px] font-bold">{name}</h2><p className="text-ink/80">{text}</p></div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
