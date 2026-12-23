// The home page: the games this browser is in, the open games anyone can join, and the ways to begin one.
import { Info, Plus, Search } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { MapId } from '../../world/scenarios';
import type { GameNews } from '../../match/news';
import type { OpenMatch } from '../../match/settings';
import { ApiError, getMatch, listMatches, type LobbyInfo } from '../../net/api';
import { accountMatches, useSession } from '../../net/account';
import { CREATE_PATH, myMatches } from '../../net/routes';
import { filterGames, isFiltered, mapOptions, NO_FILTER, speedOptions, type GameFilter, type Option } from './filterGames';
import { ErrorText, nationName } from './LobbyParts';
import { Sheet, SitePage } from './SitePage';
import { cannotJoin, cardTag, HOME, LOAD_ERROR, mapTitle, myLine, newsLines, openLine, playPath } from './text';
import { Welcome } from './Welcome';
import { worldPicture } from './worldPicture';

/** how often the lists are fetched again while the page is looked at */
const REFRESH_MS = 20_000;

/** a match this browser has a key to; `info` is missing when the server could not tell about it */
interface Mine {
  code: string;
  info: LobbyInfo | null;
  gone: boolean;
}

const RANK = { running: 0, waiting: 1, over: 2 } as const;
const rank = (m: Mine): number => (m.info ? RANK[m.info.status] : 3);

async function fetchMine(): Promise<Mine[]> {
  // the account's games, wherever they were begun, and those this browser has a key to from before there were accounts
  const own = await accountMatches().catch(() => []), known = new Set(own.map((m) => m.code));
  const all = await Promise.all(
    myMatches().filter((m) => !known.has(m.code)).map(async ({ code, key }): Promise<Mine> => {
      try {
        const info = await getMatch(code, key);
        // a key the server does not know (any more) shows as a match without "you"
        return { code, info: info.you ? info : null, gone: !info.you };
      } catch (e) {
        return { code, info: null, gone: e instanceof ApiError && e.status === 404 };
      }
    }),
  );
  return [...own.map((info): Mine => ({ code: info.code, info, gone: false })), ...all].filter((m) => !m.gone).sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code));
}

/** One game: a picture of its map, its name and how it stands, and the way in. */
function Card({ code, name, tag, line, news, nation, map, action }: { code: string; name: string; tag?: string; line: string; news?: GameNews; nation?: number; map?: MapId; action: ReactNode }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-sm border border-ink/35 bg-parchment-light shadow-[0_2px_6px_rgba(42,29,18,0.25)]">
      <div className="relative">
        <img src={worldPicture(640, 260, nation, map)} alt="" className="block h-[118px] w-full object-cover" />
        {map && <span className="absolute left-2 top-2 rounded-sm bg-wood px-2 py-0.5 font-display text-[13px] font-semibold text-amber-100">{mapTitle(map)}</span>}
        {tag && <span className="absolute right-2 top-2 rounded-sm bg-wood px-2 py-0.5 font-body text-[13px] font-semibold text-amber-100">{tag}</span>}
        <a href={`/m/${code}`} aria-label={HOME.details(name)} title={HOME.details(name)} className="absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-wood text-amber-100 shadow hover:bg-wood-light"><Info className="h-[18px] w-[18px]" aria-hidden /></span>
        </a>
      </div>
      <div className="flex items-center gap-3 border-t border-ink/35 px-3 py-2">
        <div className="min-w-0 flex-1 leading-snug">
          <h3 className="truncate font-display text-[16px] font-bold">{name}</h3>
          <p className="font-body text-[14px] text-ink/75">{line}</p>
        </div>
        {action}
      </div>
      {news && (
        <ul aria-label={HOME.news} className="flex flex-wrap gap-x-3 gap-y-1 border-t border-ink/20 px-3 py-1.5 font-body text-[14px]">
          {newsLines(news).map((n) => <li key={n.text} className={n.now ? 'font-semibold text-[#8e2a22]' : 'text-ink/70'}>{n.text}</li>)}
        </ul>
      )}
    </li>
  );
}

const gridClass = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3';
const quiet = 'font-body text-[16px] italic text-ink/75';
const rowButton = 'flex min-h-11 w-[72px] shrink-0 items-center justify-center rounded-sm px-2 font-display text-[14px] font-semibold tracking-wide text-amber-50';
/** a search field is there once the list is longer than one look, and the filters once there is something to choose between */
const SEARCH_FROM = 6;
const FILTER_FROM = 2;

/** one choice among those there are games with; the value of an option is its place in the list */
function Filter<T extends string | number>({ label, all, options, value, onChange }: { label: string; all: string; options: Option<T>[]; value: T | null; onChange(v: T | null): void }) {
  return (
    <select
      aria-label={label}
      value={value === null ? '' : options.findIndex((o) => o.value === value)}
      onChange={(e) => onChange(e.target.value === '' ? null : options[Number(e.target.value)].value)}
      className={`h-11 min-w-0 flex-1 cursor-pointer rounded-sm border px-2 font-body text-[16px] sm:flex-none ${value === null ? 'border-ink/30 bg-parchment-light' : 'border-[#c98f2b] bg-wood text-amber-50'}`}
    >
      <option value="">{all}</option>
      {options.map((o, i) => <option key={o.value} value={i}>{`${o.name} (${o.count})`}</option>)}
    </select>
  );
}

