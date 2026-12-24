// The board: books in columns by where they stand, like cards on a task board (see BoardPage).
// A book is in one column at most: Reading wins over a plan, a plan over Want to Read.
import { activeReading, lastFinishDate, latestEntry } from './reading';
import { nextOccurrence } from './schedule';
import type { BoardColumnId, Item, Reading, ReadingSession, Status } from './types';

export type { BoardColumnId };

export interface BoardColumn {
  id: BoardColumnId;
  title: string;
  /** The Japanese subtitle on the column's patch (Task Hub look). */
  jp: string;
  /** What fills it, said when it's empty. */
  empty: string;
  /** One line under the heading. */
  note?: string;
}

export const BOARD_COLUMNS: BoardColumn[] = [
  { id: 'want', title: 'Want to Read', jp: '読みたい', empty: 'Books you want to read show here. Add one, or drag one back here.' },
  {
    id: 'scheduled',
    title: 'Scheduled',
    jp: '予定',
    empty: 'Books with reading time planned show here. Drag a book here to plan it.',
    note: 'Reading time planned, not started yet.',
  },
  { id: 'reading', title: 'Reading', jp: '読書中', empty: 'Nothing in progress. Drag a book here to start it.' },
  { id: 'read', title: 'Read', jp: '読了', empty: 'Books you finish show here.', note: 'The 5 you finished last.' },
];

export const BOARD_COLUMN = Object.fromEntries(BOARD_COLUMNS.map((c) => [c.id, c])) as Record<BoardColumnId, BoardColumn>;

/** How many books Read shows: the latest ones. */
export const READ_SHOWN = 5;
/** How many books Want to Read shows before "Show all". */
export const WANT_SHOWN = 20;

/**
 * The column a book is in, or none: books on hold without a plan, did-not-finish and "read in
 * another edition" aren't on the board.
 */
export function columnOf(status: Status, planned: boolean): BoardColumnId | null {
  if (status === 'currently-reading') return 'reading';
  if (planned && (status === 'want-to-read' || status === 'on-hold')) return 'scheduled';
  if (status === 'want-to-read') return 'want';
  if (status === 'read') return 'read';
  return null;
}

/** Where a book can go from a column. Read books go back only by being read again. */
export function movesFrom(from: BoardColumnId): BoardColumnId[] {
  switch (from) {
    case 'want':
      return ['scheduled', 'reading', 'read'];
    case 'scheduled':
      return ['want', 'reading', 'read'];
    case 'reading':
      return ['want', 'read'];
    case 'read':
      return ['reading'];
  }
}

export const canMove = (from: BoardColumnId, to: BoardColumnId): boolean => movesFrom(from).includes(to);

/** The next planned reading time of each book (ongoing ones count), soonest first per book. */
export function nextPlans(sessions: ReadingSession[], now: Date): Map<string, Date> {
  const out = new Map<string, Date>();
  for (const s of sessions) {
    const o = nextOccurrence(s, now);
    if (!o) continue;
    const had = out.get(s.itemId);
    if (!had || o.startAt < had) out.set(s.itemId, o.startAt);
  }
  return out;
}

/** The plans that keep a book in Scheduled: its sessions still to come. */
export function upcomingSessions(sessions: ReadingSession[], itemId: string, now: Date): ReadingSession[] {
  return sessions.filter((s) => s.itemId === itemId && !!nextOccurrence(s, now));
}

/** When a book was last read in: its latest progress, else when it was started, else added. */
export function lastActivity(item: Item, readings: Reading[]): string {
  const r = activeReading(readings);
  return latestEntry(r)?.date ?? r?.startDate ?? item.createdAt.slice(0, 10);
}

/** Each column's books in its order: newest first, soonest plan first, latest read first. */
export function sortColumn(
  id: BoardColumnId,
  items: Item[],
  readingsOf: (id: string) => Reading[],
  plans: Map<string, Date>,
): Item[] {
  const list = [...items];
  switch (id) {
    case 'want':
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case 'scheduled':
      return list.sort((a, b) => (plans.get(a.id)?.getTime() ?? 0) - (plans.get(b.id)?.getTime() ?? 0));
    case 'reading':
      return list.sort((a, b) => lastActivity(b, readingsOf(b.id)).localeCompare(lastActivity(a, readingsOf(a.id))));
    case 'read':
      return list.sort((a, b) => (lastFinishDate(readingsOf(b.id)) ?? '').localeCompare(lastFinishDate(readingsOf(a.id)) ?? ''));
  }
}

/** The columns shown: all but the hidden ones, and never none. */
export function shownColumns(hidden: readonly string[] | undefined): BoardColumn[] {
  const shown = BOARD_COLUMNS.filter((c) => !hidden?.includes(c.id));
  return shown.length ? shown : BOARD_COLUMNS;
}
