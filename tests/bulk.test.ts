import { describe, expect, it } from 'vitest';
import { addId, addSeries, addToList, countLabel, removeFromList, removeId, removeSeries, shareLabel, tally } from '../src/lib/bulk';
import { seriesOf } from '../src/lib/series';
import type { Item, ReadingList } from '../src/lib/types';

const t = '2026-01-01T00:00:00.000Z';
const item = (id: string, fields: Partial<Item> = {}): Item => ({
  id,
  createdAt: t,
  updatedAt: t,
  type: 'book',
  title: id,
  authorIds: [],
  genreIds: [],
  tagIds: [],
  ...fields,
});
/** A lookup over records, as the library would answer it. */
const lookup = <T extends { id: string }>(records: T[]) => (id: string) => records.find((r) => r.id === id);

describe('tally', () => {
  it('counts each value once per item, most common first', () => {
    const items = [item('a', { tagIds: ['x', 'y', 'x'] }), item('b', { tagIds: ['y'] }), item('c')];
    expect(tally(items, (i) => i.tagIds)).toEqual([
      ['y', 2],
      ['x', 1],
    ]);
  });
});

describe('ids on several items', () => {
  const a = item('a', { characterIds: ['harry'] });
  const b = item('b');
  const c = item('c', { characterIds: ['ron', 'harry'] });

  it('adds only where missing, and undo takes back only those', () => {
    const change = addId([a, b, c], 'characterIds', 'ron');
    expect(change.records.map((r) => [r.id, r.characterIds])).toEqual([
      ['a', ['harry', 'ron']],
      ['b', ['ron']],
    ]);
    // Meanwhile another character was added to a: undo keeps it.
    const later = [{ ...change.records[0], characterIds: ['harry', 'ron', 'neville'] }, change.records[1], c];
    expect(change.undo(lookup(later)).map((r) => [r.id, r.characterIds])).toEqual([
      ['a', ['harry', 'neville']],
      ['b', []],
    ]);
  });

  it('removes where present, and undo puts it back in its place', () => {
    const change = removeId([a, b, c], 'characterIds', 'harry');
    expect(change.records.map((r) => [r.id, r.characterIds])).toEqual([
      ['a', []],
      ['c', ['ron']],
    ]);
    expect(change.undo(lookup(change.records)).map((r) => [r.id, r.characterIds])).toEqual([
      ['a', ['harry']],
      ['c', ['ron', 'harry']],
    ]);
  });

  it('undo leaves alone items that were deleted or already have it back', () => {
    const change = removeId([a, c], 'characterIds', 'harry');
    expect(change.undo(lookup([{ ...c, characterIds: ['harry'] }]))).toEqual([]);
  });

  it('works on genres and tags, which every item has', () => {
    const change = addId([item('x', { genreIds: ['g1'] })], 'genreIds', 'g2');
    expect(change.records[0].genreIds).toEqual(['g1', 'g2']);
  });
});

describe('series on several items', () => {
  const none = item('none');
  const other = item('other', { seriesId: 'world', seriesNumber: '3' });
  const inIt = item('in', { seriesId: 'main', seriesNumber: '2', moreSeries: [{ id: 'world', number: '7' }] });

  it('adds the series without a number: the main one only for items with none', () => {
    const change = addSeries([none, other, inIt], 'main');
    expect(change.records.map((r) => [r.id, seriesOf(r)])).toEqual([
      ['none', [{ id: 'main' }]],
      ['other', [{ id: 'world', number: '3' }, { id: 'main' }]],
    ]);
    expect(change.undo(lookup(change.records)).map((r) => [r.id, seriesOf(r)])).toEqual([
      ['none', []],
      ['other', [{ id: 'world', number: '3' }]],
    ]);
  });

  it('removes the series, and undo restores its number and its place as the main series', () => {
    const change = removeSeries([none, other, inIt], 'main');
    expect(change.records.map((r) => [r.id, r.seriesId, r.seriesNumber])).toEqual([['in', 'world', '7']]);
    const back = change.undo(lookup(change.records));
    expect(back.map((r) => [r.seriesId, r.seriesNumber, r.moreSeries])).toEqual([['main', '2', [{ id: 'world', number: '7' }]]]);
  });
});

describe('lists', () => {
  const list: ReadingList = {
    id: 'l',
    createdAt: t,
    updatedAt: t,
    name: 'Summer',
    entries: [{ itemId: 'a' }, { itemId: 'b', note: 'a gift' }, { itemId: 'c' }],
  };

  it('adds the missing items to the end, once', () => {
    const change = addToList(list, ['c', 'd', 'e', 'd']);
    expect(change.records[0].entries.map((e) => e.itemId)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(change.undo(lookup(change.records))[0].entries.map((e) => e.itemId)).toEqual(['a', 'b', 'c']);
    expect(addToList(list, ['a']).records).toEqual([]);
  });

  it('removes items, and undo puts them back in order with their notes', () => {
    const change = removeFromList(list, ['b', 'c', 'x']);
    expect(change.records[0].entries).toEqual([{ itemId: 'a' }]);
    const later = { ...change.records[0], entries: [{ itemId: 'a' }, { itemId: 'z' }] };
    expect(change.undo(lookup([later]))[0].entries).toEqual([
      { itemId: 'a' },
      { itemId: 'b', note: 'a gift' },
      { itemId: 'c' },
      { itemId: 'z' },
    ]);
  });
});

describe('labels', () => {
  it('names what is selected', () => {
    expect(countLabel([item('a'), item('b')])).toBe('2 books');
    expect(countLabel([item('a', { type: 'manga' }), item('b')])).toBe('2 books');
    expect(countLabel([item('a', { type: 'manga' })])).toBe('1 manga');
    expect(countLabel([item('a', { type: 'fic' }), item('b', { type: 'fic' })])).toBe('2 fics');
    expect(countLabel([item('a', { type: 'fic' }), item('b')])).toBe('2 items');
  });

  it('says how many have a value', () => {
    expect(shareLabel(3, 3)).toBe('all 3');
    expect(shareLabel(1, 3)).toBe('1 of 3');
    expect(shareLabel(1, 1)).toBe('');
  });
});
