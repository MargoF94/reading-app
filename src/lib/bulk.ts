// Editing several items at once: adding a character, place, genre, tag, series or list to all
// of them, or taking one off. Each change comes with its undo, which only touches what the
// change did, so other edits made in between are kept.
import { inSeries, seriesFields, seriesOf, withoutSeries } from './series';
import type { Item, ListEntry, ReadingList, SeriesEntry } from './types';
import { plural } from './util';

/** The fields that hold a list of ids. */
export type IdField = 'characterIds' | 'placeIds' | 'genreIds' | 'tagIds';

/** A change to some records, and how to take it back. */
export interface Change<T> {
  /** The records that change, as they are after it. */
  records: T[];
  /** What to save to take it back, given how each record is by then. */
  undo: (now: (id: string) => T | undefined) => T[];
}

const idsIn = (item: Item, field: IdField): string[] => item[field] ?? [];
const present = <T>(x: T | undefined): x is T => x !== undefined;

/** How many of the items have each value, most common first (ties keep their first-seen order). */
export function tally(items: Item[], values: (item: Item) => string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) for (const v of new Set(values(item))) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/** Adds the value to each item that doesn't have it yet. */
export function addId(items: Item[], field: IdField, value: string): Change<Item> {
  const records = items
    .filter((i) => !idsIn(i, field).includes(value))
    .map((i) => ({ ...i, [field]: [...idsIn(i, field), value] }));
  const ids = records.map((r) => r.id);
  return {
    records,
    undo: (now) =>
      ids
        .map(now)
        .filter((i): i is Item => !!i && idsIn(i, field).includes(value))
        .map((i) => ({ ...i, [field]: idsIn(i, field).filter((v) => v !== value) })),
  };
}

/** Takes the value off each item that has it. Undo puts it back where it was. */
export function removeId(items: Item[], field: IdField, value: string): Change<Item> {
  const was = new Map<string, number>();
  const records = items
    .filter((i) => idsIn(i, field).includes(value))
    .map((i) => {
      was.set(i.id, idsIn(i, field).indexOf(value));
      return { ...i, [field]: idsIn(i, field).filter((v) => v !== value) };
    });
  return {
    records,
    undo: (now) =>
      [...was]
        .map(([id, index]) => {
          const i = now(id);
          if (!i || idsIn(i, field).includes(value)) return undefined;
          const values = [...idsIn(i, field)];
          values.splice(Math.min(index, values.length), 0, value);
          return { ...i, [field]: values };
        })
        .filter(present),
  };
}

/** Puts each item that isn't in the series into it, with no number yet (its main series if it has none). */
export function addSeries(items: Item[], seriesId: string): Change<Item> {
  const records = items
    .filter((i) => !inSeries(i, seriesId))
    .map((i) => ({ ...i, ...seriesFields([...seriesOf(i), { id: seriesId }]) }));
  const ids = records.map((r) => r.id);
  return {
    records,
    undo: (now) =>
      ids
        .map(now)
        .filter((i): i is Item => !!i && inSeries(i, seriesId))
        .map((i) => withoutSeries(i, seriesId)),
  };
}

/** Takes each item out of the series. Undo puts it back with its number, as its main series if it was. */
export function removeSeries(items: Item[], seriesId: string): Change<Item> {
  const was = new Map<string, { index: number; entry: SeriesEntry }>();
  const records = items
    .filter((i) => inSeries(i, seriesId))
    .map((i) => {
      const list = seriesOf(i);
      const index = list.findIndex((s) => s.id === seriesId);
      was.set(i.id, { index, entry: list[index] });
      return withoutSeries(i, seriesId);
    });
  return {
    records,
    undo: (now) =>
      [...was]
        .map(([id, { index, entry }]) => {
          const i = now(id);
          if (!i || inSeries(i, seriesId)) return undefined;
          const list = seriesOf(i);
          list.splice(Math.min(index, list.length), 0, entry);
          return { ...i, ...seriesFields(list) };
        })
        .filter(present),
  };
}

/** Adds the items that aren't on the list to its end. */
export function addToList(list: ReadingList, itemIds: string[]): Change<ReadingList> {
  const added = itemIds.filter((id, k) => itemIds.indexOf(id) === k && !list.entries.some((e) => e.itemId === id));
  return {
    records: added.length ? [{ ...list, entries: [...list.entries, ...added.map((itemId) => ({ itemId }))] }] : [],
    undo: (now) => {
      const l = now(list.id);
      return l && added.length ? [{ ...l, entries: l.entries.filter((e) => !added.includes(e.itemId)) }] : [];
    },
  };
}

/** Takes the items off the list. Undo puts them back in their places, notes included. */
export function removeFromList(list: ReadingList, itemIds: string[]): Change<ReadingList> {
  const removed: { entry: ListEntry; index: number }[] = list.entries
    .map((entry, index) => ({ entry, index }))
    .filter((x) => itemIds.includes(x.entry.itemId));
  return {
    records: removed.length ? [{ ...list, entries: list.entries.filter((e) => !itemIds.includes(e.itemId)) }] : [],
    undo: (now) => {
      const l = now(list.id);
      if (!l || !removed.length) return [];
      const entries = [...l.entries];
      for (const { entry, index } of removed) {
        if (!entries.some((e) => e.itemId === entry.itemId)) entries.splice(Math.min(index, entries.length), 0, entry);
      }
      return [{ ...l, entries }];
    },
  };
}

/** "3 books", "2 fics", "4 manga", or "5 items" when fics are mixed with books. */
export function countLabel(items: Pick<Item, 'type'>[]): string {
  const n = items.length;
  const types = new Set(items.map((i) => i.type));
  if (types.size === 1 && types.has('fic')) return plural(n, 'fic');
  if (types.size === 1 && types.has('manga')) return `${n} manga`;
  return types.has('fic') ? plural(n, 'item') : plural(n, 'book');
}

/** "all 3", "2 of 3" (nothing when only one is being edited). */
export const shareLabel = (count: number, total: number): string =>
  total <= 1 ? '' : count === total ? `all ${total}` : `${count} of ${total}`;
