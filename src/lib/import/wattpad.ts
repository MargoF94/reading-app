// Wattpad stories saved as EPUBs. Wattpad has no downloads of its own, so these come from
// downloaders. They name the story by its number ("wattpad-376161798", or its address) and
// put a page of labelled details near the front: Author, Summary, Status, Genre (Wattpad's
// tags), Rating, Chapters, Published, Updated, Source. Labels are read wherever they are,
// "<strong>Author:</strong> …" in paragraphs or "<b>Status:</b> …<br>" in one block.
import { strFromU8 } from 'fflate';
import { LANGUAGES } from '../constants';
import type { ItemDraft } from '../drafts';
import { wattpadStoryId, wattpadStoryUrl } from '../fics';
import { textOf } from '../html';
import type { Ao3Rating } from '../types';

const LANG_CODES = new Set(LANGUAGES.map((l) => l.code));
const KNOWN = ['author', 'summary', 'description', 'status', 'chapters', 'published', 'updated', 'source', 'words'];

interface Field {
  text: string;
  href?: string;
}

/** "Author:" → "author". */
function labelOf(el: Element): string | undefined {
  if (!/^(b|strong)$/i.test(el.localName)) return undefined;
  return /^\s*([A-Za-z][A-Za-z ]{0,30}?)\s*:\s*$/.exec(el.textContent ?? '')?.[1].toLowerCase();
}

