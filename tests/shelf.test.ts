import { describe, expect, it } from 'vitest';
import { contrast, type Rgb } from '../src/lib/coverColour';
import { clothColour, shelfOrder, spineAuthor, spineInk, spineSize, spineTitle } from '../src/lib/shelf';
import type { Item } from '../src/lib/types';

const item = (id: string, f: Partial<Item> = {}): Item =>
  ({ id, createdAt: '', updatedAt: '', type: 'book', title: id, authorIds: [], genreIds: [], tagIds: [], ...f }) as Item;

describe('bookshelf', () => {
  it('makes longer books thicker, within limits, and a series the same height', () => {
    expect(spineSize(item('a', { book: { pageCount: 270, purchases: [] } as Item['book'] })).width).toBe(30);
    expect(spineSize(item('a', { book: { pageCount: 2000, purchases: [] } as Item['book'] })).width).toBe(52);
    expect(spineSize(item('a', { book: { pageCount: 40, purchases: [] } as Item['book'] })).width).toBe(20);
    expect(spineSize(item('a')).width).toBe(26); // no page count
    expect(spineSize(item('f', { type: 'fic', wordCount: 81000 })).width).toBe(30); // 270 pages' worth
    const v1 = spineSize(item('v1', { seriesId: 's', title: 'One' }));
    const v2 = spineSize(item('v2', { seriesId: 's', title: 'Two' }));
    expect(v1.height).toBe(v2.height);
    expect(spineSize(item('m', { type: 'manga' })).height).toBe(168);
  });

  it('colours a series alike when its covers can’t be read', () => {
    expect(clothColour(item('a', { seriesId: 's' }))).toEqual(clothColour(item('b', { seriesId: 's' })));
  });

  it('writes in whichever reads better', () => {
    const navy: Rgb = [20, 40, 75];
    const cream: Rgb = [232, 226, 214];
    expect(spineInk(navy)).toBe('rgb(248 244 236)');
    expect(spineInk(cream)).toBe('rgb(34 34 34)');
    expect(contrast(cream, [34, 34, 34])).toBeGreaterThan(4.5);
  });

  it('prints short titles and surnames', () => {
    expect(spineTitle('Harbor Lights, Vol. 3')).toBe('Harbor Lights 3');
    expect(spineTitle('Saga Volume 10')).toBe('Saga 10');
    expect(spineTitle('The Glass Abbey')).toBe('The Glass Abbey');
    expect(spineAuthor('Mira Holt')).toBe('Holt');
    expect(spineAuthor('岡部凛')).toBe('岡部凛');
  });

  it('stands books in author order, a series in its order', () => {
    const authors: Record<string, string> = { a: 'Mira Holt', b: 'Ada Linwood', c: 'Mira Holt', d: 'Mira Holt' };
    const series: Record<string, string> = { a: 'Glass Abbey', c: 'Glass Abbey' };
    const list = [
      item('a', { seriesNumber: '2', title: 'Salt Choir' }),
      item('b', { title: 'Paper Lanterns' }),
      item('c', { seriesNumber: '1', title: 'Glass Abbey' }),
      item('d', { title: 'Clockmaker' }),
    ];
    const sorted = [...list].sort(shelfOrder((i) => authors[i.id], (i) => series[i.id] ?? ''));
    expect(sorted.map((i) => i.id)).toEqual(['d', 'c', 'a', 'b']);
  });
});
