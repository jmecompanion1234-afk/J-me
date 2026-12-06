import type { TitleInfo, TitleKind } from '../types.ts';

/**
 * Titles: a song, a film or a show that was named in the talk, looked up in open catalogues
 * that need no key. Songs: the iTunes search service (artist, album, year, cover, a 30-second
 * preview). Shows: TVMaze (years, network, cast, poster). Films: Wikipedia's summary (year,
 * director, poster) and Wikidata for the IMDb page. Only the title leaves the device.
 *
 * The speech model mishears and a small brain guesses, so a hit must look like what was asked
 * for: when the catalogue's best answer is something else, there is no card, and the item is
 * looked up like any other named thing.
 */
const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'to', 'for', 'from', 'by', 'feat', 'featuring', 'with', 'song', 'album', 'movie', 'film', 'show', 'series', 'tv']);
const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const keyWords = (s: string) => { const w = words(s); const k = w.filter((x) => !STOP.has(x)); return k.length ? k : w; };

/** How much of what was asked for is in what was found, and the other way: 0..1. */
export function alike(asked: string, found: string): number {
  const a = keyWords(asked), b = keyWords(found);
  if (!a.length || !b.length) return 0;
  const inB = a.filter((w) => b.includes(w)).length / a.length;
  const inA = b.filter((w) => a.includes(w)).length / b.length;
  return Math.min(inB, 0.5 + inA / 2) * (inB === 1 || inA === 1 ? 1 : 0.9);
}

async function getJson<T>(url: string, timeoutMs: number): Promise<T | null> {
  // Outside a browser the request says what is asking: the open catalogues throttle nameless clients.
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json', ...(typeof window === 'undefined' ? { 'user-agent': 'J-me (desktop app; title lookup)' } : {}) } });
  if (!res.ok) return null;
  return (await res.json()) as T;
}
const q = encodeURIComponent;
const youtube = (s: string) => `https://www.youtube.com/results?search_query=${q(s)}`;
const whereToWatch = (s: string) => `https://www.justwatch.com/us/search?q=${q(s)}`;
const clip = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t; };

