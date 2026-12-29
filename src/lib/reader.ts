// The in-app EPUB reader: display settings, the styles they put into the book,
// the messages exchanged with the reader frame, and how reading updates progress.
import { activeReading, entryLabel, entryPercent, latestEntry, unitTotal } from './reading';
import type { HighlightColor, InkStroke, Item, ProgressEntry, Reading, ReaderPosition, StoredFile } from './types';
import { newId, toDateString } from './util';
import { isPdf } from './pdf';

export type ReaderTheme = 'white' | 'light' | 'sepia' | 'dark';
/** literata: bundled, close to Kindle's Bookerly; custom: a font file loaded on this device. */
export type ReaderFont = 'literata' | 'serif' | 'sans' | 'book' | 'custom';
export type ReaderLayout = 'pages' | 'scroll';
/** Japanese books only: keep the book's direction, or force one. */
export type ReaderWriting = 'book' | 'vertical' | 'horizontal';

/**
 * On wide screens (computers, tablets held sideways): the book's own two columns, or one
 * phone-width column with the book's details beside it (on the right, or on both sides).
 */
export type ReaderWideLayout = 'columns' | 'details-right' | 'details-sides';
export const WIDE_LAYOUTS: readonly ReaderWideLayout[] = ['columns', 'details-right', 'details-sides'];
/** Window width (CSS pixels) from which the wide-screen layout applies. */
export const WIDE_MIN_WIDTH = 1024;

/** What the bottom-left corner shows; tap it to switch, like on a Kindle. */
export type ReaderFooter = 'location' | 'page' | 'chapter-time' | 'book-time' | 'off';
export const FOOTER_ORDER: ReaderFooter[] = ['location', 'page', 'chapter-time', 'book-time', 'off'];

export interface ReaderPrefs {
  fontSize: number; // percent of the book's own size
  lineHeight: number; // e.g. 1.6
  margin: number; // side margins, percent of the screen width
  theme: ReaderTheme;
  font: ReaderFont;
  layout: ReaderLayout;
  writing: ReaderWriting;
  footer: ReaderFooter;
  wide: ReaderWideLayout;
}

export const DEFAULT_PREFS: ReaderPrefs = {
  fontSize: 100,
  lineHeight: 1.5,
  margin: 4,
  theme: 'white',
  font: 'literata',
  layout: 'pages',
  writing: 'book',
  footer: 'location',
  wide: 'columns',
};

export const PREF_LIMITS = {
  fontSize: { min: 50, max: 220, step: 5 },
  lineHeight: { min: 1, max: 2.6, step: 0.1 },
  margin: { min: 0, max: 20, step: 1 },
} as const;

