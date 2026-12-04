// The bookshelf view: every book a spine, thicker for longer books, the same height through a
// series, in its cover's colour (or, when that can't be read, a book-cloth colour shared by the
// series). Books stand in author order, a series together in its order, like a real shelf.
import { contrast, type Rgb } from './coverColour';
import type { Item } from './types';
import { collator } from './util';

const hashOf = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.codePointAt(0)!) % 9973, 7);

/** Pages, or a fic's words as pages (300 words a page). */
function pagesOf(item: Item): number | undefined {
  if (item.type === 'fic') return item.wordCount ? item.wordCount / 300 : undefined;
  return item.book?.pageCount;
}

/** The spine's size in pixels. */
export function spineSize(item: Item): { width: number; height: number } {
  const pages = pagesOf(item);
  const width = pages ? Math.round(Math.min(52, Math.max(20, pages / 9))) : 26;
  const height = item.type === 'manga' ? 168 : 158 + (hashOf(item.seriesId ?? item.title) % 46);
  return { width, height };
}

// Muted book-cloth colours: navy, oxblood, forest, mustard, teal, plum, slate, rust, olive, charcoal.
const CLOTH: Rgb[] = [
  [44, 62, 92],
  [107, 39, 55],
  [47, 82, 51],
  [150, 110, 50],
  [42, 107, 107],
  [90, 61, 92],
  [74, 85, 96],
  [138, 75, 47],
  [107, 107, 58],
  [51, 54, 59],
];

/** A spine colour for a book whose cover colour isn't known: the same through a series. */
export const clothColour = (item: Item): Rgb => CLOTH[hashOf(item.seriesId ?? item.id) % CLOTH.length];

/** Light or dark writing, whichever reads better on the spine. */
export function spineInk(c: Rgb): string {
  const light: Rgb = [248, 244, 236];
  const dark: Rgb = [34, 34, 34];
  return contrast(c, light) >= contrast(c, dark) ? 'rgb(248 244 236)' : 'rgb(34 34 34)';
}

/** The title as printed on a spine: "Harbor Lights, Vol. 3" → "Harbor Lights 3". */
export const spineTitle = (title: string): string => title.replace(/,?\s*(?:vol\.?|volume)\s*(\d+)\s*$/i, ' $1').trim();

/** The author as printed on a spine: the surname ("Mira Holt" → "Holt"); names without spaces whole. */
export const spineAuthor = (name: string): string => name.trim().split(/\s+/).at(-1) ?? '';

/** Shelf order: by author (surname), then series and number, then title. */
export function shelfOrder(author: (i: Item) => string, series: (i: Item) => string) {
  const num = (i: Item) => parseFloat(i.seriesNumber ?? '') || 0;
  return (a: Item, b: Item): number =>
    collator.compare(spineAuthor(author(a)), spineAuthor(author(b))) ||
    collator.compare(author(a), author(b)) ||
    collator.compare(series(a), series(b)) ||
    num(a) - num(b) ||
    collator.compare(a.titleReading || a.title, b.titleReading || b.title);
}
