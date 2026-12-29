// Runs inside reader-frame.html: shows the EPUB with foliate-js and talks to the
// reader page (its parent) with messages. The frame's Content Security Policy
// stops any scripts inside the book from running.
import { View, type OverlayRect, type RelocateDetail, type SearchResult, type TocItem } from 'foliate-js/view.js';
import { collapse, compare } from 'foliate-js/epubcfi.js';
import { findWords } from '../lib/highlights';
import {
  chapterTarget,
  CUSTOM_FONT,
  isJapanese,
  markStyle,
  readerCss,
  sentenceAt,
  THEME_COLORS,
  type FromFrame,
  type MarkStyle,
  type ReaderPrefs,
  type StartPlace,
  type TocEntry,
  type ToFrame,
} from '../lib/reader';
import type { HighlightColor } from '../lib/types';

const post = (m: FromFrame) => parent.postMessage(m, location.origin);

let view: View | null = null;
let file: File | null = null;
let prefs: ReaderPrefs | null = null;
let lang = '';
let annotations = new Map<string, HighlightColor | undefined>(); // saved quotes: place → highlight colour (none: light grey)
let words: string[] = []; // saved words, highlighted mint green wherever they appear
const WORD = 'word:'; // start of a word highlight's key: word:<n>:<the word>
const wordMarks = new Map<number, string[]>(); // the word highlights drawn in each chapter
let bookmarks: string[] = [];
let lastRelocate: RelocateDetail | null = null;
let annotationTapped = false;
let moveReason = ''; // why the page last changed, from the renderer (see open())
let shown = false; // the book has opened at its first place (so page changes now are moves)

// Where you are: the page last shown because you turned or went there (or the book opened
// there). The renderer can move the page without you, e.g. on an iPhone around selecting
// text or saving a quote; reading on from there would save that place as your progress
// (the start of the chapter, or of the whole book). Such a move is put back instead.
interface Place {
  cfi: string;
  start: string; // the page's first and last positions, as CFIs
  end: string;
  index: number; // its chapter (spine item)
  page: number; // its page in the chapter
}
let here: Place | null = null;
let restoring: Place | null = null; // going back there
let putBack = false; // the last move away was put back (a second one in a row is let through)

// Fonts: the bundled Literata (its CSS with absolute URLs, for the book's pages) and a
// font file loaded on this device.
let literataFaces = '';
let customFace = '';
let customUrl = '';
fetch(new URL('fonts/literata.css', location.href))
  .then((r) => (r.ok ? r.text() : ''))
  .then((css) => {
    literataFaces = css.replace(/url\('([^']+)'\)/g, (_, f) => `url('${new URL(`fonts/${f}`, location.href).href}')`);
    if (view?.renderer && prefs) view.renderer.setStyles(readerCss(prefs, lang, faces(prefs)));
  })
  .catch(() => {});

function faces(p: ReaderPrefs): string {
  return p.font === 'literata' ? literataFaces : p.font === 'custom' ? customFace : '';
}

function textOf(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') return String(Object.values(v)[0] ?? '');
  return '';
}

let wanted: ReaderPrefs | null = null; // latest settings, applied once the book is open

function applyPrefs(p: ReaderPrefs) {
  wanted = p;
  // While a book is still opening, open() applies the latest settings when it's ready.
  if (!view?.renderer) return;
  const before = prefs;
  prefs = p;
  if (before && before.theme !== p.theme) redrawMarks();
  document.body.style.background = THEME_COLORS[p.theme].bg;
  view.style.background = THEME_COLORS[p.theme].bg;
  // Side margins as padding around the book: the renderer's own gap runs along the
  // lines, which for vertical Japanese text would be top and bottom instead.
  view.style.boxSizing = 'border-box';
  view.style.padding = `0 ${p.margin}%`;
  const r = view.renderer;
  r.setAttribute('flow', p.layout === 'scroll' ? 'scrolled' : 'paginated');
  r.setAttribute('gap', '4%');
  r.setAttribute('margin', '44px');
  r.setAttribute('max-inline-size', '760px');
  // Changing the text direction needs the page laid out again from scratch.
  if (before && before.writing !== p.writing && isJapanese(lang) && file) {
    void open(file, view.lastLocation?.cfi, p);
    return;
  }
  r.setStyles(readerCss(p, lang, faces(p)));
}

