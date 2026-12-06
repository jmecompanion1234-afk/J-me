import type { DecayParams, EngineEvent, ImageResult, ItemKind, Mode, QueueItem, SearchResult, TitleInfo, TitleKind, TranscriptSegment, VideoResult } from './types.ts';
import { DEFAULT_DECAY, isTitleKind } from './types.ts';
import { Transcript } from './transcript.ts';
import { Queue } from './queue.ts';
import { Anticipator, answerPrompt, DEFAULT_ANTICIPATOR, type AnticipatorOptions } from './anticipator.ts';
import { webSearch } from './providers/web.ts';
import { wikiLookup } from './providers/wiki.ts';
import { commonsImages } from './providers/images.ts';
import { youtubeSearch } from './providers/video.ts';
import { songRequest, splitBy, titleLookup, titleSaid, titleVideoQuery } from './providers/titles.ts';
import { findNumberIssues, hasFigure } from './numbers.ts';
import { findCues, cleanCue, type Cue } from './cues.ts';
import type { DocSearch } from './providers/docindex.ts';

export interface EngineOptions {
  mode: Mode;
  decay?: Partial<DecayParams>;
  anticipator?: Partial<AnticipatorOptions>;
  /** seconds of transcript the anticipator sees */
  windowSec: number;
  /** seconds of transcript time between anticipator calls */
  anticipateEvery: number;
  /** spend web calls on staged items (off in a dry backtest) */
  fetchWeb: boolean;
  /** answer prompt items with the local model when staged */
  answerPrompts: boolean;
  /** the person's own documents; searched first for every card */
  docs?: DocSearch;
  /** the web lookup for a staged item; default: Wikipedia card for lookups plus a DuckDuckGo search */
  search?: SearchFn;
  /** pictures for the image strip, fetched with the results (off in a dry backtest) */
  fetchImages: boolean;
  /** the image lookup; default: Wikimedia Commons */
  images?: ImageFn;
  /** videos for the video strip, fetched with the results (off in a dry backtest) */
  fetchVideos: boolean;
  /** the video lookup; default: YouTube's results page */
  videos?: VideoFn;
  /** the catalogue lookup for a song, film or show that was named; default: iTunes, TVMaze, Wikipedia */
  titles?: TitleFn;
  /** what is playing, for the brain: the page's title, author and description */
  context?: string;
}

export type TitleFn = (text: string, kind: TitleKind) => Promise<TitleInfo | null>;
export type SearchFn = (query: string, kind: ItemKind) => Promise<SearchResult[]>;
export type ImageFn = (query: string, kind: ItemKind) => Promise<ImageResult[]>;
export const defaultImages: ImageFn = (query) => commonsImages(query, 4);
export type VideoFn = (query: string, kind: ItemKind) => Promise<VideoResult[]>;
export const defaultVideos: VideoFn = (query, kind) => youtubeSearch(query, kind === 'media' ? 6 : 3);

/** The Node default. A named thing gets its Wikipedia card first; everything gets the web.
 *  Either may fail (offline, a search engine challenge): the other still answers. */
export const defaultSearch: SearchFn = async (query, kind) => {
  const [wiki, web] = await Promise.allSettled([
    kind === 'lookup' ? wikiLookup(query, 2) : Promise.resolve([] as SearchResult[]),
    webSearch(query, 5),
  ]);
  const out: SearchResult[] = [];
  if (wiki.status === 'fulfilled') out.push(...wiki.value);
  if (web.status === 'fulfilled') out.push(...web.value);
  if (!out.length && kind !== 'lookup') out.push(...(await wikiLookup(query, 1).catch(() => [] as SearchResult[])));
  if (!out.length && web.status === 'rejected') throw web.reason;
  return out;
};

/** Where J-me lives, for its own card. */
export const J_ME_REPO = 'https://github.com/jmecompanion1234-afk/J-me';
export const J_ME_DOWNLOAD = `${J_ME_REPO}/releases/latest`;

