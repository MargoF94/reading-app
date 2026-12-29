// Data model. Everything here is stored in IndexedDB and synced to
// library.json in the private data repo, so changes must stay backwards
// compatible (add optional fields, never rename).

/** Every synced record. `deleted` records are tombstones kept so deletions sync. */
export interface BaseRecord {
  id: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp, used to merge devices (newest wins)
  deleted?: boolean;
}

export type ItemType = 'book' | 'manga' | 'fic';

/** Books and manga: published volumes, with their publishing details in `book`. */
export const isBookLike = (type: ItemType): boolean => type !== 'fic';

/** How a book or manga volume is published. (Manga was a format before it was a type of its own.) */
export type BookFormat = 'hardcover' | 'paperback' | 'ebook' | 'audiobook' | 'other';

/**
 * Shown status. Derived from read-throughs, never stored. 'other-edition' is a linked edition
 * marked "Read in another edition" (item.otherEdition) that has no read-throughs of its own.
 */
export type Status = 'want-to-read' | 'currently-reading' | 'on-hold' | 'read' | 'dnf' | 'other-edition';

export type Currency = 'JPY' | 'USD';

export type PurchaseSource = 'bought' | 'free' | 'library' | 'gift' | 'subscription';

/** Exchange rates on a given day, as units of each currency per 1 USD. */
export interface FxSnapshot {
  date: string; // YYYY-MM-DD the rates are for
  perUsd: Partial<Record<Currency, number>>;
  manual?: boolean; // typed in by hand rather than looked up
}

export interface Purchase {
  id: string;
  date?: string; // YYYY-MM-DD
  price?: number;
  currency: Currency;
  store?: string;
  source: PurchaseSource;
  note?: string;
  fx?: FxSnapshot;
}

export type Ao3Rating = 'general' | 'teen' | 'mature' | 'explicit' | 'not-rated';

/** Where a fic is posted. */
export type FicSite = 'ao3' | 'wattpad';

export interface FicDetails {
  url?: string;
  site: FicSite;
  workId?: string;
  rating?: Ao3Rating;
  warnings: string[];
  categories: string[];
  fandoms: string[];
  relationships: string[];
  characters: string[];
  additionalTags: string[];
  publishedDate?: string;
  updatedDate?: string;
  completedDate?: string;
  complete: boolean;
  chaptersAvailable?: number;
  chaptersTotal?: number; // undefined = "?"
  kudos?: number;
  hits?: number;
  bookmarks?: number;
  comments?: number;
  statsDate?: string; // when the snapshot above was taken
}

/** A book's or manga volume's publishing details. */
export interface BookDetails {
  isbn13?: string;
  isbn10?: string;
  publisherId?: string;
  publicationDate?: string; // YYYY, YYYY-MM or YYYY-MM-DD
  originalPublicationYear?: number;
  format?: BookFormat;
  pageCount?: number;
  durationMinutes?: number; // audiobooks
  narrator?: string;
  goodreadsUrl?: string;
  /** When missing details were last fetched from the book's Goodreads page (YYYY-MM-DD). */
  goodreadsCheckedAt?: string;
  purchases: Purchase[];
}

/** A song the reader associates with a book or fic (a soundtrack, a vibe). */
export interface Song {
  id: string;
  title: string;
  artist?: string;
  url?: string; // http(s) link to listen
  artwork?: string; // album art from Apple Music
  note?: string;
}

/** A file (e.g. an EPUB) kept in the private data repo under files/. */
export interface StoredFile {
  id: string;
  name: string; // original file name, shown and used when downloading
  path: string; // path in the data repo
  size: number; // bytes
  type?: string; // MIME type
  addedAt: string; // ISO timestamp
  /** Where reading stopped in the in-app reader (EPUBs). Synced, so another device continues there. */
  position?: ReaderPosition;
  bookmarks?: ReaderBookmark[];
  /** The item's cover (its coverUrl) that the app put into this EPUB. */
  cover?: string;
  /** When this version of the file went to the Kindle (or was marked as on it). */
  kindleAt?: string;
  /** Marked as on the Kindle by hand (sent some other way). */
  kindleByHand?: boolean;
  /** When an older version of the file went to the Kindle (this one hasn't). */
  kindleOlder?: string;
  /** A send on its way: the GitHub run sending it, so any device can find out how it ended. */
  kindleSend?: { run: number; path: string };
}

