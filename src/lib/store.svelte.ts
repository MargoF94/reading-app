// In-memory library backed by IndexedDB. Components read `library.*`;
// all writes go through the methods here so they persist and trigger sync.
import { linkedPseudonyms, pseudonymsOf, unlinkedPseudonym } from './authors';
import { defaultSettings } from './constants';
import { discardCover } from './covers';
import * as db from './db';
import { emptyCollections, mergeCollections } from './merge';
import { characterIndex } from './characters';
import { withoutLinksTo } from './connections';
import { withoutPlace } from './places';
import { timelinesWithout } from './timelines';
import { pinnedItems, unpinsOn } from './pins';
import { readerProgress } from './reader';
import { itemStatus, sortReadings, transition } from './reading';
import { inSeries } from './series';
import { COLLECTION_NAMES, isBookLike } from './types';
import { upgradeCollections, upgrades } from './upgrade';
import type {
  Author,
  BaseRecord,
  FicSite,
  Goal,
  CollectionName,
  Collections,
  Item,
  NamedRecord,
  Reading,
  ReadingList,
  Settings,
  ReadingSession,
  Status,
  VocabWord,
  Quote,
  ReaderPosition,
  ReadingTime,
  Character,
  Place,
  Timeline,
  StoredFile,
  InkPage,
} from './types';
import { collator, newId, normalize, nowIso, today } from './util';

type Listener = () => void;

export type NamedCollection = 'publishers' | 'genres' | 'tags' | 'series' | 'authors';

class Library {
  data = $state.raw<Collections>(emptyCollections());
  loaded = $state(false);

  items = $derived(this.data.items.filter((i) => !i.deleted));
  itemsById = $derived(new Map(this.data.items.map((i) => [i.id, i])));

  readingsByItem = $derived.by(() => {
    const map = new Map<string, Reading[]>();
    for (const r of this.data.readings) {
      if (r.deleted) continue;
      const list = map.get(r.itemId);
      if (list) list.push(r);
      else map.set(r.itemId, [r]);
    }
    for (const [k, v] of map) map.set(k, sortReadings(v));
    return map;
  });

  statusById = $derived.by(() => {
    // "Read in another edition" counts only while the item is linked to another edition.
    const editions = new Map<string, number>();
    for (const item of this.items) if (item.workKey) editions.set(item.workKey, (editions.get(item.workKey) ?? 0) + 1);
    const map = new Map<string, Status>();
    for (const item of this.items) {
      const linked = !!item.workKey && (editions.get(item.workKey) ?? 0) > 1;
      map.set(item.id, itemStatus(this.readingsByItem.get(item.id) ?? [], !!item.otherEdition && linked));
    }
    return map;
  });

  /** Pinned to the top of Home, the most recently pinned first. */
  pinned = $derived(pinnedItems(this.items));

  lists = $derived(
    this.data.lists.filter((l) => !l.deleted).sort((a, b) => collator.compare(a.name, b.name)),
  );

  /** Learned words, in the order they were added. */
  vocabulary = $derived(
    this.data.vocabulary.filter((w) => !w.deleted).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  );

  /** Saved quotes, in the order they were added. */
  quotes = $derived(
    this.data.quotes.filter((q) => !q.deleted).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  );

  /** Characters with a page (records), by name. */
  characters = $derived(this.data.characters.filter((c) => !c.deleted).sort((a, b) => collator.compare(a.name, b.name)));

  /** Timelines (events in order, for series and books), by name. */
  timelines = $derived(this.data.timelines.filter((t) => !t.deleted).sort((a, b) => collator.compare(a.name, b.name)));

  /** Handwriting on PDF pages, by file and then by page. */
  inkByFile = $derived.by(() => {
    const out = new Map<string, Map<number, InkPage>>();
    for (const p of this.data.ink) {
      if (p.deleted) continue;
      let pages = out.get(p.fileId);
      if (!pages) out.set(p.fileId, (pages = new Map()));
      pages.set(p.page, p);
    }
    return out;
  });

  /** Places (countries, kingdoms, castles…), by name. */
  places = $derived(this.data.places.filter((p) => !p.deleted).sort((a, b) => collator.compare(a.name, b.name)));

  /** Every character, including fic character tags without a page yet. */
  characterIndex = $derived(characterIndex(this.data.characters, this.items));

