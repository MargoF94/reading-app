// Word review: flashcards for the words you've saved. A word you remember comes back after
// a longer gap each time (1 day, 3 days, then growing); one you forget comes back the same
// day. This is the usual spaced-repetition scheme of flashcard apps, kept simple.
import { addDays } from './schedule';
import type { VocabWord, WordReview } from './types';

export type Grade = 'again' | 'good' | 'easy';

export const START_EASE = 2.5;
const MIN_EASE = 1.3;

/** Due on `day` (YYYY-MM-DD): never reviewed yet, or its day has come. */
export function isDue(w: VocabWord, day: string): boolean {
  return !w.review || w.review.due <= day;
}

/** Words to review on `day`: ones seen before first (the most overdue first), then new ones as they were added. */
export function dueWords(words: VocabWord[], day: string): VocabWord[] {
  const seen = words.filter((w) => w.review && w.review.due <= day).sort((a, b) => a.review!.due.localeCompare(b.review!.due));
  const fresh = words.filter((w) => !w.review).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return [...seen, ...fresh];
}

/** New words brought into one review, at most; the rest wait for the next one. */
export const NEW_PER_REVIEW = 20;

/** One review's words: every word due to go over again, then up to NEW_PER_REVIEW new ones. */
export function reviewWords(words: VocabWord[], day: string, newLimit = NEW_PER_REVIEW): VocabWord[] {
  const due = dueWords(words, day);
  const again = due.filter((w) => w.review);
  return [...again, ...due.filter((w) => !w.review).slice(0, newLimit)];
}

/** Days until the word is shown again after this answer (0: later today). */
export function nextInterval(r: WordReview | undefined, grade: Grade): number {
  const reps = r?.reps ?? 0;
  const interval = r?.interval ?? 0;
  const ease = r?.ease ?? START_EASE;
  if (grade === 'again') return 0;
  if (grade === 'good') return reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval + 1, Math.round(interval * ease));
  return reps === 0 ? 4 : Math.max(interval + 2, Math.round(interval * ease * 1.3));
}

/** The word's review after answering on `day`. */
export function answer(r: WordReview | undefined, grade: Grade, day: string): WordReview {
  const ease = r?.ease ?? START_EASE;
  const interval = nextInterval(r, grade);
  return {
    due: addDays(day, interval),
    interval,
    ease: Math.round((grade === 'again' ? Math.max(MIN_EASE, ease - 0.2) : grade === 'easy' ? ease + 0.15 : ease) * 100) / 100,
    reps: grade === 'again' ? 0 : (r?.reps ?? 0) + 1,
    lapses: (r?.lapses ?? 0) + (grade === 'again' && (r?.reps ?? 0) > 0 ? 1 : 0),
    last: day,
  };
}

/** "later today", "tomorrow", "in 3 days", "in 2 weeks", "in 4 months" */
export function intervalLabel(days: number): string {
  if (days <= 0) return 'later today';
  if (days === 1) return 'tomorrow';
  if (days < 14) return `in ${days} days`;
  if (days < 60) return `in ${Math.round(days / 7)} weeks`;
  if (days < 365) return `in ${Math.round(days / 30)} months`;
  const y = Math.round(days / 36.5) / 10;
  return `in ${y} ${y === 1 ? 'year' : 'years'}`;
}
