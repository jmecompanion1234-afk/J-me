import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { SearchResult } from '../types.ts';
import { DocIndex, type DocSearch } from './docindex.ts';

/**
 * Local documents provider for Node: a folder of the person's files on this device (text,
 * markdown, HTML, JSON, CSV, PDF, Word .docx), so a meeting can pull up the internal doc instead
 * of (or beside) a web result. The index itself is DocIndex (platform-free); this walks the
 * folder and gets the text out of each file. Nothing here touches the network.
 */
const TEXT = /\.(md|markdown|txt|text|csv|tsv|json|log)$/i;
const HTML = /\.html?$/i;
const READABLE = /\.(md|markdown|txt|text|csv|tsv|json|log|html?|pdf|docx)$/i;
/** a file bigger than this is not a document to search by paragraph */
const MAX_BYTES = 60e6;

/** A long run of text with no blank line (a PDF page, a Word paragraph) in paragraph-sized pieces. */
function pieces(text: string, size = 700): string {
  return text.split(/\n\s*\n/).map((para) => {
    if (para.length <= size * 1.5) return para;
    const out: string[] = [];
    let cur = '';
    for (const sentence of para.split(/(?<=[.!?])\s+|\n/)) {
      if (cur && cur.length + sentence.length > size) { out.push(cur); cur = ''; }
      cur += (cur ? ' ' : '') + sentence;
    }
    if (cur) out.push(cur);
    return out.join('\n\n');
  }).join('\n\n');
}

function htmlText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/(script|style)>/gi, ' ')
    .replace(/<\/(p|div|h\d|li|tr|section|article)>|<br\s*\/?>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

/** The text of one file, in parts: a PDF gives one part per page, named for the page. */
async function textOf(file: string): Promise<{ heading?: string; text: string }[]> {
  if (TEXT.test(file)) return [{ text: await fs.readFile(file, 'utf8') }];
  if (HTML.test(file)) return [{ text: htmlText(await fs.readFile(file, 'utf8')) }];
  const data = await fs.readFile(file);
  if (/\.pdf$/i.test(file)) {
    const { extractText } = await import('unpdf');
    const { text } = await extractText(new Uint8Array(data), { mergePages: false });
    return text.map((t, i) => ({ heading: `page ${i + 1}`, text: pieces(t) }));
  }
  const mammoth = (await import('mammoth')).default;
  return [{ text: pieces((await mammoth.extractRawText({ buffer: data })).value) }];
}

export class LocalDocs implements DocSearch {
  private idx: DocIndex;
  root: string;
  /** files that looked like documents and gave no text (a scanned PDF, a damaged file) */
  unread: string[] = [];

  constructor(root: string) {
    this.root = root;
    this.idx = new DocIndex((f) => 'file:///' + path.join(root, f).replace(/\\/g, '/'));
  }

  get ready(): boolean {
    return this.idx.ready;
  }

  async index(): Promise<number> {
    this.idx.clear();
    this.unread = [];
    for (const f of await walk(this.root)) {
      const name = path.relative(this.root, f);
      let n = 0;
      try {
        if ((await fs.stat(f)).size <= MAX_BYTES) for (const part of await textOf(f)) n += this.idx.add(name, part.text, part.heading);
      } catch {}
      if (!n) this.unread.push(name);
    }
    return this.idx.finish();
  }

  names(): string[] {
    return this.idx.names();
  }

  search(query: string, max = 3): SearchResult[] {
    return this.idx.search(query, max);
  }
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: import('node:fs').Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    // "~$name.docx" is Word's lock file for a document that is open
    if (e.name.startsWith('.') || e.name.startsWith('~$') || e.name === 'node_modules' || e.name === 'J-me plan.md') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (READABLE.test(e.name)) out.push(p);
  }
  return out;
}
