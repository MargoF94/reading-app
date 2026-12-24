<script lang="ts">
  import BrowseNav from '../components/BrowseNav.svelte';
  import Bookshelf from '../components/Bookshelf.svelte';
  import Icon from '../components/Icon.svelte';
  import ItemCard from '../components/ItemCard.svelte';
  import SelectBar from '../components/bulk/SelectBar.svelte';
  import { FORMATS, LANGUAGE_NAME, OTHER_EDITION_LABEL, STATUSES, STATUS_LABEL, TYPES } from '../lib/constants';
  import { kindleStatus } from '../lib/kindle.svelte';
  import { lastFinishDate } from '../lib/reading';
  import { router } from '../lib/router.svelte';
  import { Selection } from '../lib/selection.svelte';
  import { seriesOf } from '../lib/series';
  import { shelfOrder } from '../lib/shelf';
  import { library } from '../lib/store.svelte';
  import type { Author, Item, Status } from '../lib/types';
  import { collator, normalize, plural } from '../lib/util';

  // Filters live in the URL so Back returns to the same view.
  const q = $derived(router.route.query);
  const search = $derived(q.get('q') ?? '');
  const type = $derived(q.get('type') ?? '');
  const status = $derived(q.get('status') ?? '');
  const format = $derived(q.get('format') ?? '');
  const lang = $derived(q.get('lang') ?? '');
  const sort = $derived(q.get('sort') ?? 'added');
  const wip = $derived(q.get('wip') === '1');
  const onKindle = $derived(q.get('kindle') ?? ''); // 'on' or 'not'

  type View = 'grid' | 'list' | 'shelf';
  const VIEWS: { value: View; label: string; icon: string }[] = [
    { value: 'grid', label: 'Covers', icon: 'grid' },
    { value: 'list', label: 'List', icon: 'list' },
    { value: 'shelf', label: 'Bookshelf', icon: 'shelf' },
  ];
  let view = $state<View>(readView());
  let showFilters = $state(false);
  // Ticking books to edit them together. The bookshelf shows covers meanwhile.
  const selection = new Selection();
  const shown = $derived(selection.on && view === 'shelf' ? 'grid' : view);

  function readView(): View {
    try {
      const v = localStorage.getItem('library-view');
      return v === 'list' || v === 'shelf' ? v : 'grid';
    } catch {
      return 'grid';
    }
  }

  function setView(v: View) {
    view = v;
    try {
      localStorage.setItem('library-view', v);
    } catch {
      /* ignore */
    }
  }

  const authorsById = $derived(new Map(library.data.authors.map((a) => [a.id, a])));

  function haystack(item: Item): string {
    const authors = item.authorIds
      .map((id) => authorsById.get(id))
      .filter((a): a is Author => !!a)
      .flatMap((a) => [a.name, ...(a.altNames ?? [])]);
    return normalize(
      [
        item.title,
        item.originalTitle,
        item.titleReading,
        ...authors,
        ...seriesOf(item).map((s) => library.name('series', s.id)),
        item.book?.isbn13,
        item.book?.isbn10,
        ...(item.fic?.fandoms ?? []),
        ...(item.fic?.relationships ?? []),
        ...library.names('tags', item.tagIds),
        ...library.names('genres', item.genreIds),
        ...(item.songs ?? []).flatMap((s) => [s.title, s.artist]),
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }

  const languages = $derived(
    [...new Set(library.items.map((i) => i.language).filter((l): l is string => !!l))].sort(),
  );

  const results = $derived.by(() => {
    const needle = normalize(search);
    const list = library.items.filter((i) => {
      if (type && i.type !== type) return false;
      if (status && library.status(i.id) !== status) return false;
      if (format && i.book?.format !== format) return false;
      if (lang && i.language !== lang) return false;
      if (wip && !(i.fic && !i.fic.complete)) return false;
      if (onKindle) {
        const k = kindleStatus(i);
        if (!k || (onKindle === 'on') !== (k.sending || !k.next)) return false;
      }
      if (needle && !haystack(i).includes(needle)) return false;
      return true;
    });
    const by: Record<string, (a: Item, b: Item) => number> = {
      added: (a, b) => (a.createdAt < b.createdAt ? 1 : -1),
      title: (a, b) => collator.compare(a.titleReading || a.title, b.titleReading || b.title),
      author: (a, b) => collator.compare(library.authorNames(a), library.authorNames(b)),
      rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
      read: (a, b) =>
        (lastFinishDate(library.readings(b.id)) ?? '').localeCompare(lastFinishDate(library.readings(a.id)) ?? ''),
    };
    return list.sort(by[sort] ?? by.added);
  });

  // On the bookshelf, books stand in author order (a series together) unless you chose a sort.
  const shelfItems = $derived(
    q.get('sort') ? results : [...results].sort(shelfOrder((i) => library.authorNames(i), (i) => library.name('series', i.seriesId ?? ''))),
  );

  // One-tap shelves; counts follow the Books/Manga/Fics choice.
  const SHELVES = [
    { value: 'want-to-read', label: 'Want to Read', short: 'Want' },
    { value: 'currently-reading', label: 'Currently Reading', short: 'Reading' },
    { value: 'read', label: 'Read', short: 'Read' },
  ];
  const shelfCounts = $derived.by(() => {
    const c: Record<string, number> = {};
    for (const i of library.items) {
      if (type && i.type !== type) continue;
      const st = library.status(i.id);
      c[st] = (c[st] ?? 0) + 1;
    }
    return c;
  });

  /** Editions marked "Read in another edition": a filter of their own, not a shelf. */
  const anyOtherEdition = $derived(library.items.some((i) => library.status(i.id) === 'other-edition'));

  const activeFilters = $derived([type, status, format, lang, wip, onKindle].filter(Boolean).length);
  // Only for libraries with files that can go to a Kindle.
  const hasKindleFiles = $derived(library.items.some((i) => kindleStatus(i)));
</script>

<div class="row head">
  <h1 class="view-title">Library</h1>
  <span class="head-end">
    <span class="muted small">{plural(results.length, 'item')}</span>
    {#if library.items.length}
      <button type="button" class="btn small" onclick={() => (selection.on ? selection.stop() : selection.start())}>
        {selection.on ? 'Done' : 'Select'}
      </button>
    {/if}
  </span>
</div>

<BrowseNav current="library" />

<div class="toolbar">
  <label class="search">
    <span class="visually-hidden">Search</span>
    <Icon name="search" size={18} />
    <input
      type="search"
      placeholder="Search title, author, series, fandom…"
      value={search}
      oninput={(e) => router.setQuery({ q: e.currentTarget.value || undefined })}
    />
  </label>
  <button
    type="button"
    class="btn"
    aria-expanded={showFilters}
    onclick={() => (showFilters = !showFilters)}
  >
    <Icon name="filter" size={18} /> Filters{activeFilters ? ` (${activeFilters})` : ''}
  </button>
  <div class="view" role="group" aria-label="View">
    {#each VIEWS as v (v.value)}
      <button
        type="button"
        class="btn icon"
        class:on={view === v.value}
        aria-label="{v.label} view"
        title={v.label}
        aria-pressed={view === v.value}
        onclick={() => setView(v.value)}
      >
        <Icon name={v.icon} size={18} />
      </button>
    {/each}
    <a class="btn icon" href="#/board" aria-label="Board: books in columns by status" title="Board"><Icon name="board" size={18} /></a>
  </div>
</div>

<div class="shelves" role="group" aria-label="Shelf">
  <button type="button" class:on={!status} aria-pressed={!status} onclick={() => router.setQuery({ status: undefined })}>All</button>
  {#each SHELVES as sh (sh.value)}
    <button
      type="button"
      class:on={status === sh.value}
      aria-pressed={status === sh.value}
      aria-label="{sh.label}, {shelfCounts[sh.value] ?? 0}"
      onclick={() => router.setQuery({ status: status === sh.value ? undefined : sh.value })}
    >
      <span class="long">{sh.label}</span><span class="short" aria-hidden="true">{sh.short}</span>
      <span class="count">{shelfCounts[sh.value] ?? 0}</span>
    </button>
  {/each}
</div>

<div class="type-tabs" role="group" aria-label="Type">
  {#each [['', 'All'], ...TYPES.map((t) => [t.value, t.plural])] as [v, label] (v)}
    <button type="button" class="chip" class:accent={type === v} onclick={() => router.setQuery({ type: v || undefined })}>
      {label}
    </button>
  {/each}
</div>

{#if showFilters}
  <div class="filters card">
    <label class="field">
      <span>Status</span>
      <select value={status} onchange={(e) => router.setQuery({ status: e.currentTarget.value || undefined })}>
        <option value="">Any</option>
        {#each STATUSES as s (s.value)}<option value={s.value}>{s.label}</option>{/each}
        {#if status === 'other-edition' || anyOtherEdition}<option value="other-edition">{OTHER_EDITION_LABEL}</option>{/if}
      </select>
    </label>
    <label class="field">
      <span>Format</span>
      <select value={format} onchange={(e) => router.setQuery({ format: e.currentTarget.value || undefined })}>
        <option value="">Any</option>
        {#each FORMATS as f (f.value)}<option value={f.value}>{f.label}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>Language</span>
      <select value={lang} onchange={(e) => router.setQuery({ lang: e.currentTarget.value || undefined })}>
        <option value="">Any</option>
        {#each languages as l (l)}<option value={l}>{LANGUAGE_NAME[l] ?? l}</option>{/each}
      </select>
    </label>
    <!-- On phones the view buttons don't fit beside the search box. -->
    <label class="field show-as">
      <span>Show as</span>
      <select value={view} onchange={(e) => setView(e.currentTarget.value as View)}>
        {#each VIEWS as v (v.value)}<option value={v.value}>{v.label}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>Sort by</span>
      <select value={sort} onchange={(e) => router.setQuery({ sort: e.currentTarget.value })}>
        <option value="added">Date added</option>
        <option value="read">Date read</option>
        <option value="title">Title</option>
        <option value="author">Author</option>
        <option value="rating">My rating</option>
      </select>
    </label>
    {#if hasKindleFiles || onKindle}
      <label class="field">
        <span>Kindle</span>
        <select value={onKindle} onchange={(e) => router.setQuery({ kindle: e.currentTarget.value || undefined })}>
          <option value="">Any</option>
          <option value="on">On my Kindle</option>
          <option value="not">Not on my Kindle yet</option>
        </select>
      </label>
    {/if}
    <label class="check wip-filter">
      <input type="checkbox" checked={wip} onchange={(e) => router.setQuery({ wip: e.currentTarget.checked ? '1' : undefined })} />
      Unfinished fics (WIP)
    </label>
    {#if activeFilters}
      <button
        type="button"
        class="btn small ghost"
        onclick={() =>
          router.setQuery({ type: undefined, status: undefined, format: undefined, lang: undefined, wip: undefined, kindle: undefined })}
      >
        Clear filters
      </button>
    {/if}
  </div>
{:else if status && !SHELVES.some((sh) => sh.value === status)}
  <div class="chips" style="margin-bottom:1rem">
    <button type="button" class="chip accent" onclick={() => router.setQuery({ status: undefined })}>
      {STATUS_LABEL[status as Status] ?? status}
      <Icon name="close" size={14} />
    </button>
  </div>
{/if}

{#if results.length === 0}
  <div class="empty">
    {#if library.items.length === 0}
      <p>Nothing here yet.</p>
      <a class="btn primary" href="#/add">Add a book</a>
    {:else}
      <p>No matches.</p>
    {/if}
  </div>
{:else if shown === 'shelf'}
  <Bookshelf items={shelfItems} />
{:else if shown === 'grid'}
  <div class="grid">
    {#each results as item (item.id)}<ItemCard {item} {selection} />{/each}
  </div>
{:else}
  <div>
    {#each results as item (item.id)}<ItemCard {item} view="list" {selection} />{/each}
  </div>
{/if}

<SelectBar {selection} visible={results} />

<style>
  .head {
    justify-content: space-between;
    align-items: baseline;
  }

  .head-end {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .toolbar {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }

  .search {
    flex: 1;
    min-width: 0;
    position: relative;
    display: flex;
    align-items: center;
  }

  .search :global(svg) {
    position: absolute;
    left: 0.7rem;
    color: var(--text-2);
    pointer-events: none;
  }

  .search input {
    padding-left: 2.3rem;
  }

  .view {
    display: none;
    gap: 0.25rem;
  }

  .view .on {
    background: var(--accent-soft);
    color: var(--accent);
  }

  @media (min-width: 480px) {
    .view {
      display: flex;
    }

    .show-as {
      display: none;
    }
  }

  .shelves {
    display: flex;
    gap: 0;
    margin-bottom: 0.6rem;
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    scrollbar-width: none;
  }

  .shelves button {
    flex-shrink: 0;
    border: none;
    background: none;
    color: var(--text-2);
    font-weight: 500;
    padding: 0.6rem 0.8rem;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    white-space: nowrap;
  }

  .shelves button:hover {
    color: var(--text);
  }

  .shelves button.on {
    color: var(--accent);
    border-bottom-color: var(--accent);
    font-weight: 600;
  }

  .short {
    display: none;
  }

  @media (max-width: 520px) {
    .shelves button {
      flex: 1;
      padding: 0.6rem 0.3rem;
    }

    .long {
      display: none;
    }

    .short {
      display: inline;
    }
  }

  .count {
    font-size: 0.8rem;
    color: var(--text-2);
    font-weight: 400;
    margin-left: 0.15rem;
  }

  .type-tabs {
    display: flex;
    gap: 0.4rem;
    margin-bottom: 1rem;
  }

  .type-tabs .chip {
    border: none;
    padding: 0.35em 0.9em;
    cursor: pointer;
  }

  .chips .chip {
    border: none;
    cursor: pointer;
  }

  .filters {
    display: grid;
    gap: 0.75rem;
    grid-template-columns: 1fr 1fr;
    margin-bottom: 1rem;
    align-items: end;
  }

  @media (min-width: 800px) {
    .filters {
      grid-template-columns: repeat(5, 1fr);
    }
  }

  .grid {
    display: grid;
    gap: 1.2rem 1rem;
    grid-template-columns: repeat(2, 1fr);
  }

  @media (min-width: 480px) {
    .grid {
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    }
  }

  @media (min-width: 1100px) {
    .grid {
      grid-template-columns: repeat(6, 1fr);
    }
  }
</style>