function flatten(items: TocItem[] | undefined, depth = 0, out: TocEntry[] = []): TocEntry[] {
  for (const t of items ?? []) {
    if (t.href) out.push({ label: (t.label ?? '').trim() || 'Untitled', href: t.href, depth });
    flatten(t.subitems, depth + 1, out);
  }
  return out;
}

async function open(f: File, cfi: string | undefined, p: ReaderPrefs, start?: StartPlace) {
  wanted = p;
  view?.close();
  view?.remove();
  file = f;
  shown = false;
  here = null;
  restoring = null;
  putBack = false;
  wordMarks.clear();
  const v = document.createElement('foliate-view') as View;
  view = v;
  document.body.append(v);
  try {
    await v.open(f);
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    return;
  }
  const { book } = v;
  const language = book.metadata?.language;
  lang = (Array.isArray(language) ? language[0] : language) ?? '';
  if (view !== v) return; // another book (or the same one, re-laid out) was opened meanwhile
  prefs = null;
  applyPrefs(wanted ?? p);

  v.addEventListener('load', (e) => {
    const { doc, index } = (e as CustomEvent<{ doc: Document; index: number }>).detail;
    onLoad(doc, index);
  });
  // The renderer says why the page changed ('page', 'snap', 'scroll', 'navigation', or 'anchor'
  // when it was laid out again); the view's own event leaves that out. A capturing listener on
  // the renderer runs before the view's.
  v.renderer.addEventListener(
    'relocate',
    (e) => (moveReason = (e as CustomEvent<{ reason?: string }>).detail?.reason ?? ''),
    { capture: true },
  );
  v.addEventListener('relocate', (e) => onRelocate((e as CustomEvent<RelocateDetail>).detail));
  // Saved quotes and words are highlighted; again whenever a chapter is laid out.
  v.addEventListener('create-overlay', (e) => {
    const { index } = (e as CustomEvent<{ index: number }>).detail;
    void markQuotes().then(() => markWords(index));
  });
  v.addEventListener('draw-annotation', (e) => {
    const { draw, annotation } = (e as CustomEvent<{ draw: (f: unknown, o: unknown) => void; annotation: { color?: HighlightColor } }>).detail;
    draw(marker, style('quote', annotation?.color));
  });
  v.addEventListener('show-annotation', (e) => {
    annotationTapped = true;
    const { value } = (e as CustomEvent<{ value: string }>).detail;
    if (value.startsWith(WORD)) post({ type: 'word', word: value.slice(value.indexOf(':', WORD.length) + 1) });
    else post({ type: 'annotation', cfi: value });
  });
  // Links to other websites open outside the reader.
  v.addEventListener('external-link', (e) => {
    e.preventDefault();
    const href = (e as CustomEvent<{ href: string }>).detail.href;
    if (/^https?:/i.test(href)) window.open(href, '_blank', 'noopener');
  });

  const fractions = v.getSectionFractions();
  const toc = flatten(book.toc).map((t) => {
    try {
      const idx = book.resolveHref(t.href)?.index;
      return idx === undefined ? t : { ...t, fraction: fractions[idx] };
    } catch {
      return t;
    }
  });
  post({ type: 'opened', title: textOf(book.metadata?.title), language: lang || undefined, toc, rtl: book.dir === 'rtl' });
  // No saved place: start where progress was logged (a fic logged by chapter, at the next one).
  let at: string | { fraction: number } | undefined = cfi;
  if (!at && start) {
    const chapter = start.chaptersRead !== undefined ? chapterTarget(toc, start.chaptersRead, start.chapters) : undefined;
    at = chapter === 'end' ? { fraction: 1 } : (chapter ?? { fraction: start.fraction });
  }
  await v.init({ lastLocation: at, showTextStart: !at });
  if (view === v) shown = true;
}

// ---- highlights ----

