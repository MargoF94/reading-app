// Timelines: a story's events in order, each with when it happens (in the story's own terms),
// who's in it, where, and where in a book it's told. A timeline can belong to a series or books;
// it shows on their pages and in the reader. Events keep the order you give them (moved up and
// down by hand), since a story's dates rarely sort by themselves.
import { collator } from './util';
import { seriesOf } from './series';
import type { Item, Timeline, TimelineEvent } from './types';

/** Events in their order on the timeline. */
export const inOrder = (events: TimelineEvent[]): TimelineEvent[] => [...events].sort((a, b) => a.order - b.order);

/** The order number for a new event: after `afterId`, at the end (undefined) or at the start (null). */
export function orderFor(events: TimelineEvent[], afterId?: string | null): number {
  const list = inOrder(events);
  if (!list.length) return 1;
  if (afterId === null) return list[0].order - 1;
  const i = afterId === undefined ? -1 : list.findIndex((e) => e.id === afterId);
  if (i < 0) return list.at(-1)!.order + 1;
  const next = list[i + 1];
  return next ? (list[i].order + next.order) / 2 : list[i].order + 1;
}

/** The events with one moved up (-1) or down (+1); numbered afresh, so equal numbers can't get stuck. */
export function moveEvent(events: TimelineEvent[], id: string, by: -1 | 1): TimelineEvent[] {
  const list = inOrder(events);
  const i = list.findIndex((e) => e.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return events;
  [list[i], list[j]] = [list[j], list[i]];
  return list.map((e, k) => (e.order === k + 1 ? e : { ...e, order: k + 1 }));
}

/** Timelines for a book: made for it or for a series it's in, or with events in it. */
export function timelinesFor(item: Item, timelines: Timeline[]): Timeline[] {
  const series = new Set(seriesOf(item).map((s) => s.id));
  return timelines.filter(
    (t) =>
      !t.deleted &&
      (t.itemIds?.includes(item.id) || t.seriesIds?.some((s) => series.has(s)) || t.events.some((e) => e.itemId === item.id)),
  );
}

export interface EventRef {
  timeline: Timeline;
  event: TimelineEvent;
}

/** Events that pass `test`, by timeline (by name), each in its order. */
export function eventsWhere(timelines: Timeline[], test: (e: TimelineEvent) => boolean): EventRef[] {
  const out: EventRef[] = [];
  for (const timeline of timelines.filter((t) => !t.deleted).sort((a, b) => collator.compare(a.name, b.name))) {
    for (const event of inOrder(timeline.events)) if (test(event)) out.push({ timeline, event });
  }
  return out;
}

/** The timelines that change when a character, place or book is deleted, changed. */
export function timelinesWithout(timelines: Timeline[], gone: { characterId?: string; placeId?: string; itemId?: string }): Timeline[] {
  const out: Timeline[] = [];
  for (const t of timelines) {
    let changed = false;
    const events = t.events.map((e) => {
      let next = e;
      if (gone.characterId && next.characterIds?.includes(gone.characterId)) {
        next = { ...next, characterIds: next.characterIds.filter((id) => id !== gone.characterId) };
      }
      if (gone.placeId && next.placeIds?.includes(gone.placeId)) {
        next = { ...next, placeIds: next.placeIds.filter((id) => id !== gone.placeId) };
      }
      if (gone.itemId && next.itemId === gone.itemId) {
        const { itemId: _book, where: _where, fileId: _file, cfi: _cfi, ...rest } = next;
        next = rest;
      }
      if (next !== e) changed = true;
      return next;
    });
    const itemIds = gone.itemId && t.itemIds?.includes(gone.itemId) ? t.itemIds.filter((id) => id !== gone.itemId) : t.itemIds;
    if (changed || itemIds !== t.itemIds) out.push({ ...t, events, itemIds });
  }
  return out;
}

/** "Year 298 · The fall of Red Keep" */
export const eventLine = (e: Pick<TimelineEvent, 'when' | 'title'>): string => [e.when?.trim(), e.title.trim()].filter(Boolean).join(' · ');
