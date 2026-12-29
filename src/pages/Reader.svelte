<script lang="ts">
  import { flushSync, onMount, untrack } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import ReaderContents from '../components/reader/ReaderContents.svelte';
  import ReaderDetails from '../components/reader/ReaderDetails.svelte';
  import ReaderSettings from '../components/reader/ReaderSettings.svelte';
  import ReaderSheet from '../components/reader/ReaderSheet.svelte';
  import ReaderTimeline from '../components/reader/ReaderTimeline.svelte';
  import QuoteForm from '../components/quotes/QuoteForm.svelte';
  import WordEntry from '../components/vocab/WordEntry.svelte';
  import WordForm from '../components/vocab/WordForm.svelte';
  import { getMeta, setMeta } from '../lib/db';
  import { deviceFiles } from '../lib/deviceFiles.svelte';
  import { formatBytes } from '../lib/itemFiles';
  import {
    chapterTarget,
    cleanPrefs,
    DEFAULT_PREFS,
    keepQuickPrefs,
    quickPrefs,
    entryPlace,
    FOOTER_ORDER,
    HIGHLIGHTS,
    loggedPlace,
    percentOf,
    quoteLocation,
    selectedWord,
    THEME_COLORS,
    type FromFrame,
    type InkPageStrokes,
    type InkTool,
    type LoggedPlace,
    type ReaderPrefs,
    type SearchHit,
    type TocEntry,
    type ToFrame,
    WIDE_MIN_WIDTH,
  } from '../lib/reader';
  import { activeReading, latestEntry } from '../lib/reading';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { quoteText } from '../lib/quotes';
  import { INK_COLOR_NAMES, inkId, inkKey, MARKER_COLORS, MARKER_SIZE, PEN_COLORS, PEN_SIZES, withStrokes } from '../lib/ink';
  import { isPdf } from '../lib/pdf';
  import type { HighlightColor, InkStroke, Quote, ReaderBookmark, VocabWord } from '../lib/types';
  import { debounce, newId, nowIso, today } from '../lib/util';
  import { formatDuration, timeLeft } from '../lib/readingTime';
  import type { ReadingTime } from '../lib/types';

  // Full-screen reader for EPUBs and PDFs. The book itself is shown by reader-frame.html
  // (locked down so scripts inside books can't run), or a PDF by pdf-frame.html; this page
  // holds the controls, saves where you are and turns page turns into reading progress.
  let { itemId, fileId }: { itemId: string; fileId: string } = $props();

  const PREFS_KEY = 'readerPrefs';
  const FRAME_URL = new URL('reader-frame.html', document.baseURI).href;
  const PDF_FRAME_URL = new URL('pdf-frame.html', document.baseURI).href;

  const item = $derived(library.item(itemId));
  const stored = $derived(item?.files?.find((f) => f.id === fileId));
  // A PDF: its pages as they are (no text settings), page numbers, and writing on the pages.
  const pdf = $derived(!!stored && isPdf(stored));

  let frame: HTMLIFrameElement | undefined = $state();
  let phase = $state<'loading' | 'downloading' | 'opening' | 'reading' | 'error'>('loading');
  let error = $state('');
  // Your settings: from the quick copy at once, then from the saved ones. Until either is
  // known, the reader leaves the page and the top of the screen their own colours, rather
  // than painting them the stand-in white theme first (an iPhone can keep that colour).
  const quick = quickPrefs();
  let prefs = $state<ReaderPrefs>(quick ?? { ...DEFAULT_PREFS });
  let prefsKnown = $state(!!quick);
  let controls = $state(false);
  let contentsTab = $state<'chapters' | 'quotes' | 'search'>('chapters');

  // Wide screens: the book's two columns, or one phone-width column with the book's details beside it.
  let winWidth = $state(window.innerWidth);
  const wideLayout = $derived(winWidth >= WIDE_MIN_WIDTH && prefs.wide !== 'columns' ? prefs.wide : null);
  let sheet = $state<null | 'settings' | 'contents' | 'quote' | 'word' | 'edit-quote' | 'edit-word' | 'timeline'>(null);
  // Text selected in the book, to save as a quote or look up as a word.
  let selection = $state<{ text: string; cfi?: string; sentence?: string; location?: string } | null>(null);
  const word = $derived(selection ? selectedWord(selection.text) : undefined);
  // What the open quote or word sheet was started with (the selection may change meanwhile).
  let picked = $state<{ text: string; cfi?: string; sentence?: string; word?: string; location: string } | null>(null);

  function pick(kind: 'quote' | 'word') {
    if (!selection) return;
    picked = { ...selection, word, location: selection.location ?? quoteLocation(loc.chapter, loc.fraction) };
    sheet = kind;
  }
  let loc = $state<{
    fraction: number;
    chapter?: string;
    chapterHref?: string;
    page?: number;
    pages?: number;
    pageCfi?: string;
    excerpt?: string;
    bookmark?: string;
    location?: { current: number; total: number };
  }>({ fraction: 0 });
  let lastCfi = '';
  let toc = $state.raw<TocEntry[]>([]);
  let bookLang = $state('');
  let rtl = $state(false);
  let dragging = $state<number | null>(null); // slider value while it's being dragged
  let hits = $state.raw<SearchHit[]>([]);
  let searching = $state(false);
  let searched = $state('');

  let frameReady = false;
  let file: File | null = null;
  let sent = false;
  let pending: { cfi: string; fraction: number; end: boolean } | null = null;

  const colors = $derived(THEME_COLORS[prefs.theme]);
  // On the last page it's 100%, as on a Kindle, even when that page starts a little before.
  let atEnd = $state(false);
  const percent = $derived(dragging === null && atEnd ? 100 : percentOf(dragging ?? loc.fraction));
  const chapterIndex = $derived(toc.findIndex((t) => t.href === loc.chapterHref));

  // ---- bookmarks and saved quotes in this book ----

  const bookmarks = $derived(stored?.bookmarks ?? []);
  const bookQuotes = $derived(library.quotesFor(itemId).filter((q) => q.fileId === fileId && q.cfi));
  let shownQuote = $state<Quote | null>(null); // a highlighted quote that was tapped
  let editingQuote = $state<Quote | null>(null);
  // Words saved from this book, highlighted wherever they appear in it.
  const bookWords = $derived(library.wordsFor(itemId));
  let shownWord = $state<VocabWord | null>(null); // a highlighted word that was tapped
  let editingWord = $state<VocabWord | null>(null);

  $effect(() => {
    if (phase !== 'reading') return;
    post({ type: 'bookmarks', cfis: bookmarks.map((b) => b.cfi) });
  });
  $effect(() => {
    if (phase !== 'reading') return;
    post({ type: 'annotations', marks: bookQuotes.map((q) => ({ cfi: q.cfi!, color: q.color })) });
  });
  $effect(() => {
    if (phase !== 'reading') return;
    post({ type: 'words', words: bookWords.map((w) => w.word) });
  });

  async function toggleBookmark() {
    const list = $state.snapshot(bookmarks) as ReaderBookmark[];
    if (loc.bookmark) {
      await library.updateFile(itemId, fileId, { bookmarks: list.filter((b) => b.cfi !== loc.bookmark) });
      toasts.show('Bookmark removed.');
    } else if (loc.pageCfi) {
      const b: ReaderBookmark = {
        id: newId(),
        cfi: loc.pageCfi,
        fraction: loc.fraction,
        chapter: pdf && loc.page ? [loc.chapter, `p. ${loc.page}`].filter(Boolean).join(' · ') : loc.chapter,
        excerpt: loc.excerpt,
        at: nowIso(),
      };
      await library.updateFile(itemId, fileId, { bookmarks: [...list, b].sort((x, y) => x.fraction - y.fraction) });
      toasts.show('Page bookmarked.');
    }
  }

  async function removeBookmark(id: string) {
    const list = $state.snapshot(bookmarks) as ReaderBookmark[];
    await library.updateFile(itemId, fileId, { bookmarks: list.filter((b) => b.id !== id) });
  }

  async function copyQuote(q: Quote) {
    try {
      await navigator.clipboard.writeText(quoteText(q, item ? { title: item.title, by: library.authorNames(item) } : undefined));
      toasts.show('Quote copied.');
    } catch {
      toasts.show('Couldn’t copy.', 'error');
    }
  }

  async function removeQuote(q: Quote) {
    const kept = $state.snapshot(q) as Quote;
    await library.deleteQuote(kept);
    shownQuote = null;
    toasts.show(kept.color ? 'Highlight removed.' : 'Quote removed.', 'info', 6000, {
      label: 'Undo',
      run: () => void library.saveQuote({ ...kept, deleted: undefined }),
    });
  }

  /**
   * Highlights the selected text in a colour: saved as a quote with that colour (selecting a
   * highlight again just changes its colour).
   */
  async function highlight(color: HighlightColor) {
    const sel = selection;
    if (!sel?.cfi || !item) return;
    const same = bookQuotes.find((q) => q.cfi === sel.cfi);
    const now = nowIso();
    const q: Quote = same
      ? { ...($state.snapshot(same) as Quote), color, updatedAt: now }
      : {
          id: newId(),
          createdAt: now,
          updatedAt: now,
          itemId,
          text: sel.text.trim(),
          location: sel.location ?? quoteLocation(loc.chapter, loc.fraction),
          fileId,
          cfi: sel.cfi,
          color,
        };
    clearSelection();
    await library.saveQuote(q);
    toasts.show('Highlighted. It’s in your quotes too.', 'info', 5000, {
      label: 'Add a note',
      run: () => {
        editingQuote = library.quotesFor(itemId).find((x) => x.id === q.id) ?? q;
        sheet = 'edit-quote';
      },
    });
  }

  async function recolour(q: Quote, color: HighlightColor) {
    const next = { ...($state.snapshot(q) as Quote), color };
    shownQuote = next;
    await library.saveQuote(next);
  }

  async function removeWord(w: VocabWord) {
    if (!confirm(`Remove “${w.word}” from Words?`)) return;
    await library.deleteWord(w);
    shownWord = null;
  }

  /** The saved word a highlight is for (as the page found it). */
  const savedWord = (word: string) => {
    const key = word.normalize('NFC').trim().toLocaleLowerCase();
    return bookWords.find((w) => w.word.normalize('NFC').trim().toLocaleLowerCase() === key) ?? null;
  };

  const post = (m: ToFrame) => frame?.contentWindow?.postMessage(m, location.origin);

  function openWhenReady() {
    if (sent || !frameReady || !file) return;
    sent = true;
    phase = 'opening';
    // A link from a saved quote opens the book at the quote; otherwise where reading stopped,
    // or where you've logged progress since (read on paper, a Kindle, AO3…).
    const at = router.route.query.get('at') ?? undefined;
    const old = stored?.position;
    openedAt = old?.at;
    seenEntry = latestKey();
    const logged = at || !item ? undefined : loggedPlace(item, library.readings(itemId), old);
    if (logged) {
      openedAtLogged = logged;
      if (old) jumpBack = { cfi: old.cfi, label: `${percentOf(old.fraction)}%` };
    }
    // Opened at a quote or an event: back to your own place.
    if (at && old) jumpBack = { cfi: old.cfi, label: `${percentOf(old.fraction)}%` };
    const start = logged && { fraction: logged.fraction, chaptersRead: logged.chaptersRead, chapters: logged.chapters };
    if (customFont) post({ type: 'font', file: customFont.blob });
    post({ type: 'open', file, cfi: at ?? (logged ? undefined : old?.cfi), start, prefs: $state.snapshot(prefs) });
  }

  // ---- saving where you are ----

  // Opened at a saved quote or a timeline event: having a look there doesn't move your place
  // or progress. Reading on from there (turning or going to another page) is reading, saved as
  // usual; "Back to …" goes to where you were.
  let visiting = $state(!!router.route.query.get('at'));

  async function save() {
    const p = pending;
    // Not before this device has caught up with your other devices, nor over another
    // device's place while it's offered (see "your place elsewhere").
    if (!p || visiting || !upToDate) return;
    if (closed ? movedOnElsewhere() : elsewhere) return;
    pending = null;
    const at = nowIso();
    savedHere.add(at);
    await library.saveReaderPosition(itemId, fileId, { cfi: p.cfi, fraction: p.fraction, at });
    const pct = p.end ? 100 : percentOf(p.fraction);
    logging = true;
    try {
      await library.logReaderProgress(itemId, pct);
      if (pct === 100) await markFinished();
    } finally {
      seenEntry = latestKey();
      logging = false;
    }
  }

  // Turning to the end of the book finishes it: Currently Reading becomes Read, finished today.
  // Only pages turned to count (not opening the book where it was left), and after Undo it isn't
  // finished again until the book is opened again.
  let finishUndone = false;
  async function markFinished() {
    const it = library.item(itemId);
    const status = library.status(itemId);
    if (!it || finishUndone || (status !== 'currently-reading' && status !== 'on-hold')) return;
    const before = activeReading(library.readings(itemId));
    await library.setStatus(it, 'read', today());
    toasts.show(
      'Marked as Read — finished today.',
      'info',
      8000,
      before && {
        label: 'Undo',
        run: () => {
          finishUndone = true;
          void library.saveReading({ ...before }).then(() => toasts.show('Back to Reading.'));
        },
      },
    );
  }
  const saveSoon = debounce(() => void save(), 2500);

  /** Saves here, then uploads (when uploads are held back while reading on a phone). */
  function uploadNow() {
    void Promise.all([save(), saveTime()]).finally(() => void sync.flush());
  }
  // A minute without turning a page: you may have put this device down to read on another.
  let pauseTimer: ReturnType<typeof setTimeout> | undefined;
  function uploadWhenPaused() {
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(uploadNow, 60_000);
  }

  // ---- your place elsewhere ----
  // Your place on another device, or progress logged by hand there, can arrive by sync after
  // the book opened. As on a Kindle, offer to go there (rather than keep reading here and
  // later overwrite it).
  //
  // The book opens at once where this device last was, while a sync fetches what your other
  // devices saved (again whenever you come back to the app). Pages turned meanwhile are saved
  // only once that's done, and only if no other device moved on: otherwise its place is
  // offered, and nothing is saved over it until you answer (go there, stay here, read on a
  // few pages here, or go somewhere yourself). Without this, a device with older data
  // could put your progress back to where it last was, even to the start of the book.

  /** A sync that takes longer isn't waited for (pages turned are saved as before). */
  const CATCH_UP_MS = 10_000;
  let upToDate = false; // this device has caught up since the book opened or you came back
  let catchUps = 0;
  let closed = false; // the reader has closed; a save still waiting happens afterwards

  function catchUp() {
    upToDate = false;
    const n = ++catchUps;
    const done = () => {
      if (n !== catchUps || upToDate) return;
      upToDate = true;
      flushSync(); // offers for what arrived are made first
      void markStarted();
      void save();
    };
    void sync.latest().then(done);
    setTimeout(done, CATCH_UP_MS);
  }

  let openedAt: string | undefined; // when the place the book opened at was saved
  const savedHere = new Set<string>(); // when places were saved by this reader
  let openedAtLogged: LoggedPlace | undefined; // opened at progress logged by hand
  let elsewhere = $state<{ lead: string; what: string; cfi?: string; place?: LoggedPlace } | null>(null);
  let offered = ''; // what the offer is for: the place's time, or the progress entry
  const answered = new Set<string>(); // offers gone there from, or stayed here after
  let turnsSinceOffer = 0;

  function offer(o: NonNullable<typeof elsewhere>, key: string) {
    if (elsewhere && offered === key) return; // already offered
    elsewhere = o;
    offered = key;
    turnsSinceOffer = 0;
    pending = null; // pages turned here before it arrived aren't saved over it
  }
  function answer() {
    answered.add(offered);
    elsewhere = null;
  }

  /** After the reader closed: whether another device saved a place, or logged progress, since. */
  function movedOnElsewhere(): boolean {
    const p = library.item(itemId)?.files?.find((f) => f.id === fileId)?.position;
    if (p && p.at !== openedAt && !savedHere.has(p.at) && !answered.has(p.at)) return true;
    return latestKey() !== seenEntry;
  }

  $effect(() => {
    const p = stored?.position;
    if (phase !== 'reading' || visiting || !p || p.at === openedAt || savedHere.has(p.at) || answered.has(p.at)) return;
    const here = untrack(() => loc.fraction);
    if (Math.abs(p.fraction - here) >= 0.002) offer({ lead: 'On another device you were at', what: `${percentOf(p.fraction)}%`, cfi: p.cfi }, p.at);
    else {
      // Already there.
      answered.add(p.at);
      elsewhere = null;
    }
  });

  // The latest progress entry as last seen here: when the book opened, or after this reader
  // logged its own. A different one came from elsewhere.
  let seenEntry = '';
  let logging = false;
  const latestKey = () => {
    const e = latestEntry(activeReading(library.readings(itemId)));
    return e ? `${e.id}:${e.unit}:${e.value}` : '';
  };

  $effect(() => {
    const key = latestKey();
    if (phase !== 'reading' || visiting || logging || key === seenEntry || !item) return;
    seenEntry = key;
    const entry = untrack(() => latestEntry(activeReading(library.readings(itemId))));
    const place = entry && entryPlace(item, entry);
    if (!place || Math.abs(place.fraction - untrack(() => loc.fraction)) < 0.01) return;
    // Another device's reader logs as it reads; its place, offered above, says more.
    const theirs = untrack(() => stored?.position);
    if (theirs && theirs.at !== openedAt && !savedHere.has(theirs.at) && Math.abs(theirs.fraction - place.fraction) < 0.01) return;
    offer({ lead: 'You logged', what: place.label, place }, key);
  });

  function goElsewhere() {
    const e = elsewhere;
    if (!e) return;
    answer();
    if (e.cfi) return go(e.cfi);
    if (e.place) goToPlace(e.place);
  }

  /** Goes to progress logged by hand: a fic's next chapter, or as far through the book. */
  function goToPlace(place: LoggedPlace) {
    const chapter = place.chaptersRead !== undefined ? chapterTarget(toc, place.chaptersRead, place.chapters) : undefined;
    if (chapter && chapter !== 'end') return go(chapter);
    rememberJump();
    post({ type: 'fraction', fraction: chapter === 'end' ? 1 : place.fraction });
    sheet = null;
    controls = false;
  }

  // Once the book is open and this device has caught up (another device may have started it already).
  let startChecked = false;
  async function markStarted() {
    if (startChecked || !upToDate || phase !== 'reading') return;
    startChecked = true;
    const it = library.item(itemId);
    // Not started (or only read in another edition): reading this one starts it.
    const status = library.status(itemId);
    if (it && (status === 'want-to-read' || status === 'other-edition')) {
      await library.setStatus(it, 'currently-reading');
      toasts.show('Marked as Reading — started today.');
    }
  }

  // ---- time spent reading ----
  // Counted while the book is on screen and pages keep turning: a few minutes
  // without a page turn, tap or key press (or leaving the app) pauses it.

  const IDLE_MS = 3 * 60_000;
  const TICK_MS = 5000;
  let activeUntil = 0;
  let lastTick = Date.now();
  let session: ReadingTime | null = null;
  let savedSeconds = 0;

  let sinceActivity = 0; // seconds counted since the last page turn or tap
  const GRACE_S = 60; // after that, time only counts if reading carries on

  const activity = () => {
    activeUntil = Date.now() + IDLE_MS;
    sinceActivity = 0;
  };

  function tick() {
    const now = Date.now();
    const dt = Math.min(now - lastTick, TICK_MS * 2);
    lastTick = now;
    if (phase !== 'reading' || visiting || document.visibilityState !== 'visible') return;
    if (now > activeUntil) {
      // Gone idle: keep a minute for the last page, drop the rest of the wait.
      if (session && sinceActivity > GRACE_S) {
        session.seconds = Math.max(0, session.seconds - (sinceActivity - GRACE_S));
        sinceActivity = GRACE_S;
        void saveTime();
      }
      return;
    }
    const date = today();
    if (session && session.date !== date) endSession();
    session ??= {
      id: newId(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
      itemId,
      date,
      start: nowIso(),
      seconds: 0,
      source: 'reader',
      from: loc.fraction,
      to: loc.fraction,
    };
    session.seconds += dt / 1000;
    sinceActivity += dt / 1000;
    session.to = loc.fraction;
    if (session.seconds - savedSeconds >= 60) void saveTime();
  }

  async function saveTime() {
    const s = session;
    if (!s || (s.seconds < 30 && savedSeconds === 0) || s.seconds === savedSeconds) return;
    savedSeconds = s.seconds;
    await library.saveTime({ ...s, seconds: Math.round(s.seconds) });
  }

  /** Ends the session (a new one starts with the next page). */
  function endSession() {
    void saveTime();
    session = null;
    savedSeconds = 0;
  }

  const timeLogs = $derived(library.timeFor(itemId));
  const leftInBook = $derived(timeLeft(timeLogs, loc.fraction));
  const leftInChapter = $derived(
    chapterIndex >= 0 ? timeLeft(timeLogs, loc.fraction, toc[chapterIndex + 1]?.fraction ?? 1) : undefined,
  );

  // ---- messages from the frame ----

  function onMessage(e: MessageEvent<FromFrame>) {
    if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin) return;
    const m = e.data;
    switch (m.type) {
      case 'ready':
        frameReady = true;
        openWhenReady();
        break;
      case 'opened':
        activity();
        toc = m.toc;
        bookLang = m.language ?? item?.language ?? '';
        rtl = m.rtl;
        phase = 'reading';
        void markStarted();
        if (openedAtLogged) toasts.show(`Opened where you logged your progress (${openedAtLogged.label}).`);
        openedAtLogged = undefined; // the book is opened again when Japanese text changes direction
        break;
      case 'relocate': {
        // A jump (contents, slider, link) ends the session so it doesn't count as reading speed.
        if (session && Math.abs(m.fraction - (session.to ?? m.fraction)) > 0.05) endSession();
        activity();
        const before = loc.pageCfi;
        loc = {
          fraction: m.fraction,
          chapter: m.chapter,
          chapterHref: m.chapterHref,
          page: m.page,
          pages: m.pages,
          pageCfi: m.pageCfi,
          excerpt: m.excerpt,
          bookmark: m.bookmark,
          location: m.location,
        };
        lastCfi = m.cfi;
        atEnd = !!m.end;
        // Only pages you turned to are saved: reopening at an old place mustn't overwrite a
        // newer one from another device.
        if (m.moved) {
          // Opened at a quote or an event, and now on another page: reading, not just a look.
          if (visiting && m.pageCfi !== before) visiting = false;
          pending = { cfi: m.cfi, fraction: m.fraction, end: !!m.end };
          saveSoon();
          uploadWhenPaused();
          if (elsewhere && ++turnsSinceOffer >= 3) answer(); // reading on here
        }
        break;
      }
      case 'annotation':
        shownQuote = bookQuotes.find((q) => q.cfi === m.cfi) ?? null;
        shownWord = null;
        controls = false;
        break;
      case 'word':
        shownWord = savedWord(m.word);
        shownQuote = null;
        controls = false;
        break;
      case 'tap':
        activity();
        if (shownQuote || shownWord) {
          shownQuote = null;
          shownWord = null;
        } else if (sheet) sheet = null;
        else controls = !controls;
        break;
      case 'key':
        if (m.key === 'Escape') escape();
        break;
      case 'search-hits':
        hits = [...hits, ...m.hits];
        break;
      case 'search-done':
        searching = false;
        break;
      case 'selection':
        activity();
        selection = m.text ? { text: m.text, cfi: m.cfi, sentence: m.sentence, location: m.location } : null;
        if (selection) controls = false;
        break;
      case 'error':
        phase = 'error';
        error = `Couldn’t open this file: ${m.message}`;
        break;
      case 'ink-page':
        saveInkPage(m.page, m.strokes);
        break;
      case 'ink-history':
        inkHistory = { undo: m.undo, redo: m.redo };
        break;
      case 'zoom':
        zoom = m.zoom;
        break;
    }
  }

  function escape() {
    if (inking) inking = false;
    else if (shownQuote || shownWord) {
      shownQuote = null;
      shownWord = null;
    } else if (sheet) sheet = null;
    else if (selection) clearSelection();
    else if (controls) controls = false;
    else void close();
  }

  function onKey(e: KeyboardEvent) {
    activity();
    if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
    if (e.key === 'Escape') escape();
    else if (inking && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') post({ type: e.shiftKey ? 'ink-redo' : 'ink-undo' });
    else if (!sheet && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) post({ type: 'turn', dir: e.key === 'ArrowLeft' ? 'left' : 'right' });
    else return;
    e.preventDefault();
  }

  // ---- Kindle-style corners: clock on top, a switchable reading-info line below ----

  let clockText = $state('');
  const tickClock = () =>
    (clockText = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  tickClock();
  $effect(() => {
    const t = setInterval(tickClock, 15_000);
    return () => clearInterval(t);
  });

  const locationText = $derived(
    pdf
      ? loc.pages
        ? `Page ${loc.page} of ${loc.pages}`
        : ''
      : loc.location
        ? `Location ${loc.location.current.toLocaleString('en-US')} of ${loc.location.total.toLocaleString('en-US')}`
        : '',
  );
  const footerText = $derived.by(() => {
    switch (prefs.footer) {
      case 'location':
        return locationText;
      case 'page':
        if (pdf) return locationText;
        return loc.pages ? `Page ${loc.page} of ${loc.pages} in chapter` : '';
      case 'chapter-time':
        return leftInChapter !== undefined ? `${formatDuration(leftInChapter)} left in chapter` : 'Learning reading speed';
      case 'book-time':
        return leftInBook !== undefined ? `${formatDuration(leftInBook)} left in book` : 'Learning reading speed';
      default:
        return '';
    }
  });

  function cycleFooter() {
    const i = FOOTER_ORDER.indexOf(prefs.footer);
    setPrefs({ ...prefs, footer: FOOTER_ORDER[(i + 1) % FOOTER_ORDER.length] });
  }

  // "Back to …" after jumping (contents, slider, search, bookmarks), like a Kindle.
  let jumpBack = $state<{ cfi: string; label: string } | null>(null);
  function rememberJump() {
    // Going somewhere yourself answers an offer to go to another device's place.
    if (elsewhere) answer();
    if (!lastCfi) return;
    jumpBack = {
      cfi: lastCfi,
      label: pdf && loc.page ? `p. ${loc.page}` : loc.location ? loc.location.current.toLocaleString('en-US') : `${percent}%`,
    };
  }
  function goBack() {
    if (!jumpBack) return;
    const back = jumpBack;
    rememberJump();
    post({ type: 'goto', target: back.cfi });
  }

  // A font file loaded on this device, used when the font is "Your font".
  const FONT_KEY = 'readerFont';
  let customFont = $state<{ name: string; blob: Blob } | null>(null);
  async function loadFontFile(file: File) {
    if (file.size > 15 * 1024 * 1024) return toasts.show('That font file is too large.', 'error');
    customFont = { name: file.name, blob: file };
    await setMeta(FONT_KEY, { name: file.name, blob: file });
    post({ type: 'font', file });
    setPrefs({ ...prefs, font: 'custom' });
  }
  async function removeFontFile() {
    customFont = null;
    await setMeta(FONT_KEY, null);
    post({ type: 'font', file: null });
    if (prefs.font === 'custom') setPrefs({ ...prefs, font: 'literata' });
  }

  // ---- controls ----

  const savePrefs = debounce((p: ReaderPrefs) => void setMeta(PREFS_KEY, p), 400);
  function setPrefs(p: ReaderPrefs) {
    prefs = p;
    post({ type: 'prefs', prefs: $state.snapshot(prefs) });
    savePrefs($state.snapshot(prefs));
    keepQuickPrefs($state.snapshot(prefs));
  }

  function go(target: string) {
    rememberJump();
    post({ type: 'goto', target });
    sheet = null;
    controls = false;
  }

  function search(query: string) {
    hits = [];
    searched = query;
    searching = true;
    post({ type: 'search', query });
  }

  function closeSheet() {
    sheet = null;
  }

  // The timeline, with the spot you're reading when it opens (for adding an event there).
  let timelineHere = $state<{ cfi?: string; where?: string }>({});
  function openTimeline() {
    timelineHere = { cfi: loc.pageCfi ?? (lastCfi || undefined), where: quoteLocation(loc.chapter, loc.fraction) };
    sheet = 'timeline';
  }

  // While a menu (or a tapped quote) is open the page is covered, so a tap on it closes
  // the menu and goes back to reading instead of turning the page. On a phone with the
  // keyboard up, the first tap only puts the keyboard away, so nothing typed is lost.
  let typing = false;
  function outsideDown(e: PointerEvent) {
    const el = document.activeElement;
    typing =
      e.pointerType === 'touch' &&
      (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search|url|email|number|tel)$/.test(el.type)));
  }
  function outsideTap() {
    activity();
    if (typing) {
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    shownQuote = null;
    shownWord = null;
    sheet = null;
    controls = false;
  }

  function clearSelection() {
    selection = null;
    post({ type: 'deselect' });
  }

  function saved(what: string) {
    toasts.show(what);
    clearSelection();
  }

  async function close() {
    await save();
    router.back(`/item/${itemId}`);
  }

  /**
   * The colour browsers that tint their own bars (Safari tabs, Android) use around the
   * page: the theme-color tag and the page background follow the reader's theme. The
   * tag is replaced, not edited: some versions only notice new tags.
   */
  function setTopColor(color: string) {
    const old = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = color;
    if (old) old.replaceWith(meta);
    else document.head.append(meta);
    if (color !== themeColorDefault) {
      document.documentElement.style.backgroundColor = color;
      document.body.style.backgroundColor = color;
    }
  }
  const themeColorDefault = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content ?? '';

  // ---- writing on a PDF's pages ----
  // The frame draws and sends each page's handwriting as it changes; it's saved with your
  // library (so it syncs), and handwriting saved on another device is sent to the frame.

  interface InkChoice {
    tool: InkTool['tool'];
    pen: string;
    penSize: keyof typeof PEN_SIZES;
    marker: string;
  }
  const INK_KEY = 'inkTools';
  function loadInk(): InkChoice {
    const d: InkChoice = { tool: 'pen', pen: PEN_COLORS[0], penSize: 'medium', marker: MARKER_COLORS[0] };
    try {
      const v = JSON.parse(localStorage.getItem(INK_KEY) ?? 'null') as Partial<InkChoice> | null;
      return {
        tool: v?.tool === 'marker' || v?.tool === 'eraser' ? v.tool : 'pen',
        pen: PEN_COLORS.includes(v?.pen ?? '') ? v!.pen! : d.pen,
        penSize: v?.penSize && v.penSize in PEN_SIZES ? v.penSize : d.penSize,
        marker: MARKER_COLORS.includes(v?.marker ?? '') ? v!.marker! : d.marker,
      };
    } catch {
      return d;
    }
  }
  let ink = $state<InkChoice>(loadInk());
  let inking = $state(false); // the writing tools are out
  let inkHistory = $state({ undo: false, redo: false });
  let zoom = $state(1);
  const inkTool = $derived<InkTool>(
    ink.tool === 'pen'
      ? { tool: 'pen', color: ink.pen, size: PEN_SIZES[ink.penSize] }
      : ink.tool === 'marker'
        ? { tool: 'marker', color: ink.marker, size: MARKER_SIZE }
        : { tool: 'eraser', color: '', size: 0 },
  );
  function setInk(patch: Partial<InkChoice>) {
    ink = { ...ink, ...patch };
    try {
      localStorage.setItem(INK_KEY, JSON.stringify(ink));
    } catch {
      // Not remembered (private browsing): fine.
    }
  }
  function startInking() {
    inking = true;
    controls = false;
    sheet = null;
  }
  function setZoom(z: number) {
    zoom = z;
    post({ type: 'zoom', zoom: z });
  }

  $effect(() => {
    if (phase !== 'reading' || !pdf) return;
    post({ type: 'ink-mode', tool: inking ? { ...inkTool } : null });
  });

  // While something is open at the bottom (the writing tools, the bar for selected text, a
  // highlight or word that was tapped), messages show at the top of the screen instead of over it.
  const bottomPanel = $derived(phase === 'reading' && !sheet && (inking || !!selection || !!shownQuote || !!shownWord));
  $effect(() => {
    if (!bottomPanel) return;
    const root = document.documentElement;
    root.classList.add('reader-panel');
    return () => root.classList.remove('reader-panel');
  });

  // Each page's handwriting as the frame has it: what changes in the library (from another
  // device) is sent to it; what it sends is saved.
  const frameInk = new Map<number, string>();
  $effect(() => {
    if (phase !== 'reading' || !pdf) return;
    const saved = library.inkFor(fileId);
    const changed: InkPageStrokes[] = [];
    for (const [page, rec] of saved) {
      const key = inkKey(rec.strokes);
      if (frameInk.get(page) === key) continue;
      frameInk.set(page, key);
      changed.push({ page, strokes: $state.snapshot(rec.strokes) as InkStroke[] });
    }
    for (const [page, key] of frameInk) {
      if (saved.has(page) || key === '') continue;
      frameInk.set(page, '');
      changed.push({ page, strokes: [] });
    }
    if (changed.length) post({ type: 'ink', pages: changed });
  });

  function saveInkPage(page: number, strokes: InkStroke[]) {
    frameInk.set(page, inkKey(strokes));
    const existing = library.data.ink.find((p) => p.id === inkId(fileId, page));
    void library.saveInk(withStrokes(existing, { itemId, fileId, page }, strokes, nowIso()));
    activity();
    // On a phone, uploaded when you stop for a minute or close the book (as with page turns).
    uploadWhenPaused();
  }

  // ---- start ----

  onMount(() => {
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = 'hidden';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const themeColor = meta?.content;
    // On a phone or tablet, page turns are saved on the device as you read but uploaded only
    // when you close the book, leave the app or stop for a minute: each upload sends the whole
    // library, which costs battery. Computers upload after each page, as elsewhere in the app.
    const releaseSync = matchMedia('(pointer: coarse)').matches ? sync.hold() : () => {};
    // Fetch the latest from other devices (a newer place is offered once it arrives), and
    // again on coming back to the app.
    catchUp();
    const flush = () => {
      if (document.visibilityState === 'hidden') uploadNow();
      else activity();
    };
    const back = () => {
      if (document.visibilityState === 'visible') catchUp();
    };
    const timer = setInterval(tick, TICK_MS);
    document.addEventListener('visibilitychange', flush);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pagehide', flush);

    void (async () => {
      prefs = cleanPrefs(await getMeta(PREFS_KEY));
      customFont = (await getMeta<{ name: string; blob: Blob } | null>(FONT_KEY)) ?? null;
      if (prefs.font === 'custom' && !customFont) prefs = { ...prefs, font: 'literata' };
      keepQuickPrefs($state.snapshot(prefs));
      prefsKnown = true;
      if (!stored) {
        phase = 'error';
        error = 'This file isn’t in your library any more.';
        return;
      }
      await deviceFiles.load();
      phase = deviceFiles.has(stored) ? 'loading' : 'downloading';
      try {
        file = await deviceFiles.fetch(sync.config, stored);
      } catch (err) {
        phase = 'error';
        error = err instanceof Error ? err.message : String(err);
        return;
      }
      openWhenReady();
    })();

    return () => {
      html.style.overflow = overflow;
      if (themeColor) setTopColor(themeColor);
      html.style.backgroundColor = '';
      document.body.style.backgroundColor = '';
      document.removeEventListener('visibilitychange', flush);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pagehide', flush);
      clearInterval(timer);
      clearTimeout(pauseTimer);
      tick();
      // Pages turned before this device caught up are saved once it has (see catchUp).
      closed = true;
      void Promise.all([saveTime(), save()]).finally(releaseSync);
    };
  });

  // The browser's bars match the page colour (once your theme is known).
  $effect(() => {
    if (prefsKnown) setTopColor(colors.bg);
  });

  // Back in the app (from another app, or the phone waking up): the colour is set again, in
  // case the phone kept an older one meanwhile.
  $effect(() => {
    if (!prefsKnown) return;
    const again = () => {
      if (document.visibilityState === 'visible') setTopColor(colors.bg);
    };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('pageshow', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('pageshow', again);
    };
  });

  // Searches are cleared from the pages when the contents sheet closes.
  $effect(() => {
    if (sheet !== 'contents' && searched) {
      post({ type: 'clear-search' });
      searched = '';
      hits = [];
      searching = false;
    }
  });
</script>

<svelte:window onmessage={onMessage} onkeydown={onKey} bind:innerWidth={winWidth} />

{#snippet details(part: 'all' | 'left' | 'right')}
  {#if item}
    <ReaderDetails
      {item}
      {fileId}
      {part}
      {percent}
      chapter={loc.chapter}
      {leftInChapter}
      {leftInBook}
      {toc}
      current={loc.chapterHref}
      ongo={go}
      onword={(w) => {
        sheet = null;
        shownQuote = null;
        shownWord = w;
      }}
      onallquotes={() => {
        contentsTab = 'quotes';
        sheet = 'contents';
      }}
      ontimeline={openTimeline}
    />
  {/if}
{/snippet}

<div
  class="reader"
  class:dark={colors.dark}
  class:col={!!wideLayout}
  class:details-right={wideLayout === 'details-right'}
  class:details-sides={wideLayout === 'details-sides'}
  class:pdf
  style:--rbg={prefsKnown ? colors.bg : undefined}
  style:--rfg={prefsKnown ? colors.fg : undefined}
  role="application"
  aria-label="Reader: {item?.title ?? 'book'}"
>
  <iframe bind:this={frame} src={pdf ? PDF_FRAME_URL : FRAME_URL} title={item?.title ?? 'Book'} class:hidden={phase !== 'reading'}></iframe>

  {#if wideLayout === 'details-right'}
    <div class="pane pane-all">{@render details('all')}</div>
  {:else if wideLayout === 'details-sides'}
    <div class="pane pane-left">{@render details('left')}</div>
    <div class="pane pane-right">{@render details('right')}</div>
  {/if}

  {#if sheet || shownQuote || shownWord}
    <button type="button" class="scrim" tabindex="-1" aria-hidden="true" onpointerdown={outsideDown} onclick={outsideTap}></button>
  {/if}

  {#if phase !== 'reading'}
    <div class="state">
      {#if phase === 'error'}
        <p>{error}</p>
        <button type="button" class="btn" onclick={() => router.back(`/item/${itemId}`)}>Back to the book</button>
      {:else}
        <p class="muted" role="status">
          {phase === 'downloading' && stored ? `Downloading the book (${formatBytes(stored.size)})…` : 'Opening…'}
        </p>
        {#if phase === 'downloading'}<p class="small muted">It stays on this device afterwards, so it opens offline.</p>{/if}
        <button type="button" class="btn ghost" onclick={() => router.back(`/item/${itemId}`)}>Cancel</button>
      {/if}
    </div>
  {/if}

  {#if shownQuote && !sheet}
    <div class="quote-pop" role="dialog" aria-label="Saved quote">
      <div class="row qp-head">
        <span class="small muted">{shownQuote.color ? 'Your highlight' : 'Your quote'}{shownQuote.location ? ` · ${shownQuote.location}` : ''}</span>
        <button type="button" class="btn ghost icon small" aria-label="Close" onclick={() => (shownQuote = null)}><Icon name="close" size={16} /></button>
      </div>
      <blockquote style:--qc={HIGHLIGHTS.find((h) => h.id === shownQuote?.color)?.swatch}>{shownQuote.text}</blockquote>
      {#if shownQuote.note}<p class="small muted qp-note">{shownQuote.note}</p>{/if}
      <div class="hl-row" role="radiogroup" aria-label="Highlight colour">
        {#each HIGHLIGHTS as h (h.id)}
          <button
            type="button"
            role="radio"
            class="hl-dot"
            class:on={shownQuote.color === h.id}
            aria-checked={shownQuote.color === h.id}
            aria-label={h.name}
            title={h.name}
            style:--c={h.swatch}
            onclick={() => recolour(shownQuote!, h.id)}
          ></button>
        {/each}
      </div>
      <div class="row qp-actions">
        <button
          type="button"
          class="btn small"
          onclick={() => {
            editingQuote = shownQuote;
            shownQuote = null;
            sheet = 'edit-quote';
          }}><Icon name="edit" size={15} /> {shownQuote.note ? 'Edit' : 'Note'}</button
        >
        <button type="button" class="btn small" onclick={() => copyQuote(shownQuote!)}><Icon name="copy" size={15} /> Copy</button>
        <button type="button" class="btn ghost small danger-text" onclick={() => removeQuote(shownQuote!)}>Remove</button>
      </div>
    </div>
  {/if}

  {#if shownWord && !sheet}
    <div class="quote-pop word-pop" role="dialog" aria-label="Saved word">
      <div class="row qp-head">
        <span class="small muted">In your Words</span>
        <button type="button" class="btn ghost icon small" aria-label="Close" onclick={() => (shownWord = null)}><Icon name="close" size={16} /></button>
      </div>
      <WordEntry word={shownWord} />
      <div class="row qp-actions">
        <button
          type="button"
          class="btn small"
          onclick={() => {
            editingWord = shownWord;
            shownWord = null;
            sheet = 'edit-word';
          }}><Icon name="edit" size={15} /> Edit</button
        >
        <button type="button" class="btn ghost small danger-text" onclick={() => removeWord(shownWord!)}>Remove</button>
      </div>
    </div>
  {/if}

  {#if phase === 'reading' && elsewhere && !sheet && !controls}
    <div class="elsewhere" role="status">
      <span>{elsewhere.lead} <strong>{elsewhere.what}</strong>.</span>
      <button type="button" class="btn primary small" onclick={goElsewhere}>Go there</button>
      <button type="button" class="btn ghost icon small" aria-label="Stay here" onclick={answer}>
        <Icon name="close" size={16} />
      </button>
    </div>
  {/if}

  {#if phase === 'reading' && selection && !sheet}
    <div class="select-bar" role="toolbar" aria-label="Selected text">
      {#if selection.cfi}
        <div class="sb-colours" role="group" aria-label="Highlight">
          {#each HIGHLIGHTS as h (h.id)}
            <button
              type="button"
              class="hl-dot"
              aria-label="Highlight in {h.name.toLowerCase()}"
              title="Highlight ({h.name.toLowerCase()})"
              style:--c={h.swatch}
              onclick={() => highlight(h.id)}
            ></button>
          {/each}
        </div>
      {/if}
      <div class="sb-actions">
        <button type="button" class="btn small" onclick={() => pick('quote')}><Icon name="quote" size={16} /> Save quote</button>
        {#if word}
          <button type="button" class="btn small" onclick={() => pick('word')}>
            <Icon name="words" size={16} /> <span class="word">Add to Words</span>
          </button>
        {/if}
      </div>
      <button type="button" class="btn ghost icon small sb-close" aria-label="Clear selection" onclick={clearSelection}><Icon name="close" size={16} /></button>
    </div>
  {:else if phase === 'reading' && inking}
    <div class="ink-bar" role="toolbar" aria-label="Write on the pages">
      <div class="ink-row">
        <div class="ink-tools" role="radiogroup" aria-label="Tool">
          {#each [['pen', 'Pen'], ['marker', 'Highlighter'], ['eraser', 'Eraser']] as const as [t, label] (t)}
            <button
              type="button"
              role="radio"
              class="btn ghost icon"
              class:on={ink.tool === t}
              aria-checked={ink.tool === t}
              aria-label={label}
              title={label}
              onclick={() => setInk({ tool: t })}><Icon name={t} size={21} /></button
            >
          {/each}
        </div>
        <span class="spacer"></span>
        <button type="button" class="btn ghost icon" aria-label="Undo" title="Undo" disabled={!inkHistory.undo} onclick={() => post({ type: 'ink-undo' })}>
          <Icon name="undo" size={20} />
        </button>
        <button type="button" class="btn ghost icon" aria-label="Redo" title="Redo" disabled={!inkHistory.redo} onclick={() => post({ type: 'ink-redo' })}>
          <Icon name="redo" size={20} />
        </button>
        <button type="button" class="btn primary small" onclick={() => (inking = false)}>Done</button>
      </div>
      {#if ink.tool !== 'eraser'}
        <div class="ink-row">
          <div class="swatches" role="radiogroup" aria-label="Colour">
            {#each ink.tool === 'pen' ? PEN_COLORS : MARKER_COLORS as c (c)}
              {@const on = (ink.tool === 'pen' ? ink.pen : ink.marker) === c}
              <button
                type="button"
                role="radio"
                class="swatch"
                class:on
                aria-checked={on}
                aria-label={INK_COLOR_NAMES[c] ?? c}
                title={INK_COLOR_NAMES[c]}
                style:--c={c}
                onclick={() => setInk(ink.tool === 'pen' ? { pen: c } : { marker: c })}
              ></button>
            {/each}
          </div>
          {#if ink.tool === 'pen'}
            <span class="spacer"></span>
            <div class="sizes" role="radiogroup" aria-label="Pen size">
              {#each [['fine', 'Fine', 3], ['medium', 'Medium', 5], ['bold', 'Bold', 8]] as const as [z, label, px] (z)}
                <button
                  type="button"
                  role="radio"
                  class="size"
                  class:on={ink.penSize === z}
                  aria-checked={ink.penSize === z}
                  aria-label={label}
                  title={label}
                  onclick={() => setInk({ penSize: z })}><span style:width="{px}px" style:height="{px}px"></span></button
                >
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      <p class="ink-hint small muted">
        {ink.tool === 'eraser' ? 'Rub over a line to erase it.' : 'Write with a finger, a pen or the mouse.'} Two fingers move and zoom.
      </p>
    </div>
  {:else if phase === 'reading' && !controls && !sheet}
    <div class="clock" aria-hidden="true"><span>{clockText}</span></div>
    <div class="status-line">
      <button type="button" class="corner" class:blank={!footerText} onclick={cycleFooter} aria-label="Reading info: {footerText || 'hidden'}. Tap to change.">
        {footerText || '\u00a0'}
      </button>
      <span class="right" aria-hidden="true">{percent}%</span>
    </div>
  {/if}

  {#if controls || phase !== 'reading'}
    <header class="bar">
      <div class="bar-row">
      <button type="button" class="btn ghost icon" aria-label="Close the book" onclick={close}><Icon name="back" size={22} /></button>
      {#if phase === 'reading'}
        <button type="button" class="btn ghost icon" aria-label="Contents" onclick={() => { contentsTab = 'chapters'; sheet = 'contents'; }}>
          <Icon name="list" size={22} />
        </button>
        <button
          type="button"
          class="btn ghost icon"
          aria-label="Timeline"
          aria-expanded={sheet === 'timeline'}
          onclick={() => (sheet === 'timeline' ? closeSheet() : openTimeline())}
        >
          <Icon name="timeline" size={22} />
        </button>
      {/if}
      <span class="spacer"></span>
      {#if phase === 'reading'}
        {#if pdf}
          <button type="button" class="btn ghost icon" aria-label="Write on the pages" title="Write on the pages" onclick={startInking}>
            <Icon name="pen" size={22} />
          </button>
        {/if}
        <button type="button" class="btn ghost icon" aria-label="Search in book" onclick={() => { contentsTab = 'search'; sheet = 'contents'; }}>
          <Icon name="search" size={22} />
        </button>
        <button
          type="button"
          class="btn ghost icon bm"
          class:on={!!loc.bookmark}
          aria-pressed={!!loc.bookmark}
          aria-label={loc.bookmark ? 'Remove bookmark' : 'Bookmark this page'}
          onclick={toggleBookmark}
        >
          <Icon name="bookmark" size={22} />
        </button>
        <button
          type="button"
          class="btn ghost icon aa"
          aria-label="Reading settings"
          aria-expanded={sheet === 'settings'}
          onclick={() => (sheet = sheet === 'settings' ? null : 'settings')}>Aa</button
        >
      {/if}
      </div>
      <div class="title">{item?.title ?? ''}</div>
    </header>
  {/if}

  {#if controls && phase === 'reading' && !sheet}
    <footer class="bottom">
      <div class="info small">
        <span>{[locationText, `${percent}%`].filter(Boolean).join(' · ')}</span>
        <span class="muted ch">{loc.chapter ?? ''}{leftInBook !== undefined ? ` · about ${formatDuration(leftInBook)} left` : ''}</span>
      </div>
      {#if jumpBack}
        <button type="button" class="back-to" onclick={goBack}>Back to {jumpBack.label}</button>
      {/if}
      <input
        type="range"
        min="0"
        max="1000"
        value={Math.round((dragging ?? loc.fraction) * 1000)}
        dir={rtl ? 'rtl' : 'ltr'}
        aria-label="Position in the book"
        aria-valuetext="{percent}%"
        oninput={(e) => (dragging = Number(e.currentTarget.value) / 1000)}
        onchange={(e) => {
          rememberJump();
          post({ type: 'fraction', fraction: Number(e.currentTarget.value) / 1000 });
          dragging = null;
        }}
      />
      <div class="row nav small">
        {#if pdf && !toc.length}
          <button type="button" class="btn ghost small" disabled={(loc.page ?? 1) <= 1} onclick={() => post({ type: 'turn', dir: 'prev' })}>
            ‹ Previous page
          </button>
          <span class="mid"></span>
          <button type="button" class="btn ghost small" disabled={!!loc.pages && loc.page === loc.pages} onclick={() => post({ type: 'turn', dir: 'next' })}>
            Next page ›
          </button>
        {:else}
          <button type="button" class="btn ghost small" disabled={chapterIndex <= 0} onclick={() => go(toc[chapterIndex - 1].href)}>
            ‹ Previous chapter
          </button>
          <span class="mid"></span>
          <button
            type="button"
            class="btn ghost small"
            disabled={chapterIndex < 0 || chapterIndex >= toc.length - 1}
            onclick={() => go(toc[chapterIndex + 1].href)}
          >
            Next chapter ›
          </button>
        {/if}
      </div>
    </footer>
  {/if}

  {#if sheet === 'settings'}
    <ReaderSettings
      {prefs}
      {pdf}
      {zoom}
      onzoom={setZoom}
      wide={winWidth >= WIDE_MIN_WIDTH}
      lang={bookLang}
      customFontName={customFont?.name}
      onfontfile={loadFontFile}
      onfontremove={removeFontFile}
      onchange={setPrefs}
      onclose={closeSheet}
    />
  {:else if sheet === 'quote' && item && picked}
    <ReaderSheet title="Save quote" onclose={closeSheet}>
      <QuoteForm
        {item}
        initial={{ text: picked.text, location: picked.location, fileId, cfi: picked.cfi }}
        onclose={closeSheet}
        onsaved={() => saved('Quote saved.')}
      />
    </ReaderSheet>
  {:else if sheet === 'word' && item && picked?.word}
    <ReaderSheet title="Add to Words" onclose={closeSheet}>
      <WordForm
        {item}
        initial={{ word: picked.word, note: picked.sentence, language: bookLang || undefined }}
        onclose={closeSheet}
        onsaved={(w) => saved(`“${w.word}” added to Words.`)}
      />
    </ReaderSheet>
  {:else if sheet === 'contents'}
    <ReaderContents
      initialTab={contentsTab}
      {pdf}
      pages={loc.pages}
      {toc}
      current={loc.chapterHref}
      {bookmarks}
      quotes={bookQuotes}
      {hits}
      {searching}
      {searched}
      ongo={go}
      onsearch={search}
      onremovebookmark={removeBookmark}
      onclose={closeSheet}
    />
  {:else if sheet === 'edit-quote' && item && editingQuote}
    <ReaderSheet title="Edit quote" onclose={closeSheet}>
      <QuoteForm {item} quote={editingQuote} onclose={closeSheet} onsaved={() => toasts.show('Quote saved.')} />
    </ReaderSheet>
  {:else if sheet === 'timeline' && item}
    <ReaderSheet title="Timeline" onclose={closeSheet}>
      <ReaderTimeline {item} {fileId} here={timelineHere} ongo={go} />
    </ReaderSheet>
  {:else if sheet === 'edit-word' && item && editingWord}
    <ReaderSheet title="Edit word" onclose={closeSheet}>
      <WordForm {item} word={editingWord} onclose={closeSheet} onsaved={() => toasts.show('Word saved.')} />
    </ReaderSheet>
  {/if}
</div>

<style>
  .reader {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: var(--rbg);
    color: var(--rfg);
  }

  iframe {
    position: absolute;
    left: 0;
    right: 0;
    top: var(--sat);
    bottom: env(safe-area-inset-bottom);
    width: 100%;
    height: calc(100% - var(--sat) - env(safe-area-inset-bottom));
    border: 0;
    background: var(--rbg);
  }

  iframe.hidden {
    visibility: hidden;
  }

  /* Wide screens with details: the book in one phone-width column, its details beside it. */
  .reader.col {
    --col-w: 470px;
    --pane-line: color-mix(in srgb, var(--rfg) 12%, transparent);
  }

  .reader.details-right {
    --col-l: 40px;
  }

  .reader.details-sides {
    --col-l: calc(50% - var(--col-w) / 2);
  }

  .reader.col iframe,
  .reader.col .status-line,
  .reader.col .clock,
  .reader.col .bar,
  .reader.col .state {
    left: var(--col-l);
    right: auto;
    width: var(--col-w);
    box-sizing: border-box;
  }

  /* The floating card at the bottom (on wide screens), in the middle of the column. */
  .reader.col .bottom,
  .reader.col .ink-bar {
    left: calc(var(--col-l) + var(--col-w) / 2);
    right: auto;
    translate: -50% 0;
    width: calc(var(--col-w) - 1.5rem);
    box-sizing: border-box;
  }

  .reader.col .ink-bar {
    width: min(420px, calc(var(--col-w) - 1.5rem));
  }

  .reader.col .select-bar,
  .reader.col .quote-pop,
  .reader.col .elsewhere {
    left: calc(var(--col-l) + var(--col-w) / 2);
    right: auto;
    translate: -50% 0;
    max-width: calc(var(--col-w) - 1.5rem);
  }

  .reader.col .quote-pop,
  .reader.col .elsewhere {
    width: calc(var(--col-w) - 1.5rem);
    box-sizing: border-box;
  }

  .pane {
    position: absolute;
    top: 0;
    bottom: 0;
  }

  .pane-all {
    left: calc(2 * var(--col-l) + var(--col-w));
    right: 0;
    border-left: 1px solid var(--pane-line);
  }

  .pane-left {
    left: 0;
    width: var(--col-l);
    border-right: 1px solid var(--pane-line);
    box-sizing: border-box;
  }

  .pane-right {
    left: calc(var(--col-l) + var(--col-w));
    right: 0;
    border-left: 1px solid var(--pane-line);
  }

  /* Over the page while a menu is open (under the menus and the top bar), see-through so text changes show. */
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 1;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: default;
    -webkit-tap-highlight-color: transparent;
  }

  .state {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.6rem;
    padding: 2rem;
    text-align: center;
    color: var(--rfg);
  }

  .state p {
    margin: 0;
    max-width: 30rem;
  }

  /* Kindle-style corners: small sans text in the page's own colour. */
  .clock {
    position: absolute;
    top: calc(var(--sat) + 0.75rem);
    left: 0;
    right: 0;
    text-align: center;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.72rem;
    opacity: 0.75;
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }

  .status-line {
    position: absolute;
    left: 0;
    right: 0;
    bottom: calc(env(safe-area-inset-bottom) + 0.7rem);
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    padding: 0 1.4rem;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  .status-line .corner {
    pointer-events: auto;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    padding: 0.3rem 0;
    opacity: 0.85;
    cursor: pointer;
    min-width: 6rem;
    text-align: left;
  }

  .status-line .right {
    opacity: 0.85;
  }

  /* A PDF's pages fill the screen, so the corners sit on small patches of the page colour. */
  .reader.pdf .clock {
    opacity: 1;
  }

  .reader.pdf .clock span {
    padding: 0.1rem 0.55rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--rbg) 82%, transparent);
  }

  .reader.pdf .clock,
  .reader.pdf .status-line .corner,
  .reader.pdf .status-line .right {
    color: color-mix(in srgb, var(--rfg) 80%, transparent);
  }

  .reader.pdf .status-line .corner,
  .reader.pdf .status-line .right {
    min-width: 0;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--rbg) 82%, transparent);
    opacity: 1;
  }

  .reader.pdf .status-line .corner.blank {
    background: none;
    min-width: 6rem;
  }

  .reader.pdf .status-line {
    padding: 0 0.9rem;
  }

  .bar-row {
    display: flex;
    align-items: center;
    gap: 0.1rem;
  }

  .spacer {
    flex: 1;
  }

  .back-to {
    display: block;
    margin: 0.5rem auto 0;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    border-radius: 6px;
    padding: 0.3rem 0.8rem;
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }

  .bm.on :global(svg) {
    fill: currentColor;
  }

  .bm.on {
    color: var(--accent);
  }

  .quote-pop {
    position: absolute;
    left: 0.9rem;
    right: 0.9rem;
    bottom: calc(env(safe-area-inset-bottom) + 2.6rem);
    z-index: 2;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 0.6rem 0.8rem 0.7rem;
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.2);
    max-height: 50%;
    overflow-y: auto;
  }

  @media (min-width: 700px) {
    .quote-pop {
      left: 50%;
      right: auto;
      width: 460px;
      translate: -50% 0;
    }
  }

  .qp-head {
    justify-content: space-between;
  }

  .quote-pop blockquote {
    margin: 0.2rem 0 0;
    font-family: var(--font-serif);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  /* A highlight: a bar in its colour. */
  .quote-pop blockquote[style] {
    border-left: 3px solid var(--qc);
    padding-left: 0.6rem;
  }

  .qp-note {
    margin: 0.4rem 0 0;
  }

  .qp-actions {
    gap: 0.4rem;
    margin-top: 0.6rem;
  }

  .danger-text {
    color: var(--danger);
  }

  /* Highlight colours on top, the quote and word buttons under them (one line on wider screens). */
  .select-bar {
    position: absolute;
    left: 0.75rem;
    right: 0.75rem;
    bottom: calc(env(safe-area-inset-bottom) + 0.6rem);
    z-index: 2;
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-areas:
      'colours close'
      'actions actions';
    align-items: center;
    gap: 0.4rem;
    padding: 0.45rem;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
  }

  .select-bar:not(:has(.sb-colours)) {
    grid-template-areas: 'actions close';
  }

  .sb-colours {
    grid-area: colours;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0 0.2rem;
  }

  .sb-actions {
    grid-area: actions;
    display: flex;
    gap: 0.4rem;
    min-width: 0;
  }

  .sb-close {
    grid-area: close;
  }

  .hl-dot {
    flex: none;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid var(--surface);
    background: var(--c);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--text) 28%, transparent);
    cursor: pointer;
  }

  .hl-dot.on {
    box-shadow: 0 0 0 2px var(--accent);
  }

  .hl-row {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.6rem;
  }

  .ink-bar {
    position: absolute;
    left: 0.6rem;
    right: 0.6rem;
    bottom: calc(env(safe-area-inset-bottom) + 0.6rem);
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 0.4rem 0.5rem 0.35rem;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 14px;
    box-shadow: var(--shadow);
  }

  @media (min-width: 700px) {
    .ink-bar {
      left: 50%;
      right: auto;
      width: 420px;
      translate: -50% 0;
    }
  }

  .ink-row {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .ink-tools {
    display: flex;
    gap: 0.15rem;
  }

  .ink-tools .on {
    background: var(--surface-2);
    color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .swatches,
  .sizes {
    display: flex;
    gap: 0.35rem;
    padding: 0 0.2rem;
  }

  .swatch {
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid var(--surface);
    background: var(--c);
    /* A clear ring, so the black ink still shows on a dark toolbar. */
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--text) 40%, transparent);
    cursor: pointer;
  }

  .swatch.on {
    box-shadow: 0 0 0 2px var(--accent);
  }

  .size {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border-radius: 8px;
    border: 1px solid transparent;
    background: none;
    cursor: pointer;
  }

  .size span {
    border-radius: 50%;
    background: currentColor;
  }

  .size.on {
    border-color: var(--accent);
  }

  .ink-hint {
    margin: 0 0.2rem;
    font-size: 0.75rem;
  }

  .elsewhere {
    position: absolute;
    left: 0.75rem;
    right: 0.75rem;
    top: calc(var(--sat) + 2.1rem);
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.45rem 0.45rem 0.8rem;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    font-size: 0.9rem;
  }

  .elsewhere span {
    flex: 1;
    min-width: 0;
  }

  @media (min-width: 700px) {
    .elsewhere {
      left: 50%;
      right: auto;
      width: 460px;
      translate: -50% 0;
    }
  }

  .select-bar .btn {
    flex: 0 1 auto;
    min-width: 0;
    white-space: nowrap;
  }

  .select-bar .btn :global(svg) {
    flex-shrink: 0;
  }

  .select-bar .word {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .select-bar .icon {
    margin-left: auto;
    flex-shrink: 0;
  }

  @media (min-width: 700px) {
    .select-bar {
      left: 50%;
      right: auto;
      translate: -50% 0;
      grid-template-columns: auto auto auto;
      grid-template-areas: 'colours actions close';
      gap: 0.4rem 0.6rem;
    }

    .select-bar:not(:has(.sb-colours)) {
      grid-template-columns: auto auto;
      grid-template-areas: 'actions close';
    }
  }

  .status-line .right {
    white-space: nowrap;
  }

  .mid {
    display: flex;
    flex-direction: column;
    align-items: center;
    line-height: 1.2;
  }


  .ch {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Controls in the page's own colours, like a Kindle's. */
  .bar,
  .bottom {
    position: absolute;
    left: 0;
    right: 0;
    z-index: 2;
    background: var(--rbg);
    color: var(--rfg);
    --border: color-mix(in srgb, var(--rfg) 16%, transparent);
    --text: var(--rfg);
    --text-2: color-mix(in srgb, var(--rfg) 62%, var(--rbg));
    --surface-2: color-mix(in srgb, var(--rfg) 7%, var(--rbg));
    box-shadow: 0 1px 8px rgb(0 0 0 / 0.08);
  }

  .bar :global(.btn.ghost),
  .bottom :global(.btn.ghost) {
    color: var(--rfg);
  }

  .bar {
    top: 0;
    padding: calc(var(--sat) + 0.3rem) 0.4rem 0.6rem;
    border-bottom: 1px solid var(--border);
  }

  /* The book's title under the buttons, as on a Kindle. */
  .title {
    text-align: center;
    font-family: 'Literata', var(--font-serif);
    font-size: 1.05rem;
    padding: 0.1rem 1rem 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .aa {
    font-family: var(--font-serif);
    font-size: 1.2rem;
    font-weight: 600;
    width: 2.5rem;
  }

  .bottom {
    bottom: 0;
    padding: 0.7rem 1.1rem calc(env(safe-area-inset-bottom) + 0.7rem);
    border-top: 1px solid var(--border);
  }

  .info {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.1rem;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .info .ch {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bottom input {
    width: 100%;
    margin: 0.6rem 0 0.3rem;
    accent-color: var(--accent);
  }

  .nav {
    justify-content: space-between;
  }


  @media (min-width: 900px) {
    .bottom {
      left: 50%;
      right: auto;
      width: 640px;
      translate: -50% 0;
      bottom: 1rem;
      border: 1px solid var(--border);
      border-radius: 12px;
    }
  }
</style>
