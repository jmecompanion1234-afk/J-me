import type { TitleInfo } from './types.ts';
import { songRequest } from './providers/titles.ts';

/**
 * The plan: what the person got ready before the room opened. A playlist, the topics and
 * questions for a meeting or a show, links to have at hand, and a few lines on what it is all
 * for (which the brain reads as it listens). One line is one item:
 *
 *   https://open.spotify.com/playlist/…     every song on a public playlist (or an album, a track)
 *   Clocks by Coldplay                      a song
 *   Is the 2019 figure still right?         a question, for the AI
 *   https://example.com/agenda              a link
 *   the indemnity clause                    anything else: a thing to look up
 *
 * Items wait on a shelf. Opening one, or the talk coming to it, puts its card up, pinned.
 */
export interface PlanItem {
  kind: 'song' | 'prompt' | 'link' | 'lookup';
  text: string;
  /** a link's address; a song's own page on Spotify when the plan gave one */
  url?: string;
  /** what is already known about a song (from the playlist, or looked up) */
  info?: TitleInfo;
  /** its card has been put up in this listen */
  used?: boolean;
}

/** The plan's file in a documents folder. */
export const PLAN_FILE = 'J-me plan.md';

/** The plan as a file a person can read and write by hand. */
export function planText(notes: string, lines: string): string {
  return `# About\n\n${notes.trim()}\n\n# Plan\n\n${lines.trim()}\n`;
}
export function parsePlanText(text: string): { notes: string; lines: string } {
  const body = text.replace(/\r\n/g, '\n');
  const at = body.search(/^#\s*plan\s*$/im);
  if (at < 0) return { notes: '', lines: body.trim() };
  return { notes: body.slice(0, at).replace(/^#\s*about\s*$/im, '').trim(), lines: body.slice(at).replace(/^#\s*plan\s*$/im, '').trim() };
}

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const SPOTIFY = /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track)\/([A-Za-z0-9]+)/;
const q = encodeURIComponent;

interface SpotifyTrack { uri?: string; title?: string; subtitle?: string; duration?: number; audioPreview?: { url?: string } | null }
interface SpotifyEntity { name?: string; title?: string; uri?: string; subtitle?: string; duration?: number; artists?: { name?: string }[]; audioPreview?: { url?: string } | null; trackList?: SpotifyTrack[] }

const mmss = (ms?: number) => (ms ? `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}` : '');

function songItem(t: SpotifyTrack, from: string): PlanItem | null {
  const id = t.uri?.split(':').pop();
  if (!t.title || !id) return null;
  const by = (t.subtitle ?? '').replace(/ /g, ' ').trim();
  const url = `https://open.spotify.com/track/${id}`;
  return {
    kind: 'song',
    text: by ? `${t.title} by ${by}` : t.title,
    url,
    info: {
      medium: 'song',
      title: t.title,
      ...(by ? { by } : {}),
      detail: [from, mmss(t.duration)].filter(Boolean).join(' · '),
      ...(t.audioPreview?.url ? { preview: t.audioPreview.url } : {}),
      links: [{ label: 'Spotify', url, own: true }, { label: 'YouTube', url: `https://www.youtube.com/results?search_query=${q(`${t.title} ${by}`)}` }],
      copy: url,
      copyLabel: 'Copy Spotify link',
      source: 'spotify',
    },
  };
}

/** The songs behind a Spotify link (a public playlist, an album, one track). The page Spotify
 *  gives out for embedding lists them, with no account and no key. */
export async function spotifySongs(link: string, timeoutMs = 12_000): Promise<{ name: string; items: PlanItem[] }> {
  const m = link.match(SPOTIFY);
  if (!m) throw new Error('not a Spotify playlist, album or track link');
  const res = await fetch(`https://open.spotify.com/embed/${m[1]}/${m[2]}`, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': BROWSER } });
  if (!res.ok) throw new Error(`Spotify answered ${res.status} (is the playlist public?)`);
  const data = (await res.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!data) throw new Error('Spotify gave a page with no list in it');
  const entity = (JSON.parse(data[1]) as { props?: { pageProps?: { state?: { data?: { entity?: SpotifyEntity } } } } }).props?.pageProps?.state?.data?.entity;
  if (!entity) throw new Error('Spotify gave a page with no list in it (is the playlist public?)');
  const name = entity.name ?? entity.title ?? '';
  const tracks: SpotifyTrack[] = entity.trackList ?? [{ uri: entity.uri, title: entity.title ?? entity.name, subtitle: entity.subtitle ?? (entity.artists ?? []).map((a) => a.name).filter(Boolean).join(', '), duration: entity.duration, audioPreview: entity.audioPreview }];
  return { name, items: tracks.map((t) => songItem(t, m[1] === 'track' ? '' : name)).filter((x): x is PlanItem => !!x) };
}

/**
 * Read the plan's lines into items. A Spotify link is opened into its songs; a line that names
 * a song ("X by Y", "X - Y") is checked against the catalogue so it gets a song's card; the
 * rest is sorted by its shape. `say` hears how it is going; `problems` what could not be read.
 */
export async function readPlan(lines: string, say: (text: string) => void = () => {}): Promise<{ items: PlanItem[]; problems: string[] }> {
  const items: PlanItem[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  const add = (it: PlanItem) => { const k = `${it.kind}:${it.text.toLowerCase()}`; if (!seen.has(k)) { seen.add(k); items.push(it); } };
  for (const raw of lines.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
    if (!line || line.startsWith('#')) continue;
    if (SPOTIFY.test(line)) {
      say('reading the playlist…');
      try {
        const list = await spotifySongs(line);
        if (!list.items.length) problems.push(`${line}: no songs found`);
        for (const it of list.items) add(it);
      } catch (e) {
        problems.push(`${line}: ${e instanceof Error ? e.message : String(e)}`);
      }
    } else if (/^https?:\/\/\S+$/i.test(line)) add({ kind: 'link', text: line.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), url: line });
    else if (/\?\s*$/.test(line)) add({ kind: 'prompt', text: line });
    else if (/\s(?:by|-|–|—)\s/.test(line) && line.split(/\s+/).length <= 14) {
      // "Clocks by Coldplay" is a song when the catalogue says so; "Art by committee" is a topic.
      const info = await songRequest(line.replace(/\s[-–—]\s/, ' by ')).catch(() => null);
      add(info ? { kind: 'song', text: `${info.title} by ${info.by}`, info } : { kind: 'lookup', text: line });
    } else add({ kind: 'lookup', text: line.slice(0, 200) });
    if (items.length >= 300) { problems.push('only the first 300 items were kept'); break; }
  }
  return { items, problems };
}

/** Did the talk just come to this item? Its own words, said: all of a title of two words or
 *  more; a one-word title needs the artist beside it ("clocks" alone is only a word). */
export function planItemSaid(it: PlanItem, talk: string): boolean {
  if (it.kind === 'link') return false;
  const SKIP = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'to', 'for', 'by', 'is', 'it', 'what', 'how', 'why', 'does', 'do', 'did', 'was', 'are', 'that', 'this', 'with']);
  const words = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter((w) => w && !SKIP.has(w));
  const said = new Set(words(talk));
  const has = (ws: string[], share: number) => ws.length > 0 && ws.filter((w) => said.has(w)).length / ws.length >= share;
  if (it.kind === 'song' && it.info) {
    const title = words(it.info.title);
    const by = words(it.info.by ?? '');
    return has(title, 1) && (title.length >= 2 || has(by, 0.5));
  }
  const ws = words(it.text);
  return ws.length >= 2 && has(ws, it.kind === 'prompt' ? 0.7 : 1);
}