  /** Time spent reading, oldest first. */
  readingTime = $derived(
    this.data.readingTime.filter((t) => !t.deleted).sort((a, b) => (a.start ?? a.date).localeCompare(b.start ?? b.date)),
  );

  /** Planned reading sessions. */
  schedule = $derived.by(() => {
    const ids = new Set(this.items.map((i) => i.id));
    return this.data.schedule.filter((s) => !s.deleted && ids.has(s.itemId));
  });

  settings = $derived<Settings>(
    this.data.settings.find((s) => s.id === 'settings' && !s.deleted) ?? defaultSettings(''),
  );

  #listeners = new Set<Listener>();

  // Other open tabs of the app (e.g. one opened by a bookmarklet) share their
  // changes here, so every tab's in-memory copy stays current and can sync it.
  #channel: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('reading-app-library') : null;

  constructor() {
    this.#channel?.addEventListener('message', (e: MessageEvent) => {
      const { name, records, local } = e.data as { name: CollectionName; records: BaseRecord[]; local: boolean };
      if (!this.loaded || !COLLECTION_NAMES.includes(name)) return;
      // Already saved to IndexedDB by the other tab: only update memory.
      this.data = mergeCollections(this.data, { ...emptyCollections(), [name]: records });
      if (local) this.#emit();
    });
  }

  #broadcast(name: CollectionName, records: BaseRecord[], local: boolean) {
    try {
      this.#channel?.postMessage({ name, records, local });
    } catch {
      /* ignore: another tab will catch up when it next loads */
    }
  }

  async load(): Promise<void> {
    this.data = await db.loadAll();
    this.loaded = true;
    // Records saved by an older version of the app: brought up to date once, and synced.
    const up = upgrades(this.data);
    if (up.items.length) await this.put('items', up.items);
    if (up.readings.length) await this.put('readings', up.readings);
  }

  /** Called after every local change (used to schedule sync). */
  onChange(fn: Listener): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  #emit() {
    for (const fn of this.#listeners) fn();
  }

  /** Inserts or updates records, stamping updatedAt. */
  async put<K extends CollectionName>(name: K, records: Collections[K][number][]): Promise<void> {
    if (records.length === 0) return;
    const now = nowIso();
    // Snapshot: records may contain reactive proxies, which IndexedDB cannot store.
    const stamped = records.map((r) => ({ ...$state.snapshot(r), createdAt: r.createdAt || now, updatedAt: now }));
    const ids = new Set(stamped.map((r) => r.id));
    const next = [...(this.data[name] as BaseRecord[]).filter((r) => !ids.has(r.id)), ...stamped];
    this.data = { ...this.data, [name]: next };
    await db.saveRecords(name, stamped);
    this.#broadcast(name, stamped, true);
    this.#emit();
  }

  /** Soft-deletes records so the deletion syncs to other devices. */
  async remove<K extends CollectionName>(name: K, records: BaseRecord[]): Promise<void> {
    await this.put(name, records.map((r) => ({ ...r, deleted: true })) as Collections[K][number][]);
  }

  /**
   * Merges records from another copy of the library (sync or import).
   * Only records newer than the local ones are written. Does not trigger sync.
   * Returns the number of changed records.
   */
  async applyRemote(incoming: Collections): Promise<number> {
    // A copy saved by an older version of the app may still have old records.
    const remote = upgradeCollections(incoming);
    const changed: Partial<Record<CollectionName, BaseRecord[]>> = {};
    let count = 0;
    for (const name of COLLECTION_NAMES) {
      const local = new Map((this.data[name] as BaseRecord[]).map((r) => [r.id, r]));
      const newer = (remote[name] as BaseRecord[]).filter((r) => {
        const mine = local.get(r.id);
        return !mine || r.updatedAt > mine.updatedAt;
      });
      if (newer.length) {
        changed[name] = newer;
        count += newer.length;
      }
    }
    if (count === 0) return 0;
    this.data = mergeCollections(this.data, remote);
    for (const [name, records] of Object.entries(changed)) {
      await db.saveRecords(name as CollectionName, records);
      this.#broadcast(name as CollectionName, records, false);
    }
    return count;
  }

  // ---- queries -------------------------------------------------------

  item(id: string): Item | undefined {
    const i = this.itemsById.get(id);
    return i && !i.deleted ? i : undefined;
  }

  readings(itemId: string): Reading[] {
    return this.readingsByItem.get(itemId) ?? [];
  }

  status(itemId: string): Status {
    return this.statusById.get(itemId) ?? 'want-to-read';
  }

  named<K extends NamedCollection>(name: K): Collections[K] {
    return (this.data[name] as NamedRecord[])
      .filter((r) => !r.deleted)
      .sort((a, b) => collator.compare(a.name, b.name)) as Collections[K];
  }

  name(collection: NamedCollection, id: string | undefined): string {
    if (!id) return '';
    return (this.data[collection] as NamedRecord[]).find((r) => r.id === id)?.name ?? '';
  }

  names(collection: NamedCollection, ids: string[]): string[] {
    return ids.map((id) => this.name(collection, id)).filter(Boolean);
  }

  authorNames(item: Item): string {
    return this.names('authors', item.authorIds).join(', ');
  }

  /** Items using a reference record (to warn before deleting it). */
  usageCount(collection: NamedCollection, id: string): number {
    return this.items.filter((i) => {
      switch (collection) {
        case 'authors':
          return i.authorIds.includes(id);
        case 'genres':
          return i.genreIds.includes(id);
        case 'tags':
          return i.tagIds.includes(id);
        case 'series':
          return inSeries(i, id);
        case 'publishers':
          return i.book?.publisherId === id;
      }
    }).length;
  }

  /** Distinct values of a fic tag field, for suggestions. */
  ficValues(field: 'fandoms' | 'relationships' | 'characters' | 'additionalTags'): string[] {
    const set = new Set<string>();
    for (const i of this.items) for (const v of i.fic?.[field] ?? []) set.add(v);
    return [...set].sort(collator.compare);
  }

  // ---- writes --------------------------------------------------------

  /** Finds a reference record by name (case-insensitive) or creates it. */
  async ensureNamed(collection: NamedCollection, name: string): Promise<string> {
    const trimmed = name.trim();
    const key = normalize(trimmed);
    const existing = (this.data[collection] as NamedRecord[]).find(
      (r) => !r.deleted && normalize(r.name) === key,
    );
    if (existing) return existing.id;
    const now = nowIso();
    const rec: NamedRecord = { id: newId(), createdAt: now, updatedAt: now, name: trimmed };
    if (collection === 'authors') (rec as Author).altNames = [];
    await this.put(collection, [rec] as never);
    return rec.id;
  }

  async saveItem(item: Item): Promise<void> {
    await this.put('items', [item]);
  }

  async deleteItem(item: Item): Promise<void> {
    await this.remove('readings', this.readings(item.id));
    await this.remove('vocabulary', this.wordsFor(item.id));
    await this.remove('quotes', this.quotesFor(item.id));
    await this.remove('readingTime', this.timeFor(item.id));
    await this.remove('schedule', this.schedule.filter((s) => s.itemId === item.id));
    await this.removeInk(this.data.ink.filter((p) => p.itemId === item.id && !p.deleted));
    // Timelines keep its events, without the book.
    const timelines = timelinesWithout(this.timelines, { itemId: item.id });
    if (timelines.length) await this.put('timelines', timelines);
    await this.remove('items', [item]);
    await discardCover(item.coverUrl);
    for (const img of item.images ?? []) await discardCover(img.url);
  }

  /** Adds many records at once (imports). */
  async importRecords(records: Partial<Collections>): Promise<void> {
    for (const name of COLLECTION_NAMES) {
      const recs = records[name];
      if (recs?.length) await this.put(name, recs as never);
    }
  }

  /** Existing fic with this AO3 work id. */
  ficByWorkId(workId: string | undefined, site: FicSite = 'ao3'): Item | undefined {
    return workId ? this.items.find((i) => i.fic?.workId === workId && (i.fic.site ?? 'ao3') === site) : undefined;
  }

  /** Existing book or manga with this Goodreads id or ISBN-13. */
  bookByIds(goodreadsUrl?: string, isbn13?: string): Item | undefined {
    const gr = goodreadsUrl?.match(/book\/show\/(\d+)/)?.[1];
    return this.items.find(
      (i) =>
        isBookLike(i.type) &&
        ((gr && i.book?.goodreadsUrl?.match(/book\/show\/(\d+)/)?.[1] === gr) || (isbn13 && i.book?.isbn13 === isbn13)),
    );
  }

  async setStatus(item: Item, target: Status, date = today()): Promise<void> {
    const fresh = this.item(item.id);
    if (target === 'other-edition') {
      if (fresh && !fresh.otherEdition) await this.put('items', [{ ...fresh, otherEdition: true }]);
      return;
    }
    const changes = transition(item, this.readings(item.id), target, date, nowIso());
    await this.put('readings', changes.upsert);
    await this.remove('readings', changes.remove);
    // Any other status replaces "Read in another edition"; finished (or stopped), it's no longer pinned to Home.
    const unpin = unpinsOn(target) && !!fresh?.pinnedAt;
    if (fresh && (fresh.otherEdition || unpin)) {
      await this.put('items', [{ ...fresh, otherEdition: undefined, pinnedAt: unpin ? undefined : fresh.pinnedAt }]);
    }
  }

  /**
   * Puts a book back as it was before a status change (Undo): its read-throughs, its pin and
   * "read in another edition", and any planned reading time the change removed.
   */
  async restoreStatus(before: { item: Item; readings: Reading[]; sessions?: ReadingSession[] }): Promise<void> {
    const keep = new Set(before.readings.map((r) => r.id));
    await this.remove('readings', this.readings(before.item.id).filter((r) => !keep.has(r.id)));
    await this.put('readings', before.readings.map((r) => ({ ...r, deleted: undefined })));
    const now = this.item(before.item.id);
    if (now && (now.pinnedAt !== before.item.pinnedAt || now.otherEdition !== before.item.otherEdition)) {
      await this.put('items', [{ ...now, pinnedAt: before.item.pinnedAt, otherEdition: before.item.otherEdition }]);
    }
    if (before.sessions?.length) await this.put('schedule', before.sessions.map((s) => ({ ...s, deleted: undefined })));
  }

  /** Pins an item to the top of Home, or unpins it. */
  async setPinned(item: Item, pinned: boolean): Promise<void> {
    const fresh = this.item(item.id);
    if (!fresh || !!fresh.pinnedAt === pinned) return;
    await this.put('items', [{ ...fresh, pinnedAt: pinned ? nowIso() : undefined }]);
  }

  /** Changes one stored file of an item (bookmarks, …). */
  async updateFile(itemId: string, fileId: string, patch: Partial<StoredFile>): Promise<void> {
    const item = this.item(itemId);
    if (!item?.files?.some((f) => f.id === fileId)) return;
    await this.put('items', [{ ...item, files: item.files.map((f) => (f.id === fileId ? { ...f, ...patch } : f)) }]);
  }

  /** Where reading stopped in an EPUB, kept on the file so other devices continue there. */
  async saveReaderPosition(itemId: string, fileId: string, position: ReaderPosition): Promise<void> {
    const item = this.item(itemId);
    const file = item?.files?.find((f) => f.id === fileId);
    if (!item || !file || file.position?.cfi === position.cfi) return;
    await this.put('items', [{ ...item, files: item.files!.map((f) => (f.id === fileId ? { ...f, position } : f)) }]);
  }

  /** Records reader progress (percent) on the current read-through, if there is one. */
  async logReaderProgress(itemId: string, percent: number, date = today()): Promise<void> {
    const updated = readerProgress(this.readings(itemId), percent, date, nowIso());
    if (updated) await this.put('readings', [updated]);
  }

  async saveReading(reading: Reading): Promise<void> {
    await this.put('readings', [reading]);
  }

  async deleteReading(reading: Reading): Promise<void> {
    await this.remove('readings', [reading]);
  }

  // ---- editions ---------------------------------------------------------

  editionsOf(item: Item): Item[] {
    return item.workKey ? this.items.filter((i) => i.workKey === item.workKey && i.id !== item.id) : [];
  }

  /** Marks two items as editions of the same work (merging existing groups). */
  async linkEditions(a: Item, b: Item): Promise<void> {
    const key = a.workKey ?? b.workKey ?? newId();
    const old = new Set([a.workKey, b.workKey].filter((k): k is string => !!k && k !== key));
    const changed = this.items.filter((i) => i.id === a.id || i.id === b.id || (i.workKey && old.has(i.workKey)));
    await this.put('items', changed.filter((i) => i.workKey !== key).map((i) => ({ ...i, workKey: key })));
  }

  async unlinkEdition(item: Item): Promise<void> {
    const others = this.editionsOf(item);
    // Not an edition of anything any more: not "Read in another edition" either.
    const changed = [{ ...item, workKey: undefined, otherEdition: undefined }];
    // A group of one is no group.
    if (others.length === 1) changed.push({ ...others[0], workKey: undefined, otherEdition: undefined });
    await this.put('items', changed);
  }

  // ---- pseudonyms: one person writing under several names ------------------

  author(id: string): Author | undefined {
    const a = this.data.authors.find((x) => x.id === id);
    return a && !a.deleted ? a : undefined;
  }

  /** The other names the same person writes under. */
  pseudonymsOf(author: Author): Author[] {
    return pseudonymsOf(this.data.authors, this.author(author.id) ?? author);
  }

  /** Marks two authors as names of the same person; each one's page then lists the other. */
  async linkPseudonyms(a: Author, b: Author): Promise<void> {
    await this.put('authors', linkedPseudonyms(this.data.authors, this.author(a.id) ?? a, this.author(b.id) ?? b));
  }

  async unlinkPseudonym(author: Author): Promise<void> {
    await this.put('authors', unlinkedPseudonym(this.data.authors, this.author(author.id) ?? author));
  }

  // ---- schedule -------------------------------------------------------------

  async saveSession(session: ReadingSession): Promise<void> {
    await this.put('schedule', [session]);
  }

  async deleteSession(session: ReadingSession): Promise<void> {
    await this.remove('schedule', [session]);
  }

  // ---- vocabulary ---------------------------------------------------------

  wordsFor(itemId: string): VocabWord[] {
    return this.vocabulary.filter((w) => w.itemId === itemId);
  }

  async saveWord(word: VocabWord): Promise<void> {
    await this.put('vocabulary', [word]);
  }

  async deleteWord(word: VocabWord): Promise<void> {
    await this.remove('vocabulary', [word]);
  }

  // ---- characters -------------------------------------------------------------

  character(id: string): Character | undefined {
    return this.characters.find((c) => c.id === id);
  }

  async createCharacter(name: string, altNames: string[] = []): Promise<Character> {
    const now = nowIso();
    const c: Character = { id: newId(), createdAt: now, updatedAt: now, name: name.trim(), altNames };
    await this.put('characters', [c]);
    return c;
  }

  async saveCharacter(c: Character): Promise<void> {
    await this.put('characters', [c]);
  }

  /** Deletes a character page: books stop listing it; fic tags stay (they're the fic's own). */
  async deleteCharacter(c: Character): Promise<void> {
    const changed = this.items
      .filter((i) => i.characterIds?.includes(c.id))
      .map((i) => ({ ...i, characterIds: i.characterIds!.filter((x) => x !== c.id) }));
    if (changed.length) await this.put('items', changed);
    // Other characters' connections to this one go too, and timelines' events let them go.
    const linked = withoutLinksTo(this.characters, c.id);
    if (linked.length) await this.put('characters', linked);
    const timelines = timelinesWithout(this.timelines, { characterId: c.id });
    if (timelines.length) await this.put('timelines', timelines);
    await this.remove('characters', [c]);
    for (const img of c.images ?? []) await discardCover(img.url);
  }

  // ---- places -----------------------------------------------------------------

  place(id: string): Place | undefined {
    return this.places.find((p) => p.id === id);
  }

  async createPlace(name: string, fields: Partial<Omit<Place, 'id' | 'name'>> = {}): Promise<Place> {
    const now = nowIso();
    const p: Place = { altNames: [], ...fields, id: newId(), createdAt: now, updatedAt: now, name: name.trim() };
    await this.put('places', [p]);
    return p;
  }

  async savePlace(p: Place): Promise<void> {
    await this.put('places', [p]);
  }

  /** Deletes a place: places in it move up into its own place; characters and books let it go. */
  async deletePlace(p: Place): Promise<void> {
    const changed = withoutPlace(p, { places: this.places, characters: this.characters, items: this.items });
    if (changed.places.length) await this.put('places', changed.places);
    if (changed.characters.length) await this.put('characters', changed.characters);
    if (changed.items.length) await this.put('items', changed.items);
    const timelines = timelinesWithout(this.timelines, { placeId: p.id });
    if (timelines.length) await this.put('timelines', timelines);
    await this.remove('places', [p]);
    for (const img of p.images ?? []) await discardCover(img.url);
  }

  // ---- handwriting on PDF pages --------------------------------------------------

  inkFor(fileId: string): Map<number, InkPage> {
    return this.inkByFile.get(fileId) ?? new Map();
  }

  /** Saves a page's handwriting; a page with none left is removed (and syncs as removed). */
  async saveInk(page: InkPage): Promise<void> {
    if (page.strokes.length) await this.put('ink', [page]);
    else await this.removeInk([page]);
  }

  /** Removes pages' handwriting; what's kept to sync the removal leaves the strokes out. */
  async removeInk(pages: InkPage[]): Promise<void> {
    if (pages.length) await this.remove('ink', pages.map((p) => ({ ...p, strokes: [] })));
  }

  // ---- timelines --------------------------------------------------------------

  timeline(id: string): Timeline | undefined {
    return this.timelines.find((t) => t.id === id);
  }

  async createTimeline(name: string, fields: Partial<Omit<Timeline, 'id' | 'name'>> = {}): Promise<Timeline> {
    const now = nowIso();
    const t: Timeline = { events: [], ...fields, id: newId(), createdAt: now, updatedAt: now, name: name.trim() };
    await this.put('timelines', [t]);
    return t;
  }

  async saveTimeline(t: Timeline): Promise<void> {
    await this.put('timelines', [t]);
  }

  async deleteTimeline(t: Timeline): Promise<void> {
    await this.remove('timelines', [t]);
  }

  // ---- reading time ---------------------------------------------------------

  timeFor(itemId: string): ReadingTime[] {
    return this.readingTime.filter((t) => t.itemId === itemId);
  }

  async saveTime(t: ReadingTime): Promise<void> {
    await this.put('readingTime', [t]);
  }

  async deleteTime(t: ReadingTime): Promise<void> {
    await this.remove('readingTime', [t]);
  }

  // ---- quotes -------------------------------------------------------------

  quotesFor(itemId: string): Quote[] {
    return this.quotes.filter((q) => q.itemId === itemId);
  }

  async saveQuote(quote: Quote): Promise<void> {
    await this.put('quotes', [quote]);
  }

  async deleteQuote(quote: Quote): Promise<void> {
    await this.remove('quotes', [quote]);
  }

  // ---- lists ------------------------------------------------------------

  list(id: string): ReadingList | undefined {
    return this.lists.find((l) => l.id === id);
  }

  listsContaining(itemId: string): ReadingList[] {
    return this.lists.filter((l) => l.entries.some((e) => e.itemId === itemId));
  }

  async createList(name: string, description?: string): Promise<ReadingList> {
    const now = nowIso();
    const list: ReadingList = { id: newId(), createdAt: now, updatedAt: now, name: name.trim(), description, entries: [] };
    await this.put('lists', [list]);
    return list;
  }

  async saveList(list: ReadingList): Promise<void> {
    await this.put('lists', [list]);
  }

  async addToList(list: ReadingList, itemId: string): Promise<void> {
    if (list.entries.some((e) => e.itemId === itemId)) return;
    await this.put('lists', [{ ...list, entries: [...list.entries, { itemId }] }]);
  }

  async removeFromList(list: ReadingList, itemId: string): Promise<void> {
    await this.put('lists', [{ ...list, entries: list.entries.filter((e) => e.itemId !== itemId) }]);
  }

  // ---- goals --------------------------------------------------------------

  goal(year: number): Goal | undefined {
    return this.data.goals.find((g) => g.year === year && !g.deleted);
  }

  async saveGoal(year: number, patch: Partial<Pick<Goal, 'books' | 'manga' | 'fics'>>): Promise<void> {
    const now = nowIso();
    const current = this.goal(year) ?? { id: `goal-${year}`, createdAt: now, updatedAt: now, year };
    await this.put('goals', [{ ...current, ...patch }]);
  }

  async saveSettings(patch: Partial<Settings>): Promise<void> {
    const current = this.data.settings.find((s) => s.id === 'settings' && !s.deleted) ?? defaultSettings(nowIso());
    await this.put('settings', [{ ...current, ...patch, id: 'settings' }]);
  }
}

export const library = new Library();