export interface ReaderBookmark {
  id: string;
  cfi: string; // start of the bookmarked page
  fraction: number;
  chapter?: string;
  excerpt?: string; // the page's first words
  at: string;
}

export interface ItemImage {
  id: string;
  url: string; // "repo:images/…" (uploaded, in the data repo) or an https link
  caption?: string;
  addedAt: string;
  /** How it fills an icon as the main picture (unset: centred, just filling it). See lib/iconFrame.ts. */
  icon?: IconFrame;
}

/**
 * A picture's framing in a square icon: the point of it at the icon's centre (0–1 across and
 * down the picture), how far it's zoomed (1: its shorter side just fills the icon), and its
 * width ÷ height.
 */
export interface IconFrame {
  x: number;
  y: number;
  zoom: number;
  ratio: number;
}

/** An item's place in a series. */
export interface SeriesEntry {
  id: string; // a Series record
  number?: string; // as seriesNumber: "2", "1.5", "3-4"
}

export interface ReaderPosition {
  cfi: string; // EPUB CFI of the place on the page
  fraction: number; // 0–1 through the book
  at: string; // ISO timestamp of the last page turn
}

export interface Item extends BaseRecord {
  type: ItemType;
  title: string;
  originalTitle?: string;
  titleReading?: string; // furigana / romanisation
  authorIds: string[];
  language?: string; // ISO 639-1 code
  originalLanguage?: string;
  genreIds: string[];
  tagIds: string[];
  /** The main series: shown on covers and used for sorting. */
  seriesId?: string;
  seriesNumber?: string; // string to allow "1.5", "3-4"
  /** Other series the item is also in, each with its number there (see lib/series.ts). */
  moreSeries?: SeriesEntry[];
  description?: string;
  coverUrl?: string;
  /** The cover (a picture uploaded or made here) also goes into the item's EPUBs, including ones added later. */
  epubCover?: boolean;
  rating?: number; // 0.5 .. 5 in 0.5 steps
  review?: string; // Markdown
  reviewSpoiler?: boolean;
  wordCount?: number;
  wordCountEstimated?: boolean;
  notes?: string;
  songs?: Song[];
  /** Pictures kept with the book, e.g. character references. */
  images?: ItemImage[];
  /** Characters added by hand (books; fics use their AO3 character tags). */
  characterIds?: string[];
  /** Places it's set in or that it mentions (Place ids). */
  placeIds?: string[];
  files?: StoredFile[];
  /** Shared by editions of the same work (e.g. a Japanese original and its translation). */
  workKey?: string;
  /** When it was pinned to the top of Home (unset: not pinned). Finishing it unpins it. */
  pinnedAt?: string;
  /** Marked "Read in another edition" (an edition linked by workKey): off Want to Read. */
  otherEdition?: boolean;
  book?: BookDetails;
  fic?: FicDetails;
}

export type ProgressUnit = 'pages' | 'percent' | 'chapters' | 'minutes';

export interface ProgressEntry {
  id: string;
  date: string; // YYYY-MM-DD
  value: number;
  unit: ProgressUnit;
  note?: string;
}

export type ReadingOutcome = 'reading' | 'on-hold' | 'finished' | 'dnf';

/** One read-through of an item. Re-reads are additional records. */
export interface Reading extends BaseRecord {
  itemId: string;
  startDate?: string; // YYYY-MM-DD
  finishDate?: string; // YYYY-MM-DD, also the DNF date
  outcome: ReadingOutcome;
  unit: ProgressUnit; // default unit for the next progress update
  log: ProgressEntry[];
  format?: BookFormat;
}

