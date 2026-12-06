import { describe, expect, it } from 'vitest';
import { eventLine, eventsWhere, inOrder, moveEvent, orderFor, timelinesFor, timelinesWithout } from '../src/lib/timelines';
import type { Item, Timeline, TimelineEvent } from '../src/lib/types';

const t = '2026-01-01T00:00:00Z';
const ev = (id: string, order: number, f: Partial<TimelineEvent> = {}): TimelineEvent => ({ id, title: id, order, ...f });
const tl = (id: string, name: string, events: TimelineEvent[], f: Partial<Timeline> = {}): Timeline => ({
  id,
  name,
  createdAt: t,
  updatedAt: t,
  events,
  ...f,
});
const item = (id: string, f: Partial<Item> = {}): Item =>
  ({ id, createdAt: t, updatedAt: t, type: 'book', title: id, authorIds: [], genreIds: [], tagIds: [], ...f }) as Item;

describe('timelines', () => {
  const events = [ev('b', 2), ev('a', 1), ev('c', 3)];

  it('keeps events in their order', () => {
    expect(inOrder(events).map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('puts a new event at the end, at the start, or after another', () => {
    expect(orderFor([])).toBe(1);
    expect(orderFor(events)).toBe(4);
    expect(orderFor(events, null)).toBe(0);
    expect(orderFor(events, 'a')).toBe(1.5);
    expect(orderFor(events, 'c')).toBe(4);
    expect(orderFor(events, 'gone')).toBe(4);
  });

  it('moves events up and down', () => {
    expect(inOrder(moveEvent(events, 'c', -1)).map((e) => e.id)).toEqual(['a', 'c', 'b']);
    expect(inOrder(moveEvent(events, 'a', 1)).map((e) => e.id)).toEqual(['b', 'a', 'c']);
    expect(moveEvent(events, 'a', -1)).toBe(events); // already first
    // Two events with the same number still move.
    const tied = [ev('x', 1), ev('y', 1)];
    const moved = inOrder(moveEvent(tied, 'y', -1)).map((e) => e.id);
    expect(moved).toEqual(['y', 'x']);
  });

  it('finds the timelines for a book', () => {
    const book = item('g1', { seriesId: 'ga', seriesNumber: '1' });
    const list = [
      tl('1', 'Series timeline', [], { seriesIds: ['ga'] }),
      tl('2', 'Book timeline', [], { itemIds: ['g1'] }),
      tl('3', 'Has an event in it', [ev('e', 1, { itemId: 'g1' })]),
      tl('4', 'Elsewhere', [ev('f', 1, { itemId: 'zz' })], { seriesIds: ['other'] }),
      tl('5', 'Deleted', [], { itemIds: ['g1'], deleted: true }),
    ];
    expect(timelinesFor(book, list).map((x) => x.id)).toEqual(['1', '2', '3']);
  });

  it('finds events by who, where or what book', () => {
    const list = [
      tl('2', 'War', [ev('w2', 2, { characterIds: ['ari'] }), ev('w1', 1, { characterIds: ['ari', 'ren'], placeIds: ['k'] })]),
      tl('1', 'Abbey', [ev('a1', 1, { placeIds: ['k'] })]),
    ];
    expect(eventsWhere(list, (e) => !!e.characterIds?.includes('ari')).map((r) => r.event.id)).toEqual(['w1', 'w2']);
    expect(eventsWhere(list, (e) => !!e.placeIds?.includes('k')).map((r) => `${r.timeline.name}:${r.event.id}`)).toEqual(['Abbey:a1', 'War:w1']);
  });

  it('lets a deleted character, place or book go', () => {
    const list = [
      tl('1', 'War', [ev('w1', 1, { characterIds: ['ari', 'ren'], placeIds: ['k'], itemId: 'g1', where: 'Chapter 3', fileId: 'f', cfi: 'x' })], { itemIds: ['g1', 'g2'] }),
      tl('2', 'Untouched', [ev('u', 1)]),
    ];
    expect(timelinesWithout(list, { characterId: 'ari' }).map((x) => x.events[0].characterIds)).toEqual([['ren']]);
    expect(timelinesWithout(list, { placeId: 'k' }).map((x) => x.events[0].placeIds)).toEqual([[]]);
    const noBook = timelinesWithout(list, { itemId: 'g1' });
    expect(noBook).toHaveLength(1);
    expect(noBook[0].itemIds).toEqual(['g2']);
    expect(noBook[0].events[0]).toEqual({ id: 'w1', title: 'w1', order: 1, characterIds: ['ari', 'ren'], placeIds: ['k'] });
    expect(timelinesWithout(list, { characterId: 'nobody' })).toEqual([]);
  });

  it('writes an event in a line', () => {
    expect(eventLine({ when: 'Year 298', title: 'The fall of Red Keep' })).toBe('Year 298 · The fall of Red Keep');
    expect(eventLine({ title: 'A feast' })).toBe('A feast');
  });
});
