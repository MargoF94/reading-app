import { describe, expect, it } from 'vitest';
import { answer, dueWords, intervalLabel, isDue, nextInterval, reviewWords } from '../src/lib/review';
import type { VocabWord } from '../src/lib/types';

const word = (id: string, fields: Partial<VocabWord> = {}): VocabWord => ({
  id,
  createdAt: `2026-11-0${id.length}T00:00:00.000Z`,
  updatedAt: '2026-11-01T00:00:00.000Z',
  itemId: 'b1',
  word: id,
  senses: [{ text: 'a meaning' }],
  ...fields,
});

describe('word review', () => {
  it('spaces reviews further apart while you remember', () => {
    let r = answer(undefined, 'good', '2026-12-01');
    expect(r).toMatchObject({ due: '2026-12-02', interval: 1, reps: 1, ease: 2.5, lapses: 0 });
    r = answer(r, 'good', '2026-12-02');
    expect(r).toMatchObject({ due: '2026-12-05', interval: 3, reps: 2 });
    r = answer(r, 'good', '2026-12-05');
    expect(r).toMatchObject({ due: '2026-12-13', interval: 8, reps: 3 });
    r = answer(r, 'easy', '2026-12-13');
    expect(r.interval).toBe(26); // 8 × 2.5 × 1.3
    expect(r.ease).toBe(2.65);
  });

  it('brings a forgotten word back the same day, and grows its gaps more slowly after', () => {
    const learned = { due: '2026-12-10', interval: 10, ease: 2.5, reps: 3, lapses: 0, last: '2026-11-30' };
    const r = answer(learned, 'again', '2026-12-10');
    expect(r).toMatchObject({ due: '2026-12-10', interval: 0, reps: 0, lapses: 1, ease: 2.3 });
    expect(answer(r, 'good', '2026-12-10')).toMatchObject({ interval: 1, reps: 1 });
    expect(answer(undefined, 'again', '2026-12-01').lapses).toBe(0); // not learned yet: not a lapse
    expect(nextInterval(undefined, 'easy')).toBe(4);
  });

  it('never lets the gaps shrink to nothing', () => {
    let r = { due: '2026-12-01', interval: 1, ease: 1.3, reps: 2, lapses: 5, last: '2026-11-30' };
    r = answer(r, 'again', '2026-12-01');
    expect(r.ease).toBe(1.3);
    expect(nextInterval({ ...r, reps: 2, interval: 1 }, 'good')).toBe(2);
  });

  it('lists what’s due: words seen before (most overdue first), then new ones as added', () => {
    const words = [
      word('new2', { createdAt: '2026-11-05T00:00:00.000Z' }),
      word('later', { review: { due: '2026-12-09', interval: 5, ease: 2.5, reps: 2, lapses: 0, last: '2026-12-04' } }),
      word('due', { review: { due: '2026-12-04', interval: 3, ease: 2.5, reps: 2, lapses: 0, last: '2026-12-01' } }),
      word('overdue', { review: { due: '2026-12-01', interval: 1, ease: 2.5, reps: 1, lapses: 0, last: '2026-11-30' } }),
      word('new1', { createdAt: '2026-11-02T00:00:00.000Z' }),
    ];
    expect(dueWords(words, '2026-12-04').map((w) => w.id)).toEqual(['overdue', 'due', 'new1', 'new2']);
    expect(isDue(words[1], '2026-12-04')).toBe(false);
    expect(isDue(words[1], '2026-12-09')).toBe(true);
  });

  it('says when a word comes back in plain words', () => {
    expect([0, 1, 4, 13, 20, 90, 400].map(intervalLabel)).toEqual([
      'later today',
      'tomorrow',
      'in 4 days',
      'in 13 days',
      'in 3 weeks',
      'in 3 months',
      'in 1.1 years',
    ]);
  });

  it('brings in at most 20 new words a review, after the ones to go over again', () => {
    const many = Array.from({ length: 30 }, (_, i) => word(`n${String(i).padStart(2, '0')}`, { createdAt: `2026-11-01T00:00:${String(i).padStart(2, '0')}.000Z` }));
    const again = word('a', { review: { due: '2026-12-01', interval: 1, ease: 2.5, reps: 1, lapses: 0, last: '2026-11-30' } });
    const later = word('b', { review: { due: '2026-12-09', interval: 9, ease: 2.5, reps: 3, lapses: 0, last: '2026-11-30' } });
    const r = reviewWords([...many, again, later], '2026-12-02');
    expect(r).toHaveLength(21);
    expect(r[0].id).toBe('a');
    expect(r.slice(1).map((w) => w.id)).toEqual(many.slice(0, 20).map((w) => w.id));
    expect(reviewWords(many, '2026-12-02', 5)).toHaveLength(5);
  });
});