/** Simple named reference data: publishers, genres, tags, fandom-agnostic. */
export interface NamedRecord extends BaseRecord {
  name: string;
}

/** A character in books (and fics, where AO3 character tags match by name). */
export interface Character extends NamedRecord {
  altNames: string[]; // other names, e.g. in another script; fic tags match these too
  note?: string;
  images?: ItemImage[];
  mainImageId?: string; // the picture used as the avatar (default: the first)
  /** How this character is related to others. Each is kept on one of the two and shown on both pages. */
  connections?: CharacterLink[];
  /** Places in their life: where they live, were born, studied… */
  places?: PlaceLink[];
}

/** A place in the books: a country, kingdom, city, castle, school… See lib/places.ts. */
export interface Place extends NamedRecord {
  altNames: string[]; // other names, e.g. in another language
  kind?: string; // "kingdom", "castle"… in your own words
  partOf?: string; // the place it's in (a Place id)
  note?: string;
  images?: ItemImage[]; // maps, pictures
  mainImageId?: string;
}

/** A timeline: events in the order they happen, for a series or books (or on its own). See lib/timelines.ts. */
export interface Timeline extends NamedRecord {
  description?: string;
  /** Shown with these series and books, and in the reader for them. */
  seriesIds?: string[];
  itemIds?: string[];
  events: TimelineEvent[];
}

/** Something that happens: when, who, where, and where in a book it's told. */
export interface TimelineEvent {
  id: string;
  title: string;
  /** When, in the story's own terms: "Year 298", "16 years before the story". */
  when?: string;
  note?: string;
  characterIds?: string[];
  placeIds?: string[];
  /** The book it's in and where ("Chapter 3"); added in the reader, the place in the EPUB too. */
  itemId?: string;
  where?: string;
  fileId?: string;
  cfi?: string;
  /** Its place in the timeline: events are shown in this order. */
  order: number;
}

/** A character's tie to a place: "lives in Dragon's Keep", "was born at the Red Keep 16 years ago". */
export interface PlaceLink {
  id: string;
  to: string; // the place
  how: string; // the words between them: "lives in", "studied at"…
  when?: string; // "16 years ago", "as a child"
  howLong?: string; // "2 years"
  note?: string;
}

/** What another character is to this one. 'other' uses the connection's own words. */
export type LinkKind =
  | 'sibling'
  | 'parent'
  | 'child'
  | 'relative'
  | 'partner'
  | 'spouse'
  | 'ex'
  | 'friend'
  | 'rival'
  | 'enemy'
  | 'mentor'
  | 'student'
  | 'colleague'
  | 'other';

/** A connection to another character: "Matthew is Rose's sibling" (kept on Rose). See lib/connections.ts. */
export interface CharacterLink {
  id: string; // this connection
  to: string; // the other character
  kind: LinkKind; // what they are to this character
  label?: string; // kind 'other': what they are to this character, e.g. "bodyguard"
  back?: string; // kind 'other': what this character is to them, when it's different, e.g. "charge"
  note?: string;
}

export interface Author extends NamedRecord {
  altNames: string[]; // names in other scripts
  /** Shared by the names one person writes under (pseudonyms); see lib/authors.ts. */
  personKey?: string;
}

export interface Series extends NamedRecord {
  totalCount?: number;
  notes?: string; // Markdown, like a book's notes
  /** Pictures kept with the whole series: maps, family trees, character references… */
  images?: ItemImage[];
  mainImageId?: string; // the picture used as its icon (default: the first)
}

export interface ListEntry {
  itemId: string;
  note?: string;
}

export interface ReadingList extends NamedRecord {
  description?: string;
  entries: ListEntry[];
}

export interface Goal extends BaseRecord {
  year: number;
  books?: number;
  manga?: number;
  fics?: number;
}

/** One meaning of a word, from a dictionary or written by the reader. */
export interface WordSense {
  pos?: string; // part of speech, e.g. "noun"
  text: string;
  example?: string;
}

