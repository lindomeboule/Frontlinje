// The app's page as it is sent: with what a chat or a search engine shows when a link is shared.
import { mapInfo, type MapId } from '../src/world/scenarios';

const TITLE = 'Frontlinje – a strategy game of nations and armies';
const TEXT = 'Lead a country around 1910 against other players, on a real map. A game goes on for days; a few visits a day are enough. Free, in the browser.';

export interface SharedGame { code: string; name: string; map: MapId; players: number; maxPlayers: number; speed: string | null }

const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** the site's address for the links in the page: the one it is set up with, else the one that was asked for; null when that is no plain host */
export function originOf(siteUrl: string | undefined, host: string | undefined, https: boolean): string | null {
  if (siteUrl) return siteUrl.replace(/\/+$/, '');
  return host && /^[a-z0-9]([a-z0-9.-]{0,250}[a-z0-9])?(:\d{1,5})?$/i.test(host) ? `http${https ? 's' : ''}://${host.toLowerCase()}` : null;
}

export function pageFor(html: string, origin: string | null, game: SharedGame | null): string {
  const title = game ? `Join ${game.name} – Frontlinje` : TITLE;
  const text = game ? `${mapInfo(game.map).name}, ${mapInfo(game.map).start[0]} · ${game.players} of ${game.maxPlayers} players${game.speed ? ` · ${game.speed} speed` : ''}. Pick a country and lead it. The computer leads the rest.` : TEXT;
  const tag = (kind: 'name' | 'property', name: string, value: string) => `<meta ${kind}="${name}" content="${escape(value)}" />`;
  const tags = [
    tag('name', 'description', text), tag('property', 'og:type', 'website'), tag('property', 'og:site_name', 'Frontlinje'), tag('property', 'og:title', title), tag('property', 'og:description', text),
    ...(origin
      ? [tag('property', 'og:url', origin + (game ? `/m/${game.code}` : '/')), tag('property', 'og:image', `${origin}/share.jpg`), tag('property', 'og:image:width', '1200'), tag('property', 'og:image:height', '630'), tag('property', 'og:image:alt', 'A map with armies and flags, and the name Frontlinje')]
      : []),
    tag('name', 'twitter:card', 'summary_large_image'),
  ];
  // a function as the replacement: a name with "$&" in it stays what it is
  return html.replace(/<title>[^<]*<\/title>/, () => `<title>${escape(game ? title : 'Frontlinje')}</title>\n    ${tags.join('\n    ')}`);
}