/** "Bohemian Rhapsody by Queen" -> the title and who it is by. */
export function splitBy(text: string): { title: string; by: string } {
  const t = text.replace(/^["'“”]+|["'“”]+$/g, '').replace(/^(?:the\s+)?(?:song|track|album|movie|film|show|series|tv show)\s+(?:called\s+)?/i, '').trim();
  const m = t.match(/^(.+?)\s+(?:by|from)\s+(.+)$/i);
  return m ? { title: m[1].replace(/["'“”]/g, '').trim(), by: m[2].trim() } : { title: t.replace(/["“”]/g, ''), by: '' };
}

interface ITunes {
  wrapperType?: string; kind?: string; artistName?: string; trackName?: string; collectionName?: string; releaseDate?: string;
  primaryGenreName?: string; trackTimeMillis?: number; previewUrl?: string; artworkUrl100?: string; trackViewUrl?: string; collectionViewUrl?: string; trackCount?: number;
}

async function song(text: string, timeoutMs: number): Promise<TitleInfo | null> {
  const { title, by } = splitBy(text);
  const find = async (entity: 'song' | 'album') => {
    const data = await getJson<{ results?: ITunes[] }>(`https://itunes.apple.com/search?term=${q(`${title} ${by}`.trim())}&media=music&entity=${entity}&limit=8`, timeoutMs);
    let best: { r: ITunes; s: number } | null = null;
    for (const r of data?.results ?? []) {
      const name = entity === 'song' ? r.trackName : r.collectionName;
      if (!name || !r.artistName) continue;
      let s = alike(title, name);
      // With the artist named, it must be that artist; without, the title has to carry it alone.
      if (by) s = alike(by, r.artistName) >= 0.5 ? s : 0;
      if (s >= 0.75 && (!best || s > best.s)) best = { r, s };
    }
    return best?.r ?? null;
  };
  let r = await find('song');
  let album = false;
  if (!r) { r = await find('album'); album = !!r; }
  if (!r) return null;
  const name = (album ? r.collectionName : r.trackName)!;
  const artist = r.artistName!;
  const year = r.releaseDate?.slice(0, 4);
  const len = r.trackTimeMillis ? `${Math.floor(r.trackTimeMillis / 60000)}:${String(Math.round((r.trackTimeMillis % 60000) / 1000)).padStart(2, '0')}` : '';
  const detail = album ? [r.primaryGenreName, r.trackCount ? `${r.trackCount} tracks` : ''] : [r.collectionName && alike(name, r.collectionName) < 0.9 ? `on ${r.collectionName.replace(/\s*\((?:deluxe|remaster|expanded|bonus)[^)]*\)/gi, '')}` : '', r.primaryGenreName, len];
  const page = (album ? r.collectionViewUrl : r.trackViewUrl) ?? r.collectionViewUrl;
  return {
    medium: album ? 'album' : 'song',
    title: name,
    by: artist,
    ...(year ? { year } : {}),
    detail: detail.filter(Boolean).join(' · '),
    ...(r.artworkUrl100 ? { art: r.artworkUrl100.replace('100x100bb', '300x300bb') } : {}),
    ...(!album && r.previewUrl ? { preview: r.previewUrl } : {}),
    links: [
      { label: 'Spotify', url: `https://open.spotify.com/search/${q(`${name} ${artist}`)}`, own: true },
      ...(page ? [{ label: 'Apple Music', url: page, own: true }] : []),
      { label: 'YouTube', url: youtube(`${name} ${artist}`) },
    ],
    // to send to someone: a co-host, a friend
    copy: `https://open.spotify.com/search/${q(`${name} ${artist}`)}`,
    copyLabel: 'Copy Spotify link',
    source: 'itunes',
  };
}

interface TvMaze {
  name?: string; url?: string; genres?: string[]; status?: string; premiered?: string | null; ended?: string | null; officialSite?: string | null; summary?: string | null;
  rating?: { average?: number | null }; network?: { name?: string } | null; webChannel?: { name?: string } | null; externals?: { imdb?: string | null };
  image?: { medium?: string } | null; _embedded?: { cast?: { person?: { name?: string } }[] };
}

async function show(text: string, timeoutMs: number): Promise<TitleInfo | null> {
  // (the years a brain likes to add are dropped: "Breaking Bad (2008-2013)")
  const title = splitBy(text).title.replace(/\s*\(?\b(?:19|20)\d\d(?:\s*[-–]\s*(?:(?:19|20)\d\d)?)?\)?\s*$/, '').trim() || splitBy(text).title;
  const s = await getJson<TvMaze>(`https://api.tvmaze.com/singlesearch/shows?q=${q(title)}&embed=cast`, timeoutMs);
  if (!s?.name || alike(title, s.name) < 0.75) return null;
  const from = s.premiered?.slice(0, 4);
  const to = s.ended?.slice(0, 4);
  const year = from ? (s.status === 'Ended' ? (to && to !== from ? `${from}–${to}` : from) : `${from}–`) : undefined;
  const by = s.network?.name ?? s.webChannel?.name;
  const cast = [...new Set((s._embedded?.cast ?? []).map((c) => c.person?.name).filter((n): n is string => !!n))].slice(0, 4);
  return {
    medium: 'show',
    title: s.name,
    ...(by ? { by } : {}),
    ...(year ? { year } : {}),
    detail: [(s.genres ?? []).slice(0, 3).join(', '), s.status === 'Running' ? 'still running' : '', s.rating?.average ? `rated ${s.rating.average}/10` : ''].filter(Boolean).join(' · '),
    ...(s.summary ? { blurb: clip(s.summary.replace(/<[^>]+>/g, ' '), 280) } : {}),
    ...(s.image?.medium ? { art: s.image.medium } : {}),
    ...(cast.length ? { cast } : {}),
    links: [
      { label: 'Where to watch', url: whereToWatch(s.name) },
      ...(s.externals?.imdb ? [{ label: 'IMDb', url: `https://www.imdb.com/title/${s.externals.imdb}/` }] : []),
      { label: 'Trailer', url: youtube(`${s.name} series trailer`) },
      ...(s.officialSite ? [{ label: 'Official site', url: s.officialSite }] : []),
    ],
    source: 'tvmaze',
  };
}

interface WikiSummary {
  type?: string; title?: string; description?: string; extract?: string; wikibase_item?: string;
  thumbnail?: { source: string }; content_urls?: { desktop?: { page?: string } };
}

async function movie(text: string, timeoutMs: number): Promise<TitleInfo | null> {
  const { title, by } = splitBy(text);
  // A year after the title ("Dune 2021") picks the film; "Blade Runner 2049" is not one.
  const y = title.match(/\(?\b((?:19|20)\d\d)\b\)?\s*$/);
  const yearSaid = y && Number(y[1]) <= new Date().getFullYear() + 1 ? y[1] : undefined;
  const bare = yearSaid ? title.slice(0, y!.index).trim() || title : title;
  // The page is usually where the title says ("Arrival (film)", "Dune (2021 film)", "Inception"):
  // those are tried first, and the search only when none of them is a film.
  // (the plain title first: most films live there, and a page that exists is the cheapest to ask for)
  const guesses = [...(yearSaid ? [`${bare} (${yearSaid} film)`] : []), bare, `${bare} (film)`];
  const tried = new Set<string>();
  const pages = async function* (): AsyncGenerator<string> {
    for (const g of guesses) yield g;
    const found = await getJson<{ query?: { search?: { title: string }[] } }>(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=4&format=json&origin=*&srsearch=${q(`${bare} ${yearSaid ?? ''} ${by} film`.replace(/\s+/g, ' '))}`, timeoutMs).catch(() => null);
    for (const hit of found?.query?.search ?? []) if (alike(bare, hit.title) >= 0.75) yield hit.title;
  };
  for await (const pageTitle of pages()) {
    if (tried.has(pageTitle)) continue;
    tried.add(pageTitle);
    const hit = { title: pageTitle };
    const s = await getJson<WikiSummary>(`https://en.wikipedia.org/api/rest_v1/page/summary/${q(hit.title.replace(/ /g, '_'))}`, timeoutMs).catch(() => null);
    // Wikipedia's one-line description says what it is: "2010 film by Christopher Nolan".
    if (!s || s.type === 'disambiguation' || alike(bare, s.title ?? '') < 0.75 || !/\b(film|movie)\b/i.test(s.description ?? '') || /\b(series|franchise|soundtrack|score)\b/i.test(s.description ?? '')) continue;
    const year = s.description!.match(/\b(18|19|20)\d\d\b/)?.[0] ?? hit.title.match(/\((\d{4}) film\)/)?.[1] ?? s.extract?.match(/\b(?:18|19|20)\d\d\b/)?.[0];
    if (yearSaid && year && yearSaid !== year) continue;
    const director = s.description!.match(/\bby\s+(.+)$/i)?.[1] ?? s.extract?.match(/\bdirected by ((?:[A-Z][\p{L}.'-]+)(?: (?:[a-z]{2,3} )?[A-Z][\p{L}.'-]+){0,3})/u)?.[1];
    const name = (s.title ?? hit.title).replace(/\s*\((?:\d{4}\s+)?film\)$/i, '');
    const page = s.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${q(hit.title.replace(/ /g, '_'))}`;
    let imdb = '';
    if (s.wikibase_item) {
      // The film's IMDb page, from Wikidata; without it the link is an IMDb search.
      const wd = await getJson<{ claims?: { P345?: { mainsnak?: { datavalue?: { value?: string } } }[] } }>(
        `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${q(s.wikibase_item)}&property=P345&format=json&origin=*`, timeoutMs).catch(() => null);
      imdb = wd?.claims?.P345?.[0]?.mainsnak?.datavalue?.value ?? '';
    }
    return {
      medium: 'movie',
      title: name,
      ...(director ? { by: director } : {}),
      ...(year ? { year } : {}),
      detail: (s.description ?? '').replace(/^\d{4}\s+/, '').replace(/\s+by\s+.+$/i, '').replace(/^film$/i, ''),
      ...(s.extract ? { blurb: clip(s.extract, 280) } : {}),
      ...(s.thumbnail?.source ? { art: s.thumbnail.source } : {}),
      links: [
        { label: 'Where to watch', url: whereToWatch(name) },
        { label: 'IMDb', url: /^tt\d+$/.test(imdb) ? `https://www.imdb.com/title/${imdb}/` : `https://www.imdb.com/find/?s=tt&q=${q(name)}` },
        { label: 'Trailer', url: youtube(`${name} ${year ?? ''} trailer`.replace(/\s+/g, ' ')) },
        { label: 'Wikipedia', url: page },
      ],
      source: 'wikipedia',
    };
  }
  return null;
}

/** Look a named song, film or show up. Null when the catalogues have nothing that matches. */
export async function titleLookup(text: string, kind: TitleKind, timeoutMs = 8_000): Promise<TitleInfo | null> {
  return kind === 'song' ? song(text, timeoutMs) : kind === 'show' ? show(text, timeoutMs) : movie(text, timeoutMs);
}

/** What to search the videos for: the song itself, or the trailer. */
export function titleVideoQuery(info: TitleInfo): string {
  return info.medium === 'song' || info.medium === 'album' || info.medium === 'app' ? `${info.title} ${info.by ?? ''}`.trim() : `${info.title} ${info.year?.slice(0, 4) ?? ''} ${info.medium === 'show' ? 'series ' : ''}trailer`.replace(/\s+/g, ' ');
}

/** Was this title said? A small brain will name a film nobody mentioned; a title card needs
 *  most of the title's own words in the talk it came from. */
export function titleSaid(text: string, talk: string): boolean {
  const title = keyWords(splitBy(text).title.replace(/\(?\b(?:19|20)\d\d\b.*$/, ''));
  if (!title.length) return false;
  const said = new Set(words(talk));
  return title.filter((w) => said.has(w)).length / title.length >= 0.6;
}

/**
 * A song asked for in free text, the way a listener types it in a chat: "play clocks by
 * coldplay pls", "Dreams Fleetwood Mac", "can we get some purple rain". Looser than a lookup of
 * a title that was named, so it wants a sign that it is a request at all: the words "play" or
 * "request", or the artist beside the title. "love this space" is not a song request even
 * though some song is surely called that.
 */
export async function songRequest(text: string, timeoutMs = 8_000): Promise<TitleInfo | null> {
  const flat = text.replace(/https?:\/\/\S+/g, ' ').replace(/[@#]\w+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!flat || flat.split(' ').length > 14) return null;
  const VERB = /^(?:(?:hey|hi|yo|ok|okay)[,\s]+)?(?:(?:can|could|will|would)\s+(?:you|we|u|i)\s+)?(?:please\s+|pls\s+|plz\s+)?(?:play|song request:?|request(?:ing)?:?|i(?:'d| would)? (?:like to )?request|put on|spin|queue(?: up)?|(?:get|hear)(?: some)?)\s+/i;
  const hadVerb = VERB.test(flat);
  const asked = flat.replace(VERB, '').replace(/\b(?:please|pls|plz|thanks|thank you|ty|next|for me|the song)\b/gi, ' ').replace(/[^\p{L}\p{N}'&\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  const a = keyWords(asked);
  if (!a.length) return null;
  const direct = await song(asked, timeoutMs).catch(() => null);
  if (direct && (hadVerb || / by | - /i.test(` ${asked} `))) return direct;
  const data = await getJson<{ results?: ITunes[] }>(`https://itunes.apple.com/search?term=${q(asked)}&media=music&entity=song&limit=8`, timeoutMs).catch(() => null);
  for (const r of data?.results ?? []) {
    if (!r.trackName || !r.artistName) continue;
    const t = keyWords(r.trackName), by = keyWords(r.artistName);
    const titleIn = t.filter((w) => a.includes(w)).length / t.length;
    const artistIn = by.filter((w) => a.includes(w)).length / by.length;
    const covered = a.filter((w) => t.includes(w) || by.includes(w)).length / a.length;
    // the whole title is there, what was typed is nearly all title and artist, and it reads as a request
    if (titleIn >= 0.99 && covered >= 0.7 && (artistIn >= 0.5 || hadVerb)) return song(`${r.trackName} by ${r.artistName}`, timeoutMs).catch(() => null);
  }
  return null;
}