export const DEFAULT_ENGINE: EngineOptions = {
  mode: 'room',
  windowSec: 60,
  anticipateEvery: 15,
  fetchWeb: true,
  answerPrompts: true,
  fetchImages: true,
  fetchVideos: true,
};

/**
 * The core loop, independent of where transcript segments come from and of how time passes.
 * Live mode feeds wall-clock segments and ticks once a second; backtest feeds a file and
 * advances the clock itself.
 */
export class Engine {
  readonly opts: EngineOptions;
  readonly transcript = new Transcript();
  readonly queue: Queue;
  readonly anticipator: Anticipator;
  now = 0;
  private listeners: ((ev: EngineEvent) => void)[] = [];
  private lastAnticipate = -Infinity;
  private anticipating: Promise<void> | null = null;
  private pendingFetches = new Set<Promise<void>>();
  /** when the queue was paused (the transcript keeps flowing), or null */
  pausedAt: number | null = null;
  stats = { anticipatorCalls: 0, anticipatorMs: 0, candidates: 0, fetches: 0 };

  constructor(opts: Partial<EngineOptions> = {}) {
    this.opts = { ...DEFAULT_ENGINE, ...opts };
    this.queue = new Queue({ ...DEFAULT_DECAY[this.opts.mode], ...(this.opts.decay ?? {}) });
    this.anticipator = new Anticipator({ ...DEFAULT_ANTICIPATOR, ...(this.opts.anticipator ?? {}) });
    this.queue.on((ev) => this.emit(ev));
    this.queue.onStage = (item) => this.stage(item);
  }

  on(l: (ev: EngineEvent) => void): void {
    this.listeners.push(l);
  }

  private emit(ev: EngineEvent): void {
    for (const l of this.listeners) l(ev);
  }

  status(text: string): void {
    this.emit({ type: 'status', now: this.now, text });
  }

  private lastListen: { segments: TranscriptSegment[]; cards: QueueItem[] } | null = null;
  private cardsOf(since: number): QueueItem[] {
    const seen = new Set<string>();
    return [...this.queue.history, ...this.queue.snapshot()].filter((i) => i.born >= since - 1 && !seen.has(i.id) && !!seen.add(i.id)).sort((a, b) => a.born - b.born);
  }