const style = (kind: 'quote' | 'word', color?: HighlightColor) => markStyle(kind, (wanted ?? prefs)?.theme ?? 'sepia', color);

/** A highlighter mark over the text (one rounded box per line it covers). */
function marker(rects: OverlayRect[], s: MarkStyle): SVGElement {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('fill', s.fill);
  g.style.opacity = String(s.opacity);
  g.style.mixBlendMode = s.blend;
  for (const r of rects) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    el.setAttribute('x', String(r.left - 1));
    el.setAttribute('y', String(r.top));
    el.setAttribute('width', String(r.width + 2));
    el.setAttribute('height', String(r.height));
    el.setAttribute('rx', '3');
    g.append(el);
  }
  return g;
}

/**
 * Highlights saved quotes (all, or these), each in its colour. Words go on top of them
 * afterwards (see markWords), so a tap on a word inside a quote shows the word.
 */
function markQuotes(cfis: Iterable<string> = annotations.keys()): Promise<unknown> {
  // The colour rides along on the annotation, to 'draw-annotation'.
  const mark = (cfi: string) => ({ value: cfi, color: annotations.get(cfi) }) as { value: string };
  return Promise.all([...cfis].map((cfi) => view?.addAnnotation(mark(cfi)).catch(() => {})));
}

/** Highlights the saved words in a laid-out chapter (or every chapter on screen). */
function markWords(index?: number) {
  for (const { index: i, doc, overlayer } of view?.renderer.getContents() ?? []) {
    if ((index !== undefined && i !== index) || !doc || !overlayer) continue;
    for (const key of wordMarks.get(i) ?? []) overlayer.remove(key);
    const keys = findWords(doc, words).map(({ range, word }, n) => {
      const key = `${WORD}${n}:${word}`;
      overlayer.add(key, range, marker, style('word'));
      return key;
    });
    wordMarks.set(i, keys);
  }
}

/** Highlights drawn again (in the new theme's colours). */
function redrawMarks() {
  void markQuotes().then(() => markWords());
}

let selectionTimer: ReturnType<typeof setTimeout> | undefined;
let hadSelection = false;

/** Tells the reader page what is selected, with its place in the book and its sentence. */
function reportSelection(doc: Document, index: number) {
  const sel = doc.getSelection();
  const text = sel && !sel.isCollapsed && sel.rangeCount ? sel.toString().trim() : '';
  if (!text) {
    if (hadSelection) post({ type: 'selection', text: '' });
    hadSelection = false;
    return;
  }
  hadSelection = true;
  const range = sel!.getRangeAt(0);
  let cfi: string | undefined;
  try {
    cfi = view?.getCFI(index, range);
  } catch {
    cfi = undefined;
  }
  // The sentence: the selection's paragraph, cut at sentence ends around it.
  let sentence: string | undefined;
  const node = range.startContainer;
  const block = (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement)?.closest(
    'p, li, blockquote, dd, dt, td, h1, h2, h3, h4, h5, h6, div',
  );
  if (block) {
    const before = doc.createRange();
    before.setStart(block, 0);
    before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length;
    sentence = sentenceAt(block.textContent ?? '', start, start + range.toString().length);
  }
  post({ type: 'selection', text: text.slice(0, 5000), cfi, sentence });
}

/** Left third turns back (forward in right-to-left books), right third the other way, middle shows the controls. */
function tapAt(x: number) {
  const third = window.innerWidth / 3;
  if (prefs?.layout !== 'scroll' && x < third) void view?.goLeft();
  else if (prefs?.layout !== 'scroll' && x > third * 2) void view?.goRight();
  else post({ type: 'tap' });
}