/** The text of some nodes, keeping their line breaks (a summary's lines). */
function textWithBreaks(nodes: Node[]): string {
  let out = '';
  const walk = (n: Node) => {
    if (n.nodeType === 3) out += n.nodeValue ?? '';
    if (n.nodeType !== 1) return;
    const el = n as Element;
    if (el.localName === 'br') {
      out += '\n';
      return;
    }
    const block = /^(p|div|blockquote|li|h\d)$/i.test(el.localName);
    if (block) out += '\n\n';
    el.childNodes.forEach(walk);
    if (block) out += '\n\n';
  };
  nodes.forEach(walk);
  return out
    .replace(/\r/g, '')
    .replace(/[ \t ]+\n/g, '\n')
    .replace(/\n[ \t ]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Every "Label: value" on a page, the first of each. */
export function labelledFields(doc: Document): Map<string, Field> {
  const fields = new Map<string, Field>();
  for (const el of doc.querySelectorAll('b, strong')) {
    const label = labelOf(el);
    if (!label || fields.has(label)) continue;
    const nodes: Node[] = [];
    for (let n = el.nextSibling; n && !(n.nodeType === 1 && labelOf(n as Element)); n = n.nextSibling) nodes.push(n);
    const link = nodes
      .map((n) => (n.nodeType !== 1 ? null : (n as Element).matches('a[href]') ? (n as Element) : (n as Element).querySelector('a[href]')))
      .find((a) => a);
    fields.set(label, { text: textWithBreaks(nodes), href: link?.getAttribute('href') ?? undefined });
  }
  return fields;
}

/** Words in a story's text. Languages written without spaces are counted word by word too. */
export function countWords(text: string, lang?: string): number {
  if (lang && /^(ja|zh|th|lo|km|my)/.test(lang) && typeof Intl.Segmenter === 'function') {
    let n = 0;
    for (const s of new Intl.Segmenter(lang, { granularity: 'word' }).segment(text)) if (s.isWordLike) n++;
    return n;
  }
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu)?.length ?? 0;
}

const number = (text?: string): number | undefined => {
  const m = text?.match(/\d[\d,.\s]*/)?.[0].replace(/[,.\s]/g, '');
  return m ? Number(m) : undefined;
};
const date = (text?: string): string | undefined => text?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
const list = (...texts: (string | undefined)[]): string[] => [
  ...new Set(
    texts
      .flatMap((t) => (t ?? '').split(/\s*[,\n]\s*/))
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

function rating(text?: string): Ao3Rating | undefined {
  if (!text) return undefined;
  if (/explicit/i.test(text)) return 'explicit';
  if (/mature/i.test(text)) return 'mature';
  if (/teen/i.test(text)) return 'teen';
  if (/everyone|general|all ages/i.test(text)) return 'general';
  return undefined;
}

/** The book's pages in reading order (by its spine), as names in the zip. */
function spinePages(files: Record<string, Uint8Array>, opfName: string, opf: Document): string[] {
  const dir = opfName.includes('/') ? opfName.slice(0, opfName.lastIndexOf('/') + 1) : '';
  const items = new Map(
    [...opf.getElementsByTagNameNS('*', 'item')].map((i) => [i.getAttribute('id') ?? '', i] as const),
  );
  const pages: string[] = [];
  for (const ref of opf.getElementsByTagNameNS('*', 'itemref')) {
    const item = items.get(ref.getAttribute('idref') ?? '');
    if (!item || /\bnav\b/.test(item.getAttribute('properties') ?? '')) continue;
    const parts = (dir + decodeURIComponent((item.getAttribute('href') ?? '').split('#')[0])).split('/');
    const path: string[] = [];
    for (const p of parts) {
      if (p === '..') path.pop();
      else if (p && p !== '.') path.push(p);
    }
    const name = path.join('/');
    if (files[name] && !pages.includes(name)) pages.push(name);
  }
  return pages.length ? pages : Object.keys(files).filter((n) => /\.x?html?$/i.test(n)).sort();
}

/** The fic in a Wattpad story's EPUB; undefined when the EPUB isn't one (of the text files in it). */
export function wattpadDraft(files: Record<string, Uint8Array>): ItemDraft | undefined {
  const opfName = Object.keys(files).find((n) => n.toLowerCase().endsWith('.opf'));
  if (!opfName) return undefined;
  const opf = new DOMParser().parseFromString(strFromU8(files[opfName]), 'application/xml');
  const dc = (tag: string) => [...opf.getElementsByTagNameNS('*', tag)].map((e) => textOf(e)).filter(Boolean);
  const pages = spinePages(files, opfName, opf);

  // The page of details: one of the first few, with several of the known labels.
  let about: { name: string; doc: Document; fields: Map<string, Field> } | undefined;
  for (const name of pages.slice(0, 3)) {
    const text = strFromU8(files[name]);
    if (!/<(b|strong)\b/i.test(text)) continue;
    const doc = new DOMParser().parseFromString(text, 'text/html');
    const fields = labelledFields(doc);
    if (KNOWN.filter((k) => fields.has(k)).length >= 2) {
      about = { name, doc, fields };
      break;
    }
  }
  const field = (...labels: string[]) => labels.map((l) => about?.fields.get(l)).find((f) => f?.text || f?.href);
  const source = field('source', 'url', 'link');
  const story =
    [...dc('identifier'), ...dc('source')].map((v) => /^wattpad-(\d+)$/i.exec(v)?.[1] ?? wattpadStoryId(v)).find(Boolean) ??
    wattpadStoryId(source?.href) ??
    wattpadStoryId(source?.text);
  if (!story) return undefined;

  const title = dc('title')[0] || textOf(about?.doc.querySelector('h1')) || undefined;
  const lang = dc('language')[0]?.slice(0, 2).toLowerCase();
  const language = lang && LANG_CODES.has(lang) ? lang : undefined;
  const author = field('author', 'by')?.text.replace(/^by\s+/i, '').trim();
  const status = field('status')?.text ?? '';
  const complete = /complete/i.test(status) && !/incomplete|in.?progress|ongoing/i.test(status);
  const chapters = number(field('chapters', 'parts')?.text) ?? pages.filter((p) => p !== about?.name).length;
  const updated = date(field('updated')?.text);
  const url = [source?.href, source?.text].find((u) => wattpadStoryId(u) === story) ?? wattpadStoryUrl(story);

  // Its length: from the details when they say, otherwise counted from the chapters.
  let words = number(field('words')?.text);
  if (words === undefined) {
    words = 0;
    for (const name of pages) {
      if (name === about?.name) continue;
      // A space before each paragraph and heading, so "<h1>One</h1><p>The…" isn't one word "OneThe".
      const html = strFromU8(files[name]).replace(/<(?:\/?(?:p|div|h[1-6]|li|blockquote|section|tr|td|th|dd|dt)|br)\b/gi, ' $&');
      words += countWords(new DOMParser().parseFromString(html, 'text/html').body?.textContent ?? '', language);
    }
  }

  return {
    type: 'fic',
    source: 'Wattpad EPUB',
    title,
    authors: author ? [author] : dc('creator'),
    language,
    description: field('summary', 'description')?.text || dc('description')[0] || undefined,
    genres: list(field('category', 'categories')?.text),
    wordCount: words || undefined,
    fic: {
      site: 'wattpad',
      workId: story,
      url,
      rating: rating(field('rating')?.text),
      warnings: [],
      categories: [],
      fandoms: [],
      relationships: [],
      characters: [],
      additionalTags: list(field('genre')?.text, field('tags')?.text),
      publishedDate: date(field('published')?.text),
      updatedDate: updated,
      completedDate: complete ? (date(field('completed')?.text) ?? updated) : undefined,
      complete,
      chaptersAvailable: chapters,
      chaptersTotal: complete ? chapters : undefined,
    },
  };
}