export function Home() {
  const [mine, setMine] = useState<Mine[] | null>(null);
  const [open, setOpen] = useState<OpenMatch[] | null>(null);
  const [filter, setFilter] = useState<GameFilter>(NO_FILTER);
  const session = useSession();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true, asking = false;
    const load = () => {
      if (asking || document.hidden) return;
      asking = true;
      Promise.all([
        fetchMine().then((m) => live && setMine(m)),
        listMatches().then(
          (l) => {
            if (!live) return;
            setOpen(l);
            setError(null);
          },
          (e) => live && setError(e instanceof ApiError ? e.message : LOAD_ERROR),
        ),
      ]).finally(() => {
        asking = false;
      });
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  const inThem = new Set(mine?.map((m) => m.code));
  const others = open?.filter((m) => !inThem.has(m.code));
  const count = others?.length ?? 0, filtered = isFiltered(filter);
  const shown = others && filterGames(others, filter);
  // someone new sees what the game is, and not an empty list of games of their own
  const visitor = !!session && !session.account && mine?.length === 0;
  const first = open?.find((m) => m.joinable);
  return (
    <SitePage here="games">
      {visitor ? <Welcome play={first ? `/m/${first.code}` : CREATE_PATH} /> : session && <Sheet
        title={HOME.mine}
        aside={
          <a href={CREATE_PATH} className="seal flex min-h-11 items-center gap-2 rounded-sm px-4 font-display text-[15px] font-semibold tracking-wide text-amber-50">
            <Plus className="h-5 w-5" aria-hidden /> {HOME.create}
          </a>
        }
      >
        {!mine ? (
          <p className={quiet}>{HOME.fetching}</p>
        ) : mine.length ? (
          <ul className={gridClass}>
            {mine.map((m) => (
              <Card
                key={m.code}
                code={m.code}
                name={m.info?.name ?? `Match ${m.code}`}
                tag={m.info ? cardTag(m.info.dayMs) : undefined}
                line={m.info?.you ? myLine(m.info, nationName(m.info.you.nation, m.info.map)) : HOME.notNow}
                news={m.info?.you?.alive ? m.info.you.news : undefined}
                nation={m.info?.you?.nation}
                map={m.info?.map}
                action={<a href={playPath(m.code)} aria-label={`${HOME.play}: ${m.info?.name ?? m.code}`} className={`${rowButton} seal-green`}>{HOME.play}</a>}
              />
            ))}
          </ul>
        ) : (
          <p className={quiet}>{HOME.noneMine}</p>
        )}
      </Sheet>}
      <Sheet
        title={HOME.open}
        aside={
          others && (count >= FILTER_FROM || filtered) && (
            <div role="group" aria-label={HOME.filter} className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Filter label={HOME.map} all={HOME.allMaps} options={mapOptions(others, filter)} value={filter.map} onChange={(map) => setFilter({ ...filter, map })} />
            <Filter label={HOME.speed} all={HOME.allSpeeds} options={speedOptions(others, filter)} value={filter.dayMs} onChange={(dayMs) => setFilter({ ...filter, dayMs })} />
            {(count > SEARCH_FROM || filter.query !== '') && <label className="flex h-11 w-full items-center gap-2 rounded-sm border border-ink/30 bg-parchment-light px-2 sm:w-[260px]">
              <Search className="h-4 w-4 text-ink/60" aria-hidden />
              <input type="search" value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} placeholder={HOME.search} aria-label={HOME.search} className="min-w-0 flex-1 bg-transparent font-body text-[16px] outline-none" />
            </label>}
            </div>
          )
        }
      >
        {error && <ErrorText>{error}</ErrorText>}
        {!shown ? (
          !error && <p className={quiet}>{HOME.fetching}</p>
        ) : shown.length ? (
          <ul className={gridClass}>
            {shown.map((m) => (
              <Card
                key={m.code}
                code={m.code}
                name={m.name}
                tag={cardTag(m.dayMs)}
                line={openLine(m)}
                map={m.map}
                action={
                  m.joinable ? (
                    <a href={`/m/${m.code}`} aria-label={`${HOME.join}: ${m.name}`} className={`${rowButton} seal`}>{HOME.join}</a>
                  ) : (
                    <span className="shrink-0 font-body text-[14px] italic text-ink/65">{cannotJoin(m)}</span>
                  )
                }
              />
            ))}
          </ul>
        ) : (
          filtered ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className={quiet}>{HOME.noneFound}</p>
              <button type="button" onClick={() => setFilter(NO_FILTER)} className="min-h-11 font-body text-[16px] underline">{HOME.showAll}</button>
            </div>
          ) : <p className={quiet}>{HOME.noneOpen}</p>
        )}
      </Sheet>
    </SitePage>
  );
}