export interface WordPronunciation {
  ipa?: string; // e.g. "/həˈləʊ/"
  audio?: string; // https link to a recording
  accent?: string; // e.g. "US", "UK"
}

/** Where a word is in its reviews: it comes back after longer and longer gaps while you remember it. */
export interface WordReview {
  due: string; // YYYY-MM-DD it's shown again
  interval: number; // days until then
  ease: number; // how fast the gaps grow (2.5 to begin with)
  reps: number; // times remembered in a row
  lapses: number; // times forgotten after it had been remembered
  last: string; // YYYY-MM-DD of the last review
}

/** A word the reader learned from a book or fic. */
export interface VocabWord extends BaseRecord {
  itemId: string;
  word: string;
  language?: string; // ISO 639-1 code
  senses: WordSense[];
  manual?: boolean; // meaning written by the reader rather than taken from a dictionary
  source?: string; // dictionary the meaning came from
  sourceUrl?: string;
  pronunciations?: WordPronunciation[];
  note?: string; // e.g. the sentence it appeared in
  /** Word review (flashcards); unset until it's first reviewed. */
  review?: WordReview;
}

/** A passage saved from a book or fic. */
/** Highlight colours for quotes (lib/reader.ts HIGHLIGHTS). */
export type HighlightColor = 'yellow' | 'orange' | 'pink' | 'purple' | 'blue';

export interface Quote extends BaseRecord {
  itemId: string;
  text: string;
  location?: string; // where it is: "p. 42", "ch. 3", "loc. 1234"
  note?: string; // the reader's own thoughts on it
  /** Saved from the in-app reader: the EPUB or PDF and the place in it, to open the book there again. */
  fileId?: string;
  cfi?: string;
  /** Highlighted in this colour (in the reader, and beside it in lists); none: light grey in the reader. */
  color?: HighlightColor;
}

export type TimeSource = 'reader' | 'timer' | 'manual';

/** Time spent reading a book or fic: a reader session, a timer, or added by hand. */
export interface ReadingTime extends BaseRecord {
  itemId: string;
  date: string; // YYYY-MM-DD (local) the session started
  start?: string; // ISO timestamp
  seconds: number;
  source: TimeSource;
  /** Reader sessions: where in the book it started and ended (0–1), for reading speed. */
  from?: number;
  to?: number;
}

export type Repeat = 'daily' | 'weekdays' | 'weekly';

/** Planned reading time for a book or fic. Dates and times are local ("floating"). */
export interface ReadingSession extends BaseRecord {
  itemId: string;
  date: string; // YYYY-MM-DD (first date when repeating)
  start: string; // HH:MM
  minutes: number;
  remind?: number; // minutes before the start; undefined = no reminder
  repeat?: Repeat;
  skipped?: string[]; // dates removed from a repeating session
  note?: string;
}

export type Theme = 'system' | 'light' | 'dark';

/**
 * How the app looks: its own classic look, or one of the Arcadia looks (Rose Mist, Feathered Dusk,
 * Veridian & Gold); see lib/skin.svelte.ts. 'taskhub' was the first Arcadia look and now shows as Rose Mist.
 */
export type Skin = 'classic' | 'mist' | 'dusk' | 'garden' | 'taskhub';

/** A column of the board (lib/board.ts). */
export type BoardColumnId = 'want' | 'scheduled' | 'reading' | 'read';

