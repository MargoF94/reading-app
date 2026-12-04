import { describe, expect, it } from 'vitest';
import { nextInSeries, nextLabel, type SeriesLookup } from '../src/lib/nextInSeries';
import type { Item, Status } from '../src/lib/types';

const item = (id: string, type: Item['type'], seriesId: string | undefined, number: string | undefined, f: Partial<Item> = {}): Item =>
  ({ id, createdAt: '', updatedAt: '', type, title: id, authorIds: [], genreIds: [], tagIds: [], seriesId, seriesNumber: number, ...f }) as Item;

function lookup(status: Record<string, Status>, finished: Record<string, string> = {}, totals: Record<string, number> = {}): SeriesLookup {
  return { status: (id) => status[id] ?? 'want-to-read', finished: (id) => finished[id], total: (id) => totals[id] };
}

describe('next in your series', () => {
  const manga = ['1', '2', '3', '4', '5'].map((n) => item(`h${n}`, 'manga', 'hl', n, { title: `Harbor Lights, Vol. ${n}` }));
  const books = [item('g1', 'book', 'ga', '1', { title: 'The Glass Abbey' }), item('g2', 'book', 'ga', '2', { title: 'The Salt Choir' })];

  it('offers the one after the last finished', () => {
    const x = nextInSeries(manga, lookup({ h1: 'read', h2: 'read', h3: 'read' }, { h3: '2026-11-28' }));
    expect(x).toHaveLength(1);
    expect(x[0]).toMatchObject({ seriesId: 'hl', number: '4', after: { number: '3', date: '2026-11-28' } });
    expect(x[0].item?.id).toBe('h4');
    expect(nextLabel(x[0])).toBe('Vol. 4');
  });

  it('names the missing one when the series’ length is known', () => {
    const x = nextInSeries(books, lookup({ g1: 'read', g2: 'read' }, { g2: '2026-11-21' }, { ga: 4 }));
    expect(x[0]).toMatchObject({ number: '3', type: 'book' });
    expect(x[0].item).toBeUndefined();
    expect(nextLabel(x[0])).toBe('Book 3');
    // Length unknown, or all read: nothing.
    expect(nextInSeries(books, lookup({ g1: 'read', g2: 'read' }))).toEqual([]);
    expect(nextInSeries(books, lookup({ g1: 'read', g2: 'read' }, {}, { ga: 2 }))).toEqual([]);
  });

  it('leaves out series in progress, paused, stopped or not started', () => {
    expect(nextInSeries(manga, lookup({ h1: 'read', h2: 'currently-reading' }))).toEqual([]);
    expect(nextInSeries(manga, lookup({ h1: 'read', h4: 'on-hold' }))).toEqual([]);
    expect(nextInSeries(manga, lookup({ h1: 'read', h2: 'dnf' }))).toEqual([]);
    expect(nextInSeries(manga, lookup({}))).toEqual([]);
  });

  it('skips ones already read further on, and counts other editions as read', () => {
    const x = nextInSeries(manga, lookup({ h1: 'read', h2: 'other-edition', h3: 'want-to-read', h4: 'read' }));
    expect(x[0].item?.id).toBe('h5'); // after the highest read
    const y = nextInSeries(manga, lookup({ h1: 'read', h2: 'other-edition' }));
    expect(y[0].item?.id).toBe('h3');
  });

  it('titles books and fics, most recently continued first', () => {
    const fics = [item('f1', 'fic', 'lk', '1'), item('f2', 'fic', 'lk', '2', { title: 'Salt and Stars' })];
    const x = nextInSeries([...manga, ...fics], lookup({ h1: 'read', f1: 'read' }, { h1: '2026-10-01', f1: '2026-11-02' }));
    expect(x.map((n) => nextLabel(n))).toEqual(['Part 2 · Salt and Stars', 'Vol. 2']);
  });

  it('shows a book next in two series once', () => {
    const a = item('a', 'book', 's1', '1', { moreSeries: [{ id: 's2', number: '1' }] });
    const b = item('b', 'book', 's1', '2', { moreSeries: [{ id: 's2', number: '2' }] });
    expect(nextInSeries([a, b], lookup({ a: 'read' }))).toHaveLength(1);
  });
});