const clamp = (v: unknown, { min, max }: { min: number; max: number }, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;

const QUICK_PREFS = 'reading-app:reader-prefs';

/**
 * The reader settings last used on this device, from a copy that can be read at once (the
 * saved ones load a moment after a book opens), so a book opens in your theme straight away:
 * no white flash, and the top of the screen gets the right colour from the start.
 */
export function quickPrefs(): ReaderPrefs | undefined {
  try {
    const raw = localStorage.getItem(QUICK_PREFS);
    return raw ? cleanPrefs(JSON.parse(raw)) : undefined;
  } catch {
    return undefined;
  }
}

export function keepQuickPrefs(p: ReaderPrefs): void {
  try {
    localStorage.setItem(QUICK_PREFS, JSON.stringify(p));
  } catch {
    /* storage blocked: the saved settings still load, a moment later */
  }
}

/** Saved settings, with anything missing or out of range replaced by the default. */
export function cleanPrefs(raw: unknown): ReaderPrefs {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ReaderPrefs, unknown>>;
  const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
  return {
    fontSize: clamp(p.fontSize, PREF_LIMITS.fontSize, DEFAULT_PREFS.fontSize),
    lineHeight: Math.round(clamp(p.lineHeight, PREF_LIMITS.lineHeight, DEFAULT_PREFS.lineHeight) * 10) / 10,
    margin: clamp(p.margin, PREF_LIMITS.margin, DEFAULT_PREFS.margin),
    theme: pick(p.theme, ['white', 'light', 'sepia', 'dark'] as const, DEFAULT_PREFS.theme),
    font: pick(p.font, ['literata', 'serif', 'sans', 'book', 'custom'] as const, DEFAULT_PREFS.font),
    layout: pick(p.layout, ['pages', 'scroll'] as const, DEFAULT_PREFS.layout),
    writing: pick(p.writing, ['book', 'vertical', 'horizontal'] as const, DEFAULT_PREFS.writing),
    footer: pick(p.footer, FOOTER_ORDER, DEFAULT_PREFS.footer),
    wide: pick(p.wide, WIDE_LAYOUTS, DEFAULT_PREFS.wide),
  };
}

export const THEME_COLORS: Record<ReaderTheme, { bg: string; fg: string; link: string; dark: boolean }> = {
  white: { bg: '#ffffff', fg: '#111111', link: '#1a4f8b', dark: false },
  light: { bg: '#fbfbfa', fg: '#1d2227', link: '#3d5467', dark: false },
  sepia: { bg: '#f3ead8', fg: '#3b2f22', link: '#7a4f22', dark: false },
  dark: { bg: '#16191c', fg: '#c9cdd1', link: '#9fb6c9', dark: true },
};

export interface MarkStyle {
  fill: string;
  opacity: number;
  blend: string;
}

/** Highlight colours: the dot in menus and lists, and the mark on light and on dark pages. */
export const HIGHLIGHTS: { id: HighlightColor; name: string; swatch: string; light: string; dark: string }[] = [
  { id: 'yellow', name: 'Yellow', swatch: '#f0c93a', light: '#ffe066', dark: '#e9c46a' },
  { id: 'orange', name: 'Orange', swatch: '#ef9445', light: '#ffc086', dark: '#f0a463' },
  { id: 'pink', name: 'Pink', swatch: '#ec7aa5', light: '#ffb0cb', dark: '#f08cb1' },
  { id: 'purple', name: 'Purple', swatch: '#a487e8', light: '#d8c4ff', dark: '#b39af0' },
  { id: 'blue', name: 'Blue', swatch: '#5aa5e6', light: '#a9d5ff', dark: '#6fb2ef' },
];

/** The dot colour for a highlight colour (none for a quote without one). */
export const highlightSwatch = (color: HighlightColor | undefined): string | undefined =>
  HIGHLIGHTS.find((h) => h.id === color)?.swatch;

/** Highlights on the page: quotes in their colour (light grey without one), saved words mint green (all lighter on a dark page). */
export function markStyle(kind: 'quote' | 'word', theme: ReaderTheme, color?: HighlightColor): MarkStyle {
  const dark = THEME_COLORS[theme].dark;
  const h = kind === 'quote' && color ? HIGHLIGHTS.find((x) => x.id === color) : undefined;
  if (h) return dark ? { fill: h.dark, opacity: 0.38, blend: 'normal' } : { fill: h.light, opacity: 0.85, blend: 'multiply' };
  if (kind === 'quote') return dark ? { fill: '#ffffff', opacity: 0.17, blend: 'normal' } : { fill: '#80858b', opacity: 0.32, blend: 'multiply' };
  return dark ? { fill: '#5fd3a4', opacity: 0.3, blend: 'normal' } : { fill: '#9fe2bf', opacity: 0.75, blend: 'multiply' };
}

const FONTS: Record<'serif' | 'sans', { latin: string; ja: string }> = {
  serif: {
    latin: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Hiragino Mincho ProN', 'Yu Mincho', serif",
    ja: "'Hiragino Mincho ProN', 'Yu Mincho', YuMincho, 'Noto Serif JP', 'Noto Serif CJK JP', serif",
  },
  sans: {
    latin: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Hiragino Sans', sans-serif",
    ja: "'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Noto Sans JP', 'Noto Sans CJK JP', sans-serif",
  },
};

export const isJapanese = (lang: string | undefined): boolean => /^ja\b/i.test(lang ?? '');

/** Families for the bundled and loaded fonts; Japanese falls back to a Japanese serif. */
export const LITERATA = 'Literata';
export const CUSTOM_FONT = 'ReaderCustomFont';

/**
 * Styles placed inside the book's pages. The reader's choices override the book's own.
 * `fontFaces` holds @font-face rules for the bundled or loaded font (with absolute URLs).
 */
export function readerCss(prefs: ReaderPrefs, lang?: string, fontFaces = ''): string {
  const c = THEME_COLORS[prefs.theme];
  const ja = isJapanese(lang);
  const cjk = ja || /^(zh|ko)\b/i.test(lang ?? '');
  const lines = [
    '@namespace epub "http://www.idpf.org/2007/ops";',
    // The page colour comes from the reader behind the book, so it changes with the theme at once.
    // No dark colour-scheme: it would give the page an opaque dark backdrop of its own.
    `html { color: ${c.fg} !important; background: transparent !important; font-size: ${prefs.fontSize}% !important; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }`,
    'body, body *:not(a) { color: inherit !important; background-color: transparent !important; }',
    'body { background-image: none !important; }',
    `a:link, a:visited { color: ${c.link} !important; }`,
    `body, p, li, blockquote, dd, div { line-height: ${prefs.lineHeight} !important; }`,
    'pre { white-space: pre-wrap !important; }',
    'aside[epub|type~="endnote"], aside[epub|type~="footnote"], aside[epub|type~="note"], aside[epub|type~="rearnote"] { display: none; }',
  ];
  if (!cjk) lines.push('p, li, blockquote, dd { text-align: justify; hyphens: auto; -webkit-hyphens: auto; widows: 2; orphans: 2; }');
  if (prefs.font !== 'book') {
    const own = prefs.font === 'literata' ? LITERATA : prefs.font === 'custom' ? CUSTOM_FONT : undefined;
    const base = FONTS[prefs.font === 'sans' ? 'sans' : 'serif'][ja ? 'ja' : 'latin'];
    const family = own ? `'${own}', ${base}` : base;
    if (fontFaces) lines.splice(1, 0, fontFaces); // after @namespace, which must come first
    lines.push(`body, body *:not(code):not(pre):not(kbd):not(samp):not(rt) { font-family: ${family} !important; }`);
  }
  if (ja && prefs.writing !== 'book') {
    const mode = prefs.writing === 'vertical' ? 'vertical-rl' : 'horizontal-tb';
    lines.push(`html, body { writing-mode: ${mode} !important; -webkit-writing-mode: ${mode} !important; }`);
  }
  return lines.join('\n');
}

// ---- messages between the reader page and the frame that shows the book ----

export interface TocEntry {
  label: string;
  href: string;
  depth: number;
  fraction?: number; // where it starts in the book, 0–1
}

export interface SearchHit {
  cfi: string;
  chapter: string;
  pre: string;
  match: string;
  post: string;
}

/** Where to open a book that has no saved place to go back to (see LoggedPlace). */
export interface StartPlace {
  fraction: number;
  chaptersRead?: number;
  chapters?: number;
}

/** A saved quote's place in the book and its highlight colour. */
export interface QuoteMark {
  cfi: string;
  color?: HighlightColor;
}

/** The pen, marker or eraser in use while writing on a PDF's pages. */
export interface InkTool {
  tool: 'pen' | 'marker' | 'eraser';
  color: string;
  /** Width, as a fraction of the page's width. */
  size: number;
}

/** Handwriting on one page, sent between the reader and the PDF's frame. */
export interface InkPageStrokes {
  page: number;
  strokes: InkStroke[];
}

export type ToFrame =
  | { type: 'open'; file: File; cfi?: string; start?: StartPlace; prefs: ReaderPrefs }
  | { type: 'prefs'; prefs: ReaderPrefs }
  | { type: 'goto'; target: string }
  | { type: 'fraction'; fraction: number }
  | { type: 'turn'; dir: 'left' | 'right' | 'next' | 'prev' }
  | { type: 'search'; query: string }
  | { type: 'clear-search' }
  | { type: 'deselect' }
  /** A font file loaded on this device (null = none). */
  | { type: 'font'; file: Blob | null }
  /** Saved quotes in this book, highlighted on the page in their colour (light grey without one). */
  | { type: 'annotations'; marks: QuoteMark[] }
  /** Saved words from this book, highlighted mint green wherever they appear. */
  | { type: 'words'; words: string[] }
  | { type: 'bookmarks'; cfis: string[] }
  // PDFs only:
  /** Handwriting on these pages, as saved (from this device or another). */
  | { type: 'ink'; pages: InkPageStrokes[] }
  /** Writing on the pages with this tool, or reading (null). */
  | { type: 'ink-mode'; tool: InkTool | null }
  | { type: 'ink-undo' }
  | { type: 'ink-redo' }
  /** 1 = the page fits the width (up to a comfortable size). */
  | { type: 'zoom'; zoom: number };

export type FromFrame =
  | { type: 'ready' }
  | { type: 'opened'; title: string; language?: string; toc: TocEntry[]; rtl: boolean }
  | {
      type: 'relocate';
      /** You turned the page or jumped (not the first page shown, nor a re-layout). */
      moved: boolean;
      fraction: number;
      cfi: string;
      chapter?: string;
      chapterHref?: string;
      page?: number;
      pages?: number;
      /** Start of the page, used for a bookmark. */
      pageCfi?: string;
      excerpt?: string;
      /** The bookmark (its cfi) on this page, if any. */
      bookmark?: string;
      /** Location numbers through the whole book (like a Kindle's). */
      location?: { current: number; total: number };
      /** On the book's last page (a short book's last page can start before 99.5%). */
      end?: boolean;
    }
  /** A highlighted quote was tapped. */
  | { type: 'annotation'; cfi: string }
  /** A highlighted word was tapped (the word as saved). */
  | { type: 'word'; word: string }
  | { type: 'tap' }
  | { type: 'key'; key: string }
  | { type: 'search-hits'; hits: SearchHit[] }
  | { type: 'search-done'; total: number }
  /**
   * Text selected in the book (empty when the selection goes away). In a PDF, `location` says
   * where it is ("Intro · p. 12"): the page you're on may be another one.
   */
  | { type: 'selection'; text: string; cfi?: string; sentence?: string; location?: string }
  | { type: 'error'; message: string }
  // PDFs only:
  /** A page's handwriting changed (a stroke written or erased, undone or redone). */
  | { type: 'ink-page'; page: number; strokes: InkStroke[] }
  | { type: 'ink-history'; undo: boolean; redo: boolean }
  | { type: 'zoom'; zoom: number };

// ---- selected text ----

const SENTENCE_END = /[.!?…。！？]/;

/**
 * The sentence in `text` around characters start–end (the selection), for a word's note.
 * Long sentences are cut to about `max` characters around the selection.
 */
export function sentenceAt(text: string, start: number, end: number, max = 240): string {
  let a = start;
  while (a > 0 && !(SENTENCE_END.test(text[a - 1]) && (/\s/.test(text[a] ?? ' ') || /[。！？]/.test(text[a - 1])))) a--;
  let b = end;
  while (b < text.length && !SENTENCE_END.test(text[b])) b++;
  while (b < text.length && /[.!?…。！？”’"'」』)]/.test(text[b])) b++;
  let out = text.slice(a, b).replace(/\s+/g, ' ').trim();
  if (out.length > max) {
    const mid = text.slice(start, end).replace(/\s+/g, ' ').trim();
    const i = out.indexOf(mid);
    const from = Math.max(0, i - Math.floor((max - mid.length) / 2));
    out = (from > 0 ? '…' : '') + out.slice(from, from + max).trim() + (from + max < out.length ? '…' : '');
  }
  return out;
}

/** A selection trimmed of surrounding punctuation, as a word to look up; undefined when it's longer than a few words. */
export function selectedWord(text: string): string | undefined {
  const w = text.replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '');
  if (!w || /\n/.test(w)) return undefined;
  const spaced = w.split(/\s+/).length;
  return spaced <= 3 && w.length <= 40 ? w : undefined;
}

/** "Chapter 4 · 53%": where a quote is, for its location. */
export function quoteLocation(chapter: string | undefined, fraction: number): string {
  return [chapter, `${percentOf(fraction)}%`].filter(Boolean).join(' · ');
}

// ---- files and progress ----

export const isEpub = (f: Pick<StoredFile, 'name' | 'type'>): boolean =>
  /\.epub$/i.test(f.name) || f.type === 'application/epub+zip';

/** Files the app's reader opens: EPUBs and PDFs. */
export const isReadable = (f: Pick<StoredFile, 'name' | 'type'>): boolean => isEpub(f) || isPdf(f);

/** The file to open from the book page: the one read most recently, else the first EPUB, else the first PDF. */
export function readableFile(item: Item): StoredFile | undefined {
  const files = (item.files ?? []).filter(isReadable);
  return [...files].sort(
    (a, b) => (b.position?.at ?? '').localeCompare(a.position?.at ?? '') || Number(isPdf(a)) - Number(isPdf(b)),
  )[0];
}

export const percentOf = (fraction: number): number =>
  fraction >= 0.995 ? 100 : Math.max(0, Math.min(99, Math.floor(fraction * 100)));

/**
 * The read-through after reading up to `percent` today, or null when nothing changes.
 * Only an active read-through is updated (finished or abandoned books aren't restarted
 * by opening them). Each day keeps one reader entry, updated as pages turn.
 */
export function readerProgress(readings: Reading[], percent: number, date: string, now: string): Reading | null {
  const active = activeReading(readings);
  if (!active) return null;
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const lastEntry = active.log.at(-1);
  // Reopening the book where it was left adds nothing.
  if (lastEntry?.unit === 'percent' && lastEntry.value === value) return null;
  let log = active.log;
  if (lastEntry && lastEntry.date === date && lastEntry.unit === 'percent') {
    log = [...active.log.slice(0, -1), { ...lastEntry, value }];
  } else {
    if (value === 0) return null;
    log = [...active.log, { id: newId(), date, value, unit: 'percent' }];
  }
  return { ...active, outcome: 'reading', log, updatedAt: now };
}

// ---- progress you logged yourself ----

/** A place in the book from progress logged by hand (read on paper, a Kindle, AO3…). */
export interface LoggedPlace extends StartPlace {
  /** As logged: "58%", "p. 150 of 300", "ch. 12 of 30". */
  label: string;
}

/** Where a progress entry puts you in the book, when the book's total for its unit is known. */
export function entryPlace(item: Item, entry: ProgressEntry): LoggedPlace | undefined {
  const pct = entryPercent(item, entry);
  if (pct === undefined) return undefined;
  const byChapter = entry.unit === 'chapters';
  return {
    fraction: pct / 100,
    chaptersRead: byChapter ? entry.value : undefined,
    chapters: byChapter ? unitTotal(item, 'chapters') : undefined,
    label: entryLabel(item, entry),
  };
}

/**
 * Progress logged by hand that the reader hasn't caught up with: the latest entry of the
 * current read-through, when it's somewhere else than the reader's place and wasn't logged
 * before the reader last moved. As you read, the reader logs a percent matching its own
 * place, so its own entries never count.
 */
export function loggedPlace(item: Item, readings: Reading[], position: ReaderPosition | undefined): LoggedPlace | undefined {
  const entry = latestEntry(activeReading(readings));
  const place = entry && entryPlace(item, entry);
  if (!entry || !place) return undefined;
  if (!position) return place.fraction > 0 || entry.unit === 'chapters' ? place : undefined;
  if (Math.abs(place.fraction - position.fraction) < 0.01) return undefined;
  if (entry.date < toDateString(new Date(position.at))) return undefined;
  return place;
}

/** Front and back matter in a book's contents, as opposed to its chapters. */
const NOT_A_CHAPTER =
  /^\s*(preface|foreword|afterword|end ?notes|notes|contents|table of contents|title( page)?|cover|summary|dedication|copyright|acknowledg|about the author)/i;

/** The chapter number in a contents label: "Chapter 13", "13. Title", "Глава 13", "第13章". */
export function chapterNumber(label: string): number | undefined {
  const m =
    /^\s*(?:chapter|ch\.?|глава)\s*(\d+)/i.exec(label) ??
    /^\s*(\d+)\s*(?:[.:)–—-]|$)/.exec(label) ??
    /^\s*第\s*(\d+)\s*[章話话回]/.exec(label);
  return m ? Number(m[1]) : undefined;
}

/**
 * Where to continue a fic after `read` chapters: the contents entry for the next chapter
 * (by its number, or else by position among the top-level entries that aren't front or
 * back matter, when they number exactly the fic's `chapters`). 'end' when this copy of
 * the book stops before that chapter; undefined when its contents don't say.
 */
export function chapterTarget(toc: TocEntry[], read: number, chapters?: number): string | 'end' | undefined {
  const next = Math.floor(read) + 1;
  const numbered = toc.filter((t) => chapterNumber(t.label) !== undefined);
  const hit = numbered.find((t) => chapterNumber(t.label) === next);
  if (hit) return hit.href;
  if (numbered.length && numbered.every((t) => chapterNumber(t.label)! < next)) return 'end';
  const main = toc.filter((t) => t.depth === 0 && !NOT_A_CHAPTER.test(t.label));
  if (chapters && main.length === chapters) return next <= main.length ? main[next - 1].href : 'end';
  return undefined;
}
