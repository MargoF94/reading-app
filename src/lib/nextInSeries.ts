// Home's "Next in your series": for each series you've been reading, the book after the last one
// you finished — one in your library to start, or (when the series' length is known) the number
// you don't have yet. Series you're in the middle of, have paused or stopped are left out.
import { numberIn, seriesOf } from './series';
import type { Item, ItemType, Status } from './types';

export interface NextInSeries {
  seriesId: string;
  /** The next one, when it's in the library. */
  item?: Item;
  /** Its number in the series. */
  number: string;
  type: ItemType;
  /** The last one finished. */
  after: { item: Item; number: string; date?: string };
}

export interface SeriesLookup {
  status: (itemId: string) => Status;
  finished: (itemId: string) => string | undefined;
  total: (seriesId: string) => number | undefined;
}

const isRead = (s: Status) => s === 'read' || s === 'other-edition';

export function nextInSeries(items: Item[], lookup: SeriesLookup, limit = 10): NextInSeries[] {
  const bySeries = new Map<string, { item: Item; n: number; number: string }[]>();
  for (const item of items) {
    for (const s of seriesOf(item)) {
      const number = numberIn(item, s.id)?.trim();
      const n = number ? parseFloat(number) : NaN;
      if (!number || !Number.isFinite(n)) continue;
      let list = bySeries.get(s.id);
      if (!list) bySeries.set(s.id, (list = []));
      list.push({ item, n, number });
    }
  }

  const out: NextInSeries[] = [];
  for (const [seriesId, list] of bySeries) {
    const status = (e: { item: Item }) => lookup.status(e.item.id);
    // In the middle of one, or paused: it's on Home already.
    if (list.some((e) => status(e) === 'currently-reading' || status(e) === 'on-hold')) continue;
    const read = list.filter((e) => isRead(status(e)));
    if (!read.length) continue;
    const top = Math.max(...read.map((e) => e.n));
    const last = read
      .filter((e) => e.n === top)
      .sort((a, b) => (lookup.finished(b.item.id) ?? '').localeCompare(lookup.finished(a.item.id) ?? ''))[0];
    const later = list.filter((e) => e.n > top);
    if (later.some((e) => status(e) === 'dnf')) continue; // stopped
    const next = later.filter((e) => !isRead(status(e))).sort((a, b) => a.n - b.n)[0];
    const after = { item: last.item, number: last.number, date: lookup.finished(last.item.id) };
    if (next) {
      out.push({ seriesId, item: next.item, number: next.number, type: next.item.type, after });
      continue;
    }
    const total = lookup.total(seriesId);
    const missing = Math.floor(top) + 1;
    if (total && missing <= total) out.push({ seriesId, number: String(missing), type: last.item.type, after });
  }

  // The same book can be next in two series: once is enough. The most recently continued first.
  const seen = new Set<string>();
  return out
    .sort((a, b) => (b.after.date ?? '').localeCompare(a.after.date ?? ''))
    .filter((x) => !x.item || (!seen.has(x.item.id) && seen.add(x.item.id)))
    .slice(0, limit);
}

/** "vol.", "part" or "book": how a series' instalments are called. */
export const unitOf = (type: ItemType): string => (type === 'manga' ? 'vol.' : type === 'fic' ? 'part' : 'book');

/** What the card is about: "Vol. 4", "Part 2 · Salt and Stars", "Book 3 · The Iron Crown". */
export function nextLabel(x: NextInSeries): string {
  const unit = unitOf(x.type);
  const head = `${unit[0].toUpperCase()}${unit.slice(1)} ${x.number}`;
  return x.item && x.type !== 'manga' ? `${head} · ${x.item.title}` : head;
}