  /** What was said in this listen (or, before the next one has begun, in the last), as a text
   *  to keep: each line with its time, then the cards that came up and their first link. */
  record(): { text: string; lines: number } {
    const live = this.transcript.segments;
    const segments = live.length ? live : this.lastListen?.segments ?? [];
    if (!segments.length) return { text: '', lines: 0 };
    const cards = live.length ? this.cardsOf(live[0].t0) : this.lastListen?.cards ?? [];
    const t0 = segments[0].t0;
    const at = (t: number) => { const s = Math.max(0, Math.round(t - t0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `[${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}]`; };
    const out = ['J-me transcript', `Length: ${at(segments[segments.length - 1].t1).slice(1, -1)}`, ''];
    for (const s of segments) out.push(`${at(s.t0)} ${s.speaker ? `${s.speaker}: ` : ''}${s.text.trim()}`);
    if (cards.length) {
      out.push('', 'What came up', '');
      for (const c of cards) {
        const name = c.info ? `${c.info.title}${c.info.by ? ` · ${c.info.by}` : ''}` : c.text;
        const link = c.info?.copy ?? c.info?.links[0]?.url ?? c.results?.[0]?.url ?? '';
        out.push(`${at(c.born)} ${name}${c.why ? `  (${c.why})` : ''}${link ? `\n        ${link}` : ''}`);
      }
    }
    return { text: out.join('\n') + '\n', lines: segments.length };
  }

  /** A fresh listen: everything live goes to history, the transcript empties, the queue shows empty. */
  reset(): void {
    this.queue.close(this.now);
    // the listen that just ended can still be saved, until the next one has something to say
    if (this.transcript.segments.length) this.lastListen = { segments: [...this.transcript.segments], cards: this.cardsOf(this.transcript.segments[0].t0) };
    this.transcript.segments.length = 0;
    this.lastAnticipate = -Infinity;
    this.emit({ type: 'queue', now: this.now, items: [] });
  }

  /** Feed one transcript segment. Returns the anticipator promise if one was started. */
  addSegment(seg: TranscriptSegment): Promise<void> | null {
    this.transcript.add(seg);
    this.now = Math.max(this.now, seg.t1);
    this.emit({ type: 'segment', segment: seg });
    this.checkNumbers(seg);
    this.checkCues(seg);
    if (this.pausedAt === null && this.now - this.lastAnticipate >= this.opts.anticipateEvery && !this.anticipating) {
      this.lastAnticipate = this.now;
      this.anticipating = this.anticipate().finally(() => (this.anticipating = null));
      return this.anticipating;
    }
    return null;
  }

  /** Advance the clock and rescore. Held still while paused: the transcript still arrives. */
  tick(now: number): void {
    this.now = Math.max(this.now, now);
    if (this.pausedAt !== null) return;
    this.queue.tick(this.now, this.transcript.windowTerms(this.now, this.opts.windowSec), (t) => this.transcript.termsSince(t));
    this.emit({ type: 'queue', now: this.now, items: this.queue.snapshot() });
  }

  /** Hold the queue (no decay, no new cards) while the transcript keeps flowing, so the cards
   *  can be read and dug into. */
  pause(): void {
    if (this.pausedAt !== null) return;
    this.pausedAt = this.now;
    this.emit({ type: 'paused', now: this.now, paused: true });
    this.status('paused: the cards hold still, the transcript keeps going');
  }

  /** Let it run again, and catch up: the brain reads what was said during the pause. */
  resume(): Promise<void> | null {
    if (this.pausedAt === null) return null;
    const held = Math.max(0, this.now - this.pausedAt);
    this.pausedAt = null;
    this.queue.shift(held);
    this.emit({ type: 'paused', now: this.now, paused: false });
    this.emit({ type: 'queue', now: this.now, items: this.queue.snapshot() });
    if (held < 10) return null;
    this.status(`catching up on ${Math.round(held)} s`);
    this.lastAnticipate = this.now;
    // Everything said during the pause (capped), and room for more items than a normal pass.
    this.anticipating = this.anticipate(Math.min(held + 10, 600), Math.min(8, this.anticipator.opts.maxItems + 3)).finally(() => (this.anticipating = null));
    return this.anticipating;
  }

  /** The calculator: a segment whose own numbers contradict each other becomes a card at once,
   *  no model involved. The last two segments are checked together (a sentence can span a cut). */
  private lastChecked = '';
  /** A cue whose sentence ended before the question ("Let's ask Perplexity." …"Did it predict eclipses?"). */
  private pendingCue: { cue: Cue; until: number } | null = null;

  /** Spoken cues ("let's ask Perplexity…", "pull up a picture of…") become cards at once, pinned. */
  private checkCues(seg: TranscriptSegment): void {
    const cues = findCues(seg.text);
    if (!cues.length && this.pendingCue && this.now <= this.pendingCue.until) {
      const text = cleanCue(seg.text);
      const cue = this.pendingCue.cue;
      this.pendingCue = null;
      if (text) this.admitCue({ ...cue, text }, seg);
      return;
    }
    for (const cue of cues) {
      if (!cue.text) { this.pendingCue = { cue, until: this.now + 12 }; continue; }
      this.pendingCue = null;
      this.admitCue(cue, seg);
    }
  }

  private admitCue(cue: Cue, seg: TranscriptSegment): void {
    // "Pull up the J-me download page": J-me's own card. (The ear hears the name several ways.)
    if (cue.kind === 'lookup' && /\b(j[\s-]?me|jamie|jaime|jaymie|jay[\s-]?me|g[\s-]?me)\b.*\b(download|github|git ?hub|page|link|website|site|app)\b/i.test(cue.text)) {
      this.share(`asked out loud ("${cue.phrase}")`, [seg]);
      return;
    }
    const names = { chatgpt: 'ChatGPT', claude: 'Claude', perplexity: 'Perplexity' } as const;
    // "Pull up the song Hey Jude", "look up the movie Arrival": a title, looked up as one.
    const named = cue.kind === 'lookup' ? cue.text.match(/^(?:the\s+)?(song|track|album|movie|film|show|series|tv show)\s+(?:called\s+)?(\S.*)$/i) : null;
    const titleKind: TitleKind | null = named ? (/song|track|album/i.test(named[1]) ? 'song' : /movie|film/i.test(named[1]) ? 'movie' : 'show') : null;
    const kind: ItemKind = titleKind ?? (cue.kind === 'ask' ? 'prompt' : cue.kind === 'lookup' ? 'lookup' : 'search');
    const why = cue.kind === 'ask' ? `asked out loud, for ${names[cue.service ?? 'chatgpt']} ("${cue.phrase}")`
      : cue.kind === 'images' ? `asked out loud for a picture ("${cue.phrase}")`
      : cue.kind === 'videos' ? `asked out loud for a video ("${cue.phrase}")`
      : `asked out loud ("${cue.phrase}")`;
    const [item] = this.queue.admit([{ kind, text: named ? named[2] : cue.text, why, confidence: 1, ...(cue.service ? { service: cue.service } : {}), ...(cue.kind === 'images' || cue.kind === 'videos' ? { wants: cue.kind } : {}) }], [seg], this.now, true);
    if (item) {
      this.queue.pin(item.id, this.now);
      this.stage(item);
    }
  }

  private checkNumbers(seg: TranscriptSegment): void {
    const prev = this.transcript.segments[this.transcript.segments.length - 2];
    const texts = [seg.text, prev ? `${prev.text} ${seg.text}` : ''].filter(Boolean);
    for (const text of texts) {
      for (const issue of findNumberIssues(text)) {
        const key = issue.calc;
        if (this.lastChecked === key) continue;
        this.lastChecked = key;
        const [item] = this.queue.admit([{ kind: 'math', text: `Do the numbers add up? ${issue.claim.slice(0, 140)}`, why: 'the calculator', confidence: 1 }], [prev, seg].filter((x): x is TranscriptSegment => !!x), this.now);
        if (item) {
          item.answer = issue.calc;
          item.sources = ['calculator'];
          this.queue.pin(item.id, this.now); // a flag stays up until the person takes it down
          this.status('⚠ the numbers do not add up');
        }
      }
    }
  }

  async anticipate(windowSec = this.opts.windowSec, maxItems?: number): Promise<void> {
    const at = this.now;
    const window = this.transcript.window(at, windowSec);
    const text = this.transcript.windowText(at, windowSec);
    const queued = this.queue.snapshot().map((i) => i.text);
    const t0 = Date.now();
    try {
      const names = this.opts.docs?.ready ? this.opts.docs.names() : [];
      const context = [this.opts.context ?? '', names.length ? `Documents on hand (the person's own files; when the talk touches what one likely contains, propose a lookup in its terms): ${names.slice(0, 30).join(', ')}${names.length > 30 ? ` and ${names.length - 30} more` : ''}` : ''].filter(Boolean).join('\n');
      const cands = await this.anticipator.propose(text, queued, this.opts.mode, context || undefined, maxItems);
      this.stats.anticipatorCalls++;
      this.stats.anticipatorMs += Date.now() - t0;
      this.stats.candidates += cands.length;
      this.status(`thought of ${cands.length} idea${cands.length === 1 ? '' : 's'} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      // Anchor on the last ~20 s: that is the moment that earned the items.
      const anchor = window.filter((s) => s.t1 >= at - 20);
      // A spoken figure is a priority: it stages without waiting for a recurrence.
      for (const c of cands) if (c.kind !== 'prompt' && hasFigure(c.text)) c.confidence = Math.max(c.confidence, 0.85);
      // A title that was named is what its card is for: it stages at once. (A title the
      // catalogues do not know is then looked up like any other named thing.)
      for (const c of cands) if (isTitleKind(c.kind) && titleSaid(c.text, text)) c.confidence = Math.max(c.confidence, 0.8);
      // A file name is not a card: small brains echo the "documents on hand" list.
      const lowerNames = new Set(names.map((n) => n.toLowerCase()));
      // A title nobody said is the brain's own association, not the talk's: no card.
      const kept = cands.filter((c) => !isTitleKind(c.kind) || titleSaid(c.text, text)).filter((c) => !lowerNames.has(c.text.toLowerCase()) && !/[\/].*\.\w{2,5}$|\.(md|txt|html?|json|csv|markdown)$/i.test(c.text));
      this.queue.admit(kept, anchor.length ? anchor : window, at);
    } catch (e) {
      this.emit({ type: 'error', now: at, text: `anticipator: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  /** Spend the network/LLM call for an item that crossed the staging threshold. */
  private stage(item: QueueItem): void {
    const p = (async () => {
      const results: SearchResult[] = [];
      const sources: string[] = [];
      try {
        if (this.opts.docs?.ready) {
          const r = this.opts.docs.search(item.text, 3);
          if (r.length) {
            results.push(...r);
            sources.push('docs');
          }
        }
        // A prompt is answered by the local brain (when allowed) AND searched, so the card has
        // links even where the brain is slow; the "ask your AI" button needs nothing fetched.
        const jobs: Promise<void>[] = [];
        if (item.sources?.[0] === 'plan') {
          // A link from the plan is its own result.
          this.queue.markReady(item.id, this.now);
          return;
        }
        if (item.kind === 'math' || item.info?.medium === 'app') {
          // The calculator already answered; nothing to fetch.
          item.results = [];
          item.images = [];
          item.videos = [];
          item.sources = item.kind === 'math' ? ['calculator'] : ['j-me'];
          this.queue.markReady(item.id, this.now);
          return;
        }
        if (item.kind === 'prompt' && this.opts.answerPrompts) {
          jobs.push((async () => {
            const fromDocs = results.filter((r) => r.source === 'docs').map((r) => `${r.title}: ${r.snippet}`);
            item.answer = await answerPrompt(this.anticipator.opts, item.text, this.transcript.windowText(this.now, 180), fromDocs);
            sources.push('local-llm');
          })());
        }
        // A song, film or show: the catalogue card first. The web search then asks for the thing
        // itself ("Arrival film"), and the videos for the song or the trailer.
        const title = isTitleKind(item.kind) ? item.kind : null;
        let videoQuery = item.text;
        let info: TitleInfo | null = null;
        if (title && this.opts.fetchWeb) {
          // (a request from the chat comes with its song already found)
          info = item.info ?? (await (this.opts.titles ?? titleLookup)(item.text, title).catch(() => null));
          if (info && info.source === 'spotify' && !info.art) {
            // A song from a playlist knows its own page; the catalogue adds the cover and the year.
            const more = await (this.opts.titles ?? titleLookup)(item.text, 'song').catch(() => null);
            if (more) info = { ...more, links: info.links, copy: info.copy, copyLabel: info.copyLabel, preview: info.preview ?? more.preview, source: info.source };
          }
          if (info) {
            item.info = info;
            sources.push(info.source);
            videoQuery = titleVideoQuery(info);
          }
        }
        const searchQuery = !title ? item.text : info ? (info.medium === 'song' || info.medium === 'album' ? `${info.by} ${info.medium === 'album' ? info.title + ' album' : 'musician'}` : `${info.title} ${info.year?.slice(0, 4) ?? ''} ${info.medium === 'show' ? 'TV series' : 'film'}`.replace(/\s+/g, ' ')) : `${splitBy(item.text).title} ${title === 'show' ? 'TV series' : title}`;
        if (this.opts.fetchWeb) {
          this.stats.fetches++;
          jobs.push((async () => {
            const found = await (this.opts.search ?? defaultSearch)(searchQuery, title ? 'lookup' : item.kind);
            results.push(...found);
            for (const r of found) if (!sources.includes(r.source)) sources.push(r.source);
          })());
        }
        // A spoken "pull up a picture of…" gets a full strip of pictures and no videos (and the
        // other way round); otherwise the usual few of each.
        const images: ImageResult[] = [];
        // (a title's picture is its cover or poster, not whatever shares its name)
        const wantImages = this.opts.fetchImages && this.opts.fetchWeb && item.kind !== 'prompt' && item.wants !== 'videos' && !title;
        if (wantImages) {
          const fetchImages = item.wants === 'images' ? (q: string) => commonsImages(q, 8) : (q: string) => (this.opts.images ?? defaultImages)(q, item.kind);
          jobs.push(fetchImages(item.text).then((found) => { images.push(...found); }, () => {}));
        }
        const videos: VideoResult[] = [];
        const wantVideos = this.opts.fetchVideos && this.opts.fetchWeb && item.kind !== 'prompt' && item.wants !== 'images';
        if (wantVideos) {
          const fetchVideos = item.wants === 'videos' ? (q: string) => youtubeSearch(q, 6) : (q: string) => (this.opts.videos ?? defaultVideos)(q, item.kind);
          jobs.push(fetchVideos(videoQuery).then((found) => { videos.push(...found); }, () => {}));
        }
        const settled = await Promise.allSettled(jobs);
        // The Wikipedia card's own picture leads the strip when there is one.
        // (a film's or show's poster is already there; a song gets the artist's picture too)
        for (const r of results) if (r.image && !(info && info.medium !== 'song' && info.medium !== 'album') && !images.some((i) => i.url === r.image!.url)) images.unshift({ title: r.title, thumb: r.image.thumb, url: r.image.url, page: r.url, source: r.source });
        if (info?.art) images.unshift({ title: info.by ? `${info.title} · ${info.by}` : info.title, thumb: info.art, url: info.art, page: info.links[0]?.url ?? info.art, source: info.source });
        item.results = results;
        item.images = images;
        item.videos = videos;
        if (videos.length && !sources.includes('youtube')) sources.push('youtube');
        item.sources = sources;
        const failed = settled.find((x): x is PromiseRejectedResult => x.status === 'rejected');
        if (failed && !results.length && !item.answer && !videos.length && !info) throw failed.reason;
      } catch (e) {
        this.emit({ type: 'error', now: this.now, text: `stage "${item.text}": ${e instanceof Error ? e.message : String(e)}` });
        item.results = results;
        item.sources = sources;
      }
      this.queue.markReady(item.id, this.now);
    })();
    this.pendingFetches.add(p);
    p.finally(() => this.pendingFetches.delete(p));
  }

  /** A typed or spoken question from the operator: jumps the queue, pinned. */
  ask(text: string, by = 'the operator'): QueueItem | undefined {
    const [item] = this.queue.admit([{ kind: 'prompt', text, why: `asked by ${by}`, confidence: 1 }], this.transcript.window(this.now, 20), this.now, true);
    if (item) {
      this.queue.pin(item.id, this.now);
      this.stage(item);
    }
    return item;
  }

/** Something a listener typed (a chat beside a stream, the replies under a live post). A song
   *  asked for becomes a request card that stays up, with who asked; the same song asked for
   *  again adds the name to the card. A question becomes a question card. Anything else is chat. */
  async comment(who: string, text: string): Promise<QueueItem | undefined> {
    const said = text.replace(/\s+/g, ' ').trim().slice(0, 240);
    const name = who.replace(/^@/, '').replace(/[^\w.-]/g, '').slice(0, 30);
    if (!said) return undefined;
    const from = name ? `@${name}` : 'a listener';
    const info = this.opts.fetchWeb ? await songRequest(said).catch(() => null) : null;
    if (info) {
      const label = `${info.title} by ${info.by}`;
      const [item] = this.queue.admit([{ kind: 'song', text: label, why: `requested by ${from}`, confidence: 1 }], [], this.now, true);
      if (!item) {
        // the song is already up: from an earlier request, or from the plan
        const there = this.queue.snapshot().find((i) => i.kind === 'song' && i.text === label);
        if (there && !there.why.split(/, |; requested by |requested by /).includes(from)) {
          there.why += there.why.includes('requested by') ? `, ${from}` : `; requested by ${from}`;
          this.emit({ type: 'queue', now: this.now, items: this.queue.snapshot() });
        }
        return there;
      }
      item.info = info;
      this.queue.pin(item.id, this.now);
      this.stage(item);
      this.status(`song request from ${from}: ${label}`);
      return item;
    }
    if (/\?\s*$/.test(said) && said.split(' ').length >= 3) return this.ask(said, `${from} in the chat`);
    return undefined;
  }

/** J-me's own card: where to get it, with the link to copy and pass on. */
  share(why = 'asked for', anchor: TranscriptSegment[] = this.transcript.window(this.now, 20)): QueueItem | undefined {
    const [item] = this.queue.admit([{ kind: 'lookup', text: 'J-me: get it, or send it to a friend', why, confidence: 1 }], anchor, this.now, true);
    if (!item) return undefined;
    item.info = {
      medium: 'app',
      title: 'J-me',
      by: 'free and open source',
      detail: 'A private, on-device "pull that up" for any conversation. For Windows; the audio and the transcript stay on your computer.',
      art: 'icon.png',
      links: [{ label: 'Download for Windows', url: J_ME_DOWNLOAD, own: true }, { label: 'On GitHub', url: J_ME_REPO }],
      copy: J_ME_DOWNLOAD,
      source: 'j-me',
    };
    item.results = [];
    item.images = [];
    item.videos = [];
    item.sources = ['j-me'];
    this.queue.pin(item.id, this.now);
    this.queue.markReady(item.id, this.now);
    return item;
  }

/** Something the person got ready ahead (a song from the playlist, a topic, a question, a
   *  link): its card goes up pinned, when they open it or when the talk comes to it. */
  prepared(it: { kind: 'song' | 'prompt' | 'link' | 'lookup'; text: string; url?: string; info?: TitleInfo }, why = 'from your plan'): QueueItem | undefined {
    if (it.kind === 'prompt') return this.ask(it.text, 'you, in your plan');
    const [item] = this.queue.admit([{ kind: it.kind === 'song' ? 'song' : 'lookup', text: it.text, why, confidence: 1 }], [], this.now, true);
    if (!item) return this.queue.snapshot().find((i) => i.text === it.text);
    if (it.info) item.info = it.info;
    this.queue.pin(item.id, this.now);
    if (it.kind === 'link' && it.url) {
      item.results = [{ title: it.text, url: it.url, snippet: '', source: 'plan' }];
      item.images = [];
      item.videos = [];
      item.sources = ['plan'];
      this.queue.markReady(item.id, this.now);
    } else this.stage(item);
    return item;
  }

  pin(id: string): void {
    this.queue.pin(id, this.now);
  }

  unpin(id: string): void {
    this.queue.unpin(id, this.now);
  }

  /** An answer produced outside the stage path (a frontier model, on request). */
  setAnswer(id: string, answer: string, source: string): void {
    const it = this.queue.snapshot().find((i) => i.id === id);
    if (!it) return;
    it.answer = answer;
    it.sources = [...(it.sources ?? []).filter((s) => s !== source), source];
    this.emit({ type: 'item', now: this.now, item: it, change: 'ready' });
    this.emit({ type: 'queue', now: this.now, items: this.queue.snapshot() });
  }

  pull(id: string): QueueItem | undefined {
    return this.queue.pull(id, this.now);
  }

  /** Wait for in-flight anticipator and fetches (backtest end). */
  async drain(): Promise<void> {
    if (this.anticipating) await this.anticipating;
    await Promise.all([...this.pendingFetches]);
  }
}