export interface Settings extends BaseRecord {
  id: 'settings';
  theme: Theme;
  displayCurrency: Currency;
  /** Estimated words per printed page, by language code. */
  wordsPerPage: Record<string, number>;
  /** Japanese characters counted as one word. */
  jaCharsPerWord: number;
  audiobookWordsPerHour: number;
  mangaCountsWords: boolean;
  /** Length of the "average book" fics are compared with (pages). */
  bookEquivalentPages?: number;
  /** Apple Music storefront for song links, e.g. "us", "jp" (default: the device's region). */
  musicStore?: string;
  /** Minutes a day to aim for (unset or 0 = no goal). */
  dailyGoalMinutes?: number;
  /** Optional Google Books API key; unauthenticated requests share a small quota. */
  googleBooksKey?: string;
  /** Sending files to a Kindle by email (set up in Settings). */
  kindle?: KindleSettings;
  /** Book pages take on their cover's colour (unset: yes); see lib/coverColour.ts. */
  coverTint?: boolean;
  /** Home's sections in order, some maybe hidden (unset: the default); see lib/home.ts. */
  homeSections?: { id: string; hidden?: boolean }[];
  /** A picture behind the app's pages (unset: none); see lib/background.ts. */
  background?: AppBackground;
  /** How the app looks (unset: classic). */
  skin?: Skin;
  /** The board's columns you've hidden (unset: none). */
  board?: { hidden?: BoardColumnId[] };
}

/** A picture behind the app's pages, and how it's shown. */
export interface AppBackground {
  /** The picture, kept with the library like cover photos ("repo:images/…"). */
  image: string;
  /** Behind everything (cards stay solid), or glass cards it shows through. */
  style: 'behind' | 'glass';
  /** How muted it is: how much of the page's own colour lies over it. */
  level: 'faint' | 'soft' | 'medium' | 'strong';
  /** The part of it an upright screen (a phone) shows. */
  focus: 'left' | 'center' | 'right';
}

export interface KindleSettings {
  /** The Kindle's own email address (…@kindle.com). */
  to: string;
  /** The email account files are sent from; it must be on the Kindle's approved list. */
  from: string;
  /** That account's outgoing mail server, "host:port". */
  server: string;
  /** Version of the sending workflow put in the data repo. */
  workflow: number;
}

/**
 * Handwriting on one page of a PDF (lib/ink.ts): its strokes, in page-relative coordinates, so
 * they sit in the same place at any size. One record per page you've written on.
 */
export interface InkPage extends BaseRecord {
  itemId: string;
  fileId: string;
  /** The page, counted from 1. */
  page: number;
  strokes: InkStroke[];
}

export interface InkStroke {
  /** A pen, or a marker (highlighter, drawn see-through). */
  tool: 'pen' | 'marker';
  color: string; // #rrggbb
  /** Width, as a fraction of the page's width. */
  size: number;
  /** The points, packed (lib/ink.ts): across and down the page (0–1) and pen pressure. */
  points: string;
  /** Drawn with a pen that reports pressure (else pressure is simulated from speed). */
  pressure?: boolean;
}

/** Collections synced as arrays in library.json. */
export interface Collections {
  items: Item[];
  readings: Reading[];
  authors: Author[];
  publishers: NamedRecord[];
  series: Series[];
  genres: NamedRecord[];
  tags: NamedRecord[];
  lists: ReadingList[];
  goals: Goal[];
  settings: Settings[];
  vocabulary: VocabWord[];
  schedule: ReadingSession[];
  quotes: Quote[];
  readingTime: ReadingTime[];
  characters: Character[];
  places: Place[];
  timelines: Timeline[];
  ink: InkPage[];
}

export type CollectionName = keyof Collections;

export const COLLECTION_NAMES: CollectionName[] = [
  'items',
  'readings',
  'authors',
  'publishers',
  'series',
  'genres',
  'tags',
  'lists',
  'goals',
  'settings',
  'vocabulary',
  'schedule',
  'quotes',
  'readingTime',
  'characters',
  'places',
  'timelines',
  'ink',
];

/** Shape of library.json. */
export interface LibraryFile extends Collections {
  app: 'reading-app';
  /** 2 added `vocabulary`, 3 `schedule`, 4 `quotes`, 5 `readingTime`, 6 `characters`, 7 the `manga` type, 8 `places`, 9 `timelines`, 10 `ink`; older app versions refuse newer files instead of dropping data. */
  schema: 10;
  savedAt: string;
}
