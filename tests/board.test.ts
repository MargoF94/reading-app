import { describe, expect, it } from 'vitest';
import { canMove, columnOf, movesFrom, nextPlans, shownColumns, sortColumn, upcomingSessions } from '../src/lib/board';
import type { Item, Reading, ReadingSession } from '../src/lib/types';

const t = '2026-12-01T00:00:00.000Z';
const item = (id: string, createdAt = t): Item => ({
  id,
  createdAt,
  updatedAt: t,
  type: 'book',
  title: id,
  authorIds: [],
  genreIds: [],
  tagIds: [],
});
const session = (id: string, itemId: string, date: string, extra: Partial<ReadingSession> = {}): ReadingSession => ({
  id,
  createdAt: t,
  updatedAt: t,
  itemId,
  date,
  start: '21:00',
  minutes: 30,
  ...extra,
});
const reading = (itemId: string, extra: Partial<Reading>): Reading => ({
  id: `r-${itemId}`,
  createdAt: t,
  updatedAt: t,
  itemId,
  outcome: 'reading',
  unit: 'pages',
  log: [],
  ...extra,
});

describe('columnOf', () => {
  it('puts each book in one column, Reading over a plan over Want to Read', () => {
    expect(columnOf('currently-reading', true)).toBe('reading');
    expect(columnOf('want-to-read', true)).toBe('scheduled');
    expect(columnOf('on-hold', true)).toBe('scheduled');
    expect(columnOf('want-to-read', false)).toBe('want');
    expect(columnOf('read', false)).toBe('read');
    // A finished book with time still planned stays with the books read.
    expect(columnOf('read', true)).toBe('read');
  });

  it('leaves out books on hold without a plan, did-not-finish and read in another edition', () => {
    expect(columnOf('on-hold', false)).toBeNull();
    expect(columnOf('dnf', false)).toBeNull();
    expect(columnOf('other-edition', false)).toBeNull();
  });
});

describe('moves', () => {
  it('lets books move on, and back where nothing is lost', () => {
    expect(movesFrom('want')).toEqual(['scheduled', 'reading', 'read']);
    expect(movesFrom('scheduled')).toEqual(['want', 'reading', 'read']);
    expect(movesFrom('reading')).toEqual(['want', 'read']);
    // A read book goes back only by being read again, so its finish date stays.
    expect(movesFrom('read')).toEqual(['reading']);
    expect(canMove('reading', 'scheduled')).toBe(false);
    expect(canMove('read', 'want')).toBe(false);
    expect(canMove('want', 'want')).toBe(false);
  });
});

describe('plans', () => {
  const now = new Date('2026-12-10T12:00:00');
  it('finds each book’s next planned time, soonest first; past ones don’t count', () => {
    const plans = nextPlans(
      [
        session('s1', 'a', '2026-12-12'),
        session('s2', 'a', '2026-12-11'),
        session('s3', 'b', '2026-12-01'), // over
        session('s4', 'c', '2026-12-01', { repeat: 'daily' }), // every day: tonight
      ],
      now,
    );
    expect(plans.get('a')?.toDateString()).toBe(new Date('2026-12-11T21:00:00').toDateString());
    expect(plans.has('b')).toBe(false);
    expect(plans.get('c')?.getDate()).toBe(10);
  });

  it('lists the sessions still to come for a book', () => {
    const all = [session('s1', 'a', '2026-12-12'), session('s2', 'a', '2026-12-01'), session('s3', 'b', '2026-12-12')];
    expect(upcomingSessions(all, 'a', now).map((s) => s.id)).toEqual(['s1']);
  });
});

describe('sortColumn', () => {
  const readings: Record<string, Reading[]> = {
    x: [reading('x', { outcome: 'finished', startDate: '2026-11-01', finishDate: '2026-11-20' })],
    y: [reading('y', { outcome: 'finished', startDate: '2026-12-01', finishDate: '2026-12-05' })],
    p: [reading('p', { startDate: '2026-12-01', log: [{ id: 'e', date: '2026-12-09', unit: 'pages', value: 40 }] })],
    q: [reading('q', { startDate: '2026-12-08' })],
  };
  const of = (id: string) => readings[id] ?? [];
  it('puts the newest wanted, the soonest planned, the latest active and the latest read first', () => {
    expect(sortColumn('want', [item('o', '2026-01-01T00:00:00Z'), item('n', '2026-06-01T00:00:00Z')], of, new Map()).map((i) => i.id)).toEqual(['n', 'o']);
    const plans = new Map([
      ['late', new Date('2026-12-20T21:00:00')],
      ['soon', new Date('2026-12-11T21:00:00')],
    ]);
    expect(sortColumn('scheduled', [item('late'), item('soon')], of, plans).map((i) => i.id)).toEqual(['soon', 'late']);
    expect(sortColumn('reading', [item('q'), item('p')], of, new Map()).map((i) => i.id)).toEqual(['p', 'q']);
    expect(sortColumn('read', [item('x'), item('y')], of, new Map()).map((i) => i.id)).toEqual(['y', 'x']);
  });
});

describe('shownColumns', () => {
  it('hides the hidden columns, but never all of them', () => {
    expect(shownColumns(['scheduled']).map((c) => c.id)).toEqual(['want', 'reading', 'read']);
    expect(shownColumns(undefined).length).toBe(4);
    expect(shownColumns(['want', 'scheduled', 'reading', 'read']).length).toBe(4);
  });
});
