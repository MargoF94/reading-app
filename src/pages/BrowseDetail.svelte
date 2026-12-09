<script lang="ts">
  import BrowseNav from '../components/BrowseNav.svelte';
  import Cover from '../components/Cover.svelte';
  import Icon from '../components/Icon.svelte';
  import ItemGrid from '../components/ItemGrid.svelte';
  import Pseudonyms from '../components/Pseudonyms.svelte';
  import SeriesNotes from '../components/SeriesNotes.svelte';
  import SeriesAvatar from '../components/images/SeriesAvatar.svelte';
  import SeriesImages from '../components/images/SeriesImages.svelte';
  import SeriesCharacters from '../components/characters/SeriesCharacters.svelte';
  import SeriesPlaces from '../components/places/SeriesPlaces.svelte';
  import SeriesTimelines from '../components/timelines/SeriesTimelines.svelte';
  import StarRating from '../components/StarRating.svelte';
  import SelectBar from '../components/bulk/SelectBar.svelte';
  import { itemsFor, kindInfo, nameOf, recordOf, seriesRows, type BrowseKind } from '../lib/browse';
  import { STATUS_LABEL } from '../lib/constants';
  import { router } from '../lib/router.svelte';
  import { Selection } from '../lib/selection.svelte';
  import { numberIn, seriesLength } from '../lib/series';
  import { library } from '../lib/store.svelte';
  import type { Author, Item, Series, Status } from '../lib/types';
  import { collator, formatNumber, parseNumber, plural } from '../lib/util';

  let { kind, key }: { kind: BrowseKind; key: string } = $props();

  const info = $derived(kindInfo(kind));
  const name = $derived(nameOf(kind, key));
  const record = $derived(recordOf(kind, key));
  const items = $derived(itemsFor(kind, key));
  const readCount = $derived(items.filter((i) => library.status(i.id) === 'read').length);
  const rated = $derived(items.filter((i) => i.rating));
  const avgRating = $derived(rated.length ? rated.reduce((s, i) => s + i.rating!, 0) / rated.length : undefined);

  // Series: reading order with gaps (by each item's number in this series: it can be in others too).
  const series = $derived(kind === 'series' ? (record as Series | undefined) : undefined);
  const rows = $derived(kind === 'series' ? seriesRows(items, series?.totalCount, (i) => numberIn(i, key)) : []);

  // Series: how long it is. Pages of its books and manga, words of its fics.
  const length = $derived(kind === 'series' ? seriesLength(items) : undefined);
  const paged = $derived(length ? length.pagedBooks + length.pagedManga : 0);
  const pagedWhat = $derived(
    length
      ? [length.pagedBooks ? plural(length.pagedBooks, 'book') : '', length.pagedManga ? `${formatNumber(length.pagedManga)} manga` : '']
          .filter(Boolean)
          .join(' and ')
      : '',
  );
  /** " (2 more have no page count)": the ones the total leaves out. */
  const leftOut = (n: number, what: string) => (n ? ` (${n} more ${n === 1 ? 'has' : 'have'} no ${what})` : '');

  // Everything else: currently reading first, then by series, then title.
  const STATUS_ORDER: Record<Status, number> = { 'currently-reading': 0, 'on-hold': 1, 'want-to-read': 2, read: 3, 'other-edition': 4, dnf: 5 };
  const sorted = $derived(
    [...items].sort(
      (a: Item, b: Item) =>
        STATUS_ORDER[library.status(a.id)] - STATUS_ORDER[library.status(b.id)] ||
        collator.compare(library.name('series', a.seriesId), library.name('series', b.seriesId)) ||
        parseFloat(a.seriesNumber ?? '0') - parseFloat(b.seriesNumber ?? '0') ||
        collator.compare(a.title, b.title),
    ),
  );

  // Fandoms: most common relationships among its fics.
  const topRelationships = $derived.by(() => {
    if (kind !== 'fandoms') return [];
    const m = new Map<string, number>();
    for (const i of items) for (const r of i.fic?.relationships ?? []) m.set(r, (m.get(r) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8);
  });

  // Ticking items to edit them together (in reading order on a series page).
  const selection = new Selection();
  const ordered = $derived(kind === 'series' ? rows.flatMap((r) => (r.item ? [r.item] : [])) : sorted);

  let totalDraft = $state('');
  $effect(() => {
    totalDraft = series?.totalCount?.toString() ?? '';
  });

  async function saveTotal() {
    if (!series) return;
    const n = parseNumber(totalDraft);
    await library.put('series', [{ ...series, totalCount: n && n > 0 ? Math.round(n) : undefined }]);
  }
</script>

<div class="top">
  <button type="button" class="btn ghost small" onclick={() => router.back(`/browse/${kind}`)}>
    <Icon name="back" size={18} /> Back
  </button>
  {#if items.length}
    <button type="button" class="btn small" onclick={() => (selection.on ? selection.stop() : selection.start())}>
      {selection.on ? 'Done' : 'Select'}
    </button>
  {/if}
</div>

{#if kind === 'series' && series?.images?.length}
  <!-- A series with pictures: its main one as its icon. -->
  <div class="titled">
    <SeriesAvatar {series} size={72} />
    <div>
      <p class="kind small muted">{info?.singular}</p>
      <h1>{name || 'Not found'}</h1>
    </div>
  </div>
{:else}
  <p class="kind small muted">{info?.singular}</p>
  <h1>{name || 'Not found'}</h1>
{/if}
{#if kind === 'authors' && (record as Author | undefined)?.altNames?.length}
  <p class="muted alt">Also written as {(record as Author).altNames.join(', ')}</p>
{/if}
<p class="summary muted small">
  {plural(items.length, 'item')} · {readCount} read{avgRating ? ` · average rating ${avgRating.toFixed(1)}` : ''}
  {#if series?.totalCount}· {readCount} of {series.totalCount} in the series read{/if}
</p>
{#if length && (paged || length.noPages || length.countedFics || length.noWords)}
  <p class="length">
    {#if paged}
      <span><strong>{plural(length.pages, 'page')}</strong> in {pagedWhat}<span class="muted">{leftOut(length.noPages, 'page count')}</span></span>
    {:else if length.noPages}
      <span class="muted">No page counts yet</span>
    {/if}
    {#if length.countedFics}
      <span><strong>{plural(length.words, 'word')}</strong> in {plural(length.countedFics, 'fic')}<span class="muted">{leftOut(length.noWords, 'word count')}</span></span>
    {:else if length.noWords}
      <span class="muted">No word counts yet</span>
    {/if}
  </p>
{/if}
<BrowseNav current={kind} />

{#if kind === 'series'}
  <div class="series-total">
    <label for="series-total" class="small">Books in the series</label>
    <input
      id="series-total"
      inputmode="numeric"
      bind:value={totalDraft}
      placeholder="?"
      onchange={saveTotal}
    />
    <span class="small muted">Shows gaps for the ones you don’t have.</span>
  </div>
  {#if series}<SeriesNotes {series} />{/if}
  <ol class="order">
    {#each rows as row, i (row.item?.id ?? `gap-${row.position}-${i}`)}
      <li class:gap={!row.item}>
        <span class="pos">{row.position !== undefined ? `#${row.position}` : '—'}</span>
        {#if row.item && selection.on}
          {@const item = row.item}
          {@const picked = selection.has(item.id)}
          <label class="entry picking" class:picked>
            <input
              type="checkbox"
              class="visually-hidden"
              checked={picked}
              aria-label={[item.title, library.authorNames(item)].filter(Boolean).join(', ')}
              onchange={() => selection.toggle(item.id)}
            />
            <span class="tick" aria-hidden="true">{#if picked}<Icon name="check" size={14} />{/if}</span>
            <Cover {item} width={44} />
            <span class="info">
              <strong>{item.title}</strong>
              <span class="small muted">{library.authorNames(item)}</span>
              <span class="small">{STATUS_LABEL[library.status(item.id)]}</span>
            </span>
          </label>
        {:else if row.item}
          <a class="entry" href="#/item/{row.item.id}">
            <Cover item={row.item} width={44} />
            <span class="info">
              <strong>{row.item.title}</strong>
              <span class="small muted">{library.authorNames(row.item)}</span>
              <span class="small">{STATUS_LABEL[library.status(row.item.id)]}</span>
            </span>
            {#if row.item.rating}<StarRating value={row.item.rating} size={14} />{/if}
          </a>
        {:else}
          <span class="small muted">Not in your library</span>
        {/if}
      </li>
    {/each}
  </ol>
  <SeriesCharacters {items} />
  <SeriesPlaces {items} />
  {#if series}<SeriesTimelines seriesId={series.id} />{/if}
  {#if series}<div class="pictures"><SeriesImages {series} /></div>{/if}
{:else}
  {#if kind === 'authors' && record}<Pseudonyms author={record as Author} />{/if}
  {#if topRelationships.length}
    <div class="chips rel">
      {#each topRelationships as [r, n] (r)}
        <a class="chip" href="#/browse/relationships/{encodeURIComponent(r)}">{r} <span class="muted">{n}</span></a>
      {/each}
    </div>
  {/if}
  {#if items.length}
    <ItemGrid items={sorted} {selection} />
  {:else}
    <p class="empty">Nothing here.</p>
  {/if}
{/if}

<SelectBar {selection} visible={ordered} />

<style>
  .top {
    margin-bottom: 0.5rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }

  .kind {
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-size: 0.75rem;
  }

  h1 {
    margin: 0.1rem 0 0.2rem;
    overflow-wrap: anywhere;
  }

  .titled {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    margin-bottom: 0.3rem;
  }

  .titled > div {
    min-width: 0;
  }

  .alt,
  .summary {
    margin: 0 0 0.3rem;
  }

  .summary {
    margin-bottom: 1rem;
  }

  /* Total length of a series, between the summary and the browse tabs. */
  .length {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem 1.2rem;
    margin: -0.6rem 0 1rem;
    font-size: 0.92rem;
  }

  .series-total {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
    margin-bottom: 1rem;
  }

  .series-total input {
    width: 5rem;
  }

  .order {
    list-style: none;
    margin: 0;
    padding: 0;
    max-width: 760px;
  }

  .order li {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
  }

  .order li.gap {
    min-height: 3rem;
  }

  .pos {
    width: 3rem;
    flex-shrink: 0;
    font-weight: 600;
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }

  .entry {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    flex: 1;
    min-width: 0;
    color: inherit;
    text-decoration: none;
  }

  .entry:hover strong {
    color: var(--accent);
  }

  /* Selecting: a round tick before each book in the reading order. */
  .picking {
    position: relative;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .picking:hover strong {
    color: inherit;
  }

  .tick {
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    border-radius: 50%;
    display: grid;
    place-items: center;
    border: 2px solid var(--text-2);
  }

  .picked .tick {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-contrast);
  }

  .picking:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: var(--radius-sm);
  }

  .info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
    overflow-wrap: anywhere;
  }

  .rel {
    margin-bottom: 1.2rem;
  }

  .pictures {
    max-width: 760px;
    margin-top: 1.8rem;
  }
</style>