function onLoad(doc: Document, index: number) {
  // The page itself getting focus (as an iPhone may do around selecting text) isn't somewhere
  // to show: the renderer would go to the start of the chapter. Links still get shown.
  doc.addEventListener(
    'focusin',
    (e) => {
      if (e.target === doc.body || e.target === doc.documentElement) e.stopPropagation();
    },
    { capture: true },
  );
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('selectionchange', () => {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => reportSelection(doc, index), 250);
  });
  doc.addEventListener('click', (e) => {
    if (e.defaultPrevented || (e.target as Element)?.closest?.('a[href]')) return;
    if (!doc.getSelection()?.isCollapsed) return;
    // A tap that only clears a selection doesn't also turn the page.
    if (hadSelection) {
      hadSelection = false;
      clearTimeout(selectionTimer);
      post({ type: 'selection', text: '' });
      return;
    }
    // Where the tap was on screen: the page's frame may be scrolled inside the renderer.
    const frame = doc.defaultView?.frameElement;
    const x = (frame?.getBoundingClientRect().left ?? 0) + e.clientX;
    // Taps on a highlighted quote or word open it instead (that handler runs alongside this one).
    setTimeout(() => {
      if (annotationTapped) annotationTapped = false;
      else tapAt(x);
    }, 0);
  });
}

// Taps in the margins around the book.
document.addEventListener('click', (e) => tapAt(e.clientX));

function bookmarkOn(pageRange: string): string | undefined {
  try {
    const start = collapse(pageRange);
    const end = collapse(pageRange, true);
    return bookmarks.find((b) => compare(start, b) <= 0 && compare(b, end) <= 0);
  } catch {
    return undefined;
  }
}

/**
 * Location numbers on the scale a Kindle uses (one per ~128 bytes of the book;
 * the renderer counts per 1,500), so they feel familiar. Approximate, not Kindle's own.
 */
function kindleLocation(d: RelocateDetail): { current: number; total: number } | undefined {
  if (!d.location?.total) return undefined;
  const total = Math.max(1, Math.round((d.location.total * 1500) / 128));
  return { current: Math.min(total, Math.max(1, Math.ceil(d.fraction * total))), total };
}

/** The page a move shows, to compare with where you are. */
function placeOf(d: RelocateDetail): Place | null {
  const r = view?.renderer;
  if (!r || !d.cfi || !d.section) return null;
  try {
    return { cfi: d.cfi, start: collapse(d.cfi), end: collapse(d.cfi, true), index: d.section.current, page: r.page };
  } catch {
    return null;
  }
}

/** Whether two pages show some of the same text. */
const overlaps = (a: Place, b: Place) => a.index === b.index && compare(b.start, a.end) <= 0 && compare(a.start, b.end) <= 0;

/**
 * Whether the page moved away from where you are without you moving it: laid out again on a
 * page that shares nothing with yours, or "turned" from somewhere else to a page not next to yours.
 */
function strayed(from: Place, to: Place, reason: string): boolean {
  // Laid out again: still showing some of your page. (In another chapter, it's one being
  // opened, on its way to where you're going.)
  if (reason === 'anchor') return to.index === from.index && !overlaps(from, to);
  // Turned: to the next or previous page (or the blank one between chapters).
  if (reason === 'page' || reason === 'snap') return to.index !== from.index || Math.abs(to.page - from.page) > 1;
  return false;
}

/** Goes back to your page; while a page is still turning that has to wait, so it's tried again. */
async function restore(target: Place) {
  const v = view;
  restoring = target;
  try {
    for (let i = 0; i < 10 && v && view === v; i++) {
      await v.goTo(target.cfi);
      const now = v.lastLocation && placeOf(v.lastLocation);
      if (now && overlaps(target, now)) return;
      await new Promise((r) => setTimeout(r, 150));
    }
  } finally {
    if (view === v) restoring = null;
  }
}

function onRelocate(d: RelocateDetail) {
  const place = placeOf(d);
  if (restoring) {
    // Going back to your page: only arriving there is reported.
    if (!place || !overlaps(restoring, place)) return;
  } else if (shown && here && place && prefs?.layout !== 'scroll' && strayed(here, place, moveReason) && !putBack) {
    // Not reported, and put back. If that doesn't work, the next move is let through.
    putBack = true;
    void restore(here);
    return;
  }
  putBack = false;
  if (place) here = place;
  lastRelocate = d;
  const r = view?.renderer;
  let pageCfi: string | undefined;
  try {
    pageCfi = collapse(d.cfi);
  } catch {
    pageCfi = undefined;
  }
  const paged = prefs?.layout !== 'scroll' && r && r.pages > 2;
  // Turned or jumped by the reader: not the book opening at its place, nor the same place
  // laid out again (new text size, window size).
  const moved = shown && moveReason !== 'anchor';
  post({
    type: 'relocate',
    moved,
    fraction: d.fraction,
    cfi: d.cfi,
    chapter: d.tocItem?.label?.trim() || undefined,
    chapterHref: d.tocItem?.href,
    // The renderer adds a blank page before and after each chapter.
    page: paged ? Math.min(Math.max(r.page, 1), r.pages - 2) : undefined,
    pages: paged ? r.pages - 2 : undefined,
    pageCfi,
    location: kindleLocation(d),
    // Paragraphs run together in the page's text; put a space back after sentence ends.
    excerpt:
      d.range
        ?.toString()
        .replace(/([.!?…"”’])(?=[\p{Lu}“"‘])/gu, '$1 ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120) || undefined,
    bookmark: bookmarkOn(d.cfi),
    end: d.fraction >= 0.995 || r?.atEnd === true,
  });
}

function onKey(e: KeyboardEvent) {
  if (!view) return;
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') void view.goLeft();
  else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') void view.goRight();
  else if (e.key === 'Escape') post({ type: 'key', key: e.key });
  else return;
  e.preventDefault();
}

let searchRun = 0;
async function search(query: string) {
  if (!view) return;
  const run = ++searchRun;
  let total = 0;
  try {
    for await (const r of view.search({ query }) as AsyncGenerator<SearchResult | 'done'>) {
      if (run !== searchRun) return;
      if (r === 'done') break;
      if (!r.subitems?.length) continue;
      const hits = r.subitems.slice(0, 200 - total).map((s) => ({ cfi: s.cfi, chapter: r.label ?? '', ...s.excerpt }));
      total += hits.length;
      post({ type: 'search-hits', hits });
      if (total >= 200) break;
    }
  } catch (err) {
    console.error(err);
  }
  if (run === searchRun) post({ type: 'search-done', total });
}

addEventListener('keydown', onKey);
addEventListener('message', (e: MessageEvent<ToFrame>) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  const m = e.data;
  switch (m.type) {
    case 'open':
      void open(m.file, m.cfi, m.prefs, m.start);
      break;
    case 'prefs':
      applyPrefs(m.prefs);
      break;
    case 'goto':
      void view?.goTo(m.target);
      break;
    case 'fraction':
      void view?.goToFraction(m.fraction);
      break;
    case 'turn':
      if (m.dir === 'left') void view?.goLeft();
      else if (m.dir === 'right') void view?.goRight();
      else if (m.dir === 'next') void view?.next();
      else void view?.prev();
      break;
    case 'search':
      void search(m.query);
      break;
    case 'annotations': {
      const next = new Map(m.marks.map((k) => [k.cfi, k.color] as const));
      for (const cfi of annotations.keys()) if (!next.has(cfi)) void view?.deleteAnnotation({ value: cfi }).catch(() => {});
      // New ones, and ones whose colour changed (drawn again over the old mark).
      const changed = [...next].filter(([cfi, color]) => !annotations.has(cfi) || annotations.get(cfi) !== color).map(([cfi]) => cfi);
      annotations = next;
      if (changed.length) void markQuotes(changed).then(() => markWords());
      break;
    }
    case 'words':
      words = m.words;
      markWords();
      break;
    case 'bookmarks':
      bookmarks = m.cfis;
      if (lastRelocate) onRelocate(lastRelocate);
      break;
    case 'font':
      if (customUrl) URL.revokeObjectURL(customUrl);
      customUrl = m.file ? URL.createObjectURL(m.file) : '';
      customFace = customUrl ? `@font-face { font-family: '${CUSTOM_FONT}'; src: url('${customUrl}'); font-display: swap; }` : '';
      if (view?.renderer && prefs) view.renderer.setStyles(readerCss(prefs, lang, faces(prefs)));
      break;
    case 'deselect':
      view?.deselect();
      break;
    case 'clear-search':
      searchRun++;
      view?.clearSearch();
      break;
  }
});

post({ type: 'ready' });
