<script lang="ts">
  import Cover from '../components/Cover.svelte';
  import CoverDialog from '../components/CoverDialog.svelte';
  import Editions from '../components/Editions.svelte';
  import ItemLists from '../components/ItemLists.svelte';
  import Songs from '../components/Songs.svelte';
  import ItemWords from '../components/vocab/ItemWords.svelte';
  import ItemQuotes from '../components/quotes/ItemQuotes.svelte';
  import ItemSchedule from '../components/calendar/ItemSchedule.svelte';
  import ItemFiles from '../components/ItemFiles.svelte';
  import ReadButton from '../components/reader/ReadButton.svelte';
  import KindleStatus from '../components/KindleStatus.svelte';
  import ItemTime from '../components/ItemTime.svelte';
  import ItemImages from '../components/images/ItemImages.svelte';
  import ItemCharacters from '../components/characters/ItemCharacters.svelte';
  import ItemPlaces from '../components/places/ItemPlaces.svelte';
  import ItemTimelines from '../components/timelines/ItemTimelines.svelte';
  import CharacterAvatar from '../components/characters/CharacterAvatar.svelte';
  import { characterForTag, characterHref, tagName } from '../lib/characters';
  import { deleteItemFile } from '../lib/itemFiles';
  import { sync } from '../lib/sync.svelte';
  import ReadingDates from '../components/ReadingDates.svelte';
  import Icon from '../components/Icon.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import ProgressDialog from '../components/ProgressDialog.svelte';
  import ReadingHistory from '../components/ReadingHistory.svelte';
  import StarRating from '../components/StarRating.svelte';
  import StatusMenu from '../components/StatusMenu.svelte';
  import { AO3_RATINGS, CURRENCIES, FORMAT_LABEL, LANGUAGE_NAME, PURCHASE_SOURCES } from '../lib/constants';
  import { siteOf, SITE_NAME } from '../lib/fics';
  import { renderMarkdown } from '../lib/markdown';
  import { convert } from '../lib/fx';
  import { coverColour, pageTint, styleOf, type PageTint } from '../lib/coverColour';
  import { coverSrc } from '../lib/covers';
  import { activeReading, entryLabel, entryPercent, formatMinutes, latestEntry, unreadChapters } from '../lib/reading';
  import { router } from '../lib/router.svelte';
  import { seriesOf } from '../lib/series';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Currency } from '../lib/types';
  import { isBookLike } from '../lib/types';
  import { formatDate, formatMoney, formatNumber } from '../lib/util';

  let { id }: { id: string } = $props();

  const item = $derived(library.item(id));
  const status = $derived(library.status(id));
  const active = $derived(activeReading(library.readings(id)));
  const last = $derived(latestEntry(active));

  const descLong = $derived((item?.description?.length ?? 0) > 450);

  let showProgress = $state(false);
  let showCover = $state(false);

  // The page in its cover's colour: a soft wash at the top, links and buttons in a shade of it.
  const coverUrl = $derived(item?.coverUrl);
  const tintOn = $derived(library.settings.coverTint !== false);
  let tint = $state<PageTint | null>(null);
  $effect(() => {
    const url = coverUrl;
    tint = null;
    if (!url || !tintOn) return;
    let cancelled = false;
    coverColour(url, coverSrc).then((c) => {
      if (!cancelled && c) tint = pageTint(c);
    });
    return () => {
      cancelled = true;
    };
  });
  const ficKind: Record<string, string> = {
    Fandoms: 'fandoms',
    Relationships: 'relationships',
    Characters: 'characters',
    'Additional tags': 'fictags',
  };
  let descOpen = $state(false);
  let spoilerShown = $state(false);

  async function rate(v: number | undefined) {
    if (item) await library.saveItem({ ...item, rating: v });
  }

  /** Pinned items sit at the very top of Home, for quick access. */
  async function togglePin() {
    if (!item) return;
    const pin = !item.pinnedAt;
    await library.setPinned(item, pin);
    toasts.show(pin ? 'Pinned to the top of Home.' : 'Unpinned from Home.');
  }

  async function remove() {
    const files = item?.files ?? [];
    const also = files.length ? ` and its ${files.length === 1 ? 'file' : `${files.length} files`} in your repository` : '';
    if (!item || !confirm(`Delete “${item.title}”, its reading history${also}?`)) return;
    const cfg = sync.config;
    if (cfg && files.length) {
      const results = await Promise.allSettled(files.map((f) => deleteItemFile(cfg, item!, f)));
      if (results.some((r) => r.status === 'rejected')) toasts.show('Some files couldn’t be deleted from the repository.', 'error');
    }
    await library.deleteItem(item);
    toasts.show('Deleted.');
    router.go('/library', true);
  }

  /** Every series the item is in (a book can be in more than one), the main one first. */
  const itemSeries = $derived(item ? seriesOf(item).filter((s) => library.name('series', s.id)) : []);

  const displayCurrency = $derived(library.settings.displayCurrency);
  const newChapters = $derived(item ? unreadChapters(item, library.readings(item.id)) : 0);

  /** "¥1,540 ≈ $10.46" when the purchase was in the other currency and the rate is known. */
  function priceLabel(price: number, currency: Currency, fx: Parameters<typeof convert>[3]): string {
    const base = formatMoney(price, currency);
    if (currency === displayCurrency) return base;
    const v = convert(price, currency, displayCurrency, fx);
    return v === undefined ? base : `${base} ≈ ${formatMoney(v, displayCurrency)}`;
  }

  const spent = $derived.by(() => {
    const priced = (item?.book?.purchases ?? []).filter((p) => p.price);
    if (priced.length < 2) return '';
    const converted = priced.map((p) => convert(p.price!, p.currency, displayCurrency, p.fx));
    if (converted.every((v) => v !== undefined)) {
      return formatMoney(converted.reduce((a, b) => a! + b!, 0)!, displayCurrency);
    }
    const totals = new Map<Currency, number>();
    for (const p of priced) totals.set(p.currency, (totals.get(p.currency) ?? 0) + p.price!);
    return [...totals].map(([c, v]) => formatMoney(v, c)).join(' + ');
  });

  const details = $derived.by(() => {
    if (!item) return [];
    const rows: [string, string, string?][] = [];
    const b = item.book;
    const f = item.fic;
    if (item.type === 'manga') rows.push(['Type', 'Manga']);
    if (b?.format) rows.push(['Format', FORMAT_LABEL[b.format]]);
    if (b?.pageCount) rows.push(['Pages', formatNumber(b.pageCount)]);
    if (b?.durationMinutes) rows.push(['Length', formatMinutes(b.durationMinutes)]);
    if (b?.narrator) rows.push(['Narrator', b.narrator]);
    if (b?.publisherId) rows.push(['Publisher', library.name('publishers', b.publisherId), `#/browse/publishers/${b.publisherId}`]);
    if (b?.publicationDate) rows.push(['Published', formatDate(b.publicationDate)]);
    if (b?.originalPublicationYear && String(b.originalPublicationYear) !== b.publicationDate?.slice(0, 4))
      rows.push(['First published', String(b.originalPublicationYear)]);
    if (b?.isbn13 || b?.isbn10) rows.push(['ISBN', [b.isbn13, b.isbn10].filter(Boolean).join(' / ')]);
    if (item.language) rows.push(['Language', LANGUAGE_NAME[item.language] ?? item.language]);
    if (item.originalLanguage && item.originalLanguage !== item.language)
      rows.push(['Original language', LANGUAGE_NAME[item.originalLanguage] ?? item.originalLanguage]);
    if (f) {
      if (f.rating) rows.push(['Content rating', AO3_RATINGS.find((r) => r.value === f.rating)?.label ?? '']);
      if (f.chaptersAvailable !== undefined || f.chaptersTotal !== undefined)
        rows.push(['Chapters', `${f.chaptersAvailable ?? '?'}/${f.chaptersTotal ?? '?'}`]);
      rows.push(['Status', f.complete ? 'Complete' : 'Work in progress']);
      if (f.publishedDate) rows.push(['Published', formatDate(f.publishedDate)]);
      if (f.updatedDate) rows.push(['Updated', formatDate(f.updatedDate)]);
      if (f.completedDate) rows.push(['Completed', formatDate(f.completedDate)]);
    }
    if (item.wordCount) rows.push(['Words', formatNumber(item.wordCount) + (item.wordCountEstimated ? ' (estimate)' : '')]);
    return rows;
  });

  const ficTagGroups = $derived(
    item?.fic
      ? ([
          ['Archive warnings', item.fic.warnings],
          ['Categories', item.fic.categories],
          ['Fandoms', item.fic.fandoms],
          ['Relationships', item.fic.relationships],
          ['Characters', item.fic.characters],
          ['Additional tags', item.fic.additionalTags],
        ] as [string, string[]][]).filter(([, v]) => v.length)
      : [],
  );
</script>

{#if !item}
  <div class="empty">
    <h1>Not found</h1>
    <p>This item was deleted or never existed. <a href="#/library">Back to library</a></p>
  </div>
{:else}
  <div class="item-page" class:tinted={tint?.vivid} style={tint ? styleOf(tint.vars) : undefined}>
    {#if tint}<div class="wash" aria-hidden="true"></div>{/if}
    <div class="top">
      <button type="button" class="btn ghost small" onclick={() => router.back('/library')}>
        <Icon name="back" size={18} /> Back
      </button>
      <div class="row">
        <a class="btn small" href="#/item/{item.id}/edit"><Icon name="edit" size={16} /> Edit</a>
        <button type="button" class="btn small danger" onclick={remove}><Icon name="trash" size={16} /> Delete</button>
      </div>
    </div>

    <div class="hero">
      <div class="cover-col">
        <button type="button" class="cover-btn" onclick={() => (showCover = true)} aria-label="Change cover">
          <Cover {item} width="var(--hero-cover)" />
          <span class="cover-hint"><Icon name="edit" size={14} /> Change cover</span>
        </button>
        <ReadButton {item} />
        <KindleStatus {item} />
      </div>
      <div class="main-col">
        <h1>{item.title}</h1>
        {#if item.originalTitle || item.titleReading}
          <p class="muted alt">{[item.originalTitle, item.titleReading].filter(Boolean).join(' · ')}</p>
        {/if}
        <p class="by">
          by
          {#each item.authorIds as aid, i (aid)}{#if i > 0},
            {/if}<a href="#/browse/authors/{aid}">{library.name('authors', aid)}</a>{:else}Unknown author{/each}
        </p>
        {#if itemSeries.length}
          <p class="small series">
            {#each itemSeries as s, i (s.id)}{#if i > 0}<span class="muted" aria-hidden="true">{' · '}</span>{/if}<a
                href="#/browse/series/{s.id}">{library.name('series', s.id)}{s.number ? ` #${s.number}` : ''}</a
              >{/each}
          </p>
        {/if}

        <div class="actions">
          <StatusMenu {item} />
          {#if status === 'currently-reading' || status === 'on-hold'}
            <button type="button" class="btn" onclick={() => (showProgress = true)}>Update progress</button>
          {/if}
          <button type="button" class="btn" class:pinned={!!item.pinnedAt} onclick={togglePin}>
            <Icon name="pin" filled={!!item.pinnedAt} size={18} />
            {item.pinnedAt ? 'Unpin from Home' : 'Pin to Home'}
          </button>
        </div>

        {#if item.fic && !item.fic.complete}
          <div class="wip small">
            <span>
              Work in progress · {item.fic.chaptersAvailable ?? '?'}/{item.fic.chaptersTotal ?? '?'} chapters{item.fic.updatedDate
                ? ` · updated on ${SITE_NAME[siteOf(item)]} ${formatDate(item.fic.updatedDate)}`
                : ''}{item.fic.statsDate ? ` · checked ${formatDate(item.fic.statsDate)}` : ''}
            </span>
            {#if item.fic.url}
              <a href={item.fic.url} target="_blank" rel="noopener noreferrer">Check {SITE_NAME[siteOf(item)]} for new chapters <Icon name="external" size={13} /></a>
              <span class="muted">
                {siteOf(item) === 'wattpad'
                  ? 'Then add its newer EPUB under Files to update this fic.'
                  : 'Then click the AO3 bookmarklet there, or import its EPUB, to update this fic.'}
              </span>
            {/if}
          </div>
        {/if}
        {#if newChapters}
          <p class="new-chapters">{newChapters} new {newChapters === 1 ? 'chapter' : 'chapters'} since your last update</p>
        {/if}
        {#if status === 'currently-reading' || status === 'on-hold'}
          <div class="progress">
            <ProgressBar
              percent={entryPercent(item, last) ?? 0}
              label={last ? `${entryLabel(item, last)} · ${formatDate(last.date)}` : 'No progress yet'}
            />
          </div>
        {/if}

        <div class="dates-row"><ReadingDates {item} /></div>

        <div class="rating">
          <span class="label">My rating</span>
          <StarRating value={item.rating} onchange={rate} size={28} />
        </div>

        {#if item.genreIds.length || item.tagIds.length}
          <div class="chips">
            {#each item.genreIds as g (g)}<a class="chip accent" href="#/browse/genres/{g}">{library.name('genres', g)}</a>{/each}
            {#each item.tagIds as t (t)}<a class="chip" href="#/browse/tags/{t}">#{library.name('tags', t)}</a>{/each}
          </div>
        {/if}

        {#if isBookLike(item.type)}<ItemCharacters {item} />{/if}
        <ItemPlaces {item} />
        <ItemTimelines {item} />

        {#if item.fic?.url}
          <p><a href={item.fic.url} target="_blank" rel="noopener noreferrer">Open on {SITE_NAME[siteOf(item)]} <Icon name="external" size={14} /></a></p>
        {/if}
        {#if item.book?.goodreadsUrl}
          <p><a href={item.book.goodreadsUrl} target="_blank" rel="noopener noreferrer">Open on Goodreads <Icon name="external" size={14} /></a></p>
        {/if}
      </div>
    </div>

    <div class="columns">
      <div class="stack">
        {#if item.description}
          <section>
            <h2>{item.type === 'fic' ? 'Summary' : 'Description'}</h2>
            <div class="desc prose" class:clamped={descLong && !descOpen}>
              {@html renderMarkdown(item.description)}
            </div>
            {#if descLong}
              <button type="button" class="btn ghost small" onclick={() => (descOpen = !descOpen)}>
                {descOpen ? 'Show less' : 'Show more'}
              </button>
            {/if}
          </section>
        {/if}

        <section>
          <div class="row" style="justify-content:space-between">
            <h2 style="margin:0">My review</h2>
            <a class="btn ghost small" href="#/item/{item.id}/edit?focus=review">{item.review ? 'Edit' : 'Write a review'}</a>
          </div>
          {#if item.review}
            {#if item.reviewSpoiler && !spoilerShown}
              <div class="spoiler-cover card">
                <p>This review contains spoilers.</p>
                <button type="button" class="btn small" onclick={() => (spoilerShown = true)}>Show review</button>
              </div>
            {:else}
              <div class="prose review">{@html renderMarkdown(item.review)}</div>
            {/if}
          {:else}
            <p class="muted small">No review yet.</p>
          {/if}
        </section>

        <ReadingHistory {item} />

        <ItemTime {item} />

        <ItemSchedule {item} />

        <ItemFiles {item} />

        <Editions {item} />

        <ItemLists {item} />

        <ItemImages {item} />

        <Songs {item} />

        <ItemQuotes {item} />

        <ItemWords {item} />

        {#if item.notes}
          <section>
            <h2>Notes</h2>
            <div class="prose">{@html renderMarkdown(item.notes)}</div>
          </section>
        {/if}
      </div>

      <aside class="stack">
        {#if details.length}
          <section class="card">
            <h2>Details</h2>
            <dl>
              {#each details as [k, v, href] (k)}
                <dt>{k}</dt>
                <dd>{#if href}<a href={href}>{v}</a>{:else}{v}{/if}</dd>
              {/each}
            </dl>
          </section>
        {/if}

        {#if ficTagGroups.length}
          <section class="card">
            <h2>Tags</h2>
            {#each ficTagGroups as [label, values] (label)}
              <div class="tag-group">
                <span class="label">{label}</span>
                <div class="chips">
                  {#each values as v (v)}
                    {#if label === 'Characters'}
                      {@const c = characterForTag(library.characters, v)}
                      <a class="chip char-chip" href={characterHref(c, v)} title={v}>
                        {#if c}<CharacterAvatar character={c} name={c.name} size={20} />{/if}
                        {c?.name ?? tagName(v)}
                      </a>
                    {:else if ficKind[label]}
                      <a class="chip" href="#/browse/{ficKind[label]}/{encodeURIComponent(v)}">{v}</a>
                    {:else}<span class="chip">{v}</span>{/if}
                  {/each}
                </div>
              </div>
            {/each}
          </section>
        {/if}

        {#if item.book?.purchases.length}
          <section class="card">
            <h2>Purchases</h2>
            <ul class="purchases">
              {#each item.book.purchases as p (p.id)}
                <li>
                  <strong>{p.price !== undefined ? priceLabel(p.price, p.currency, p.fx) : PURCHASE_SOURCES.find((s) => s.value === p.source)?.label}</strong>
                  <span class="small muted">
                    {[p.price !== undefined && p.source !== 'bought' ? PURCHASE_SOURCES.find((s) => s.value === p.source)?.label : '', p.store, formatDate(p.date)].filter(Boolean).join(' · ')}
                  </span>
                </li>
              {/each}
            </ul>
            {#if spent}<p class="small">Total: <strong>{spent}</strong></p>{/if}
          </section>
        {/if}
      </aside>
    </div>

    <CoverDialog {item} open={showCover} onclose={() => (showCover = false)} />

    {#if showProgress}
      <ProgressDialog {item} open={showProgress} onclose={() => (showProgress = false)} />
    {/if}
  </div>
{/if}

<style>
  /* The cover's colour (lib/coverColour.ts gives light and dark versions; the theme picks). */
  .item-page {
    --wash-top: var(--wash-top-l);
    --wash-middle: var(--wash-middle-l);
  }

  .item-page.tinted {
    --accent: var(--cover-accent-l);
    --accent-soft: var(--cover-accent-soft-l);
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .item-page {
      --wash-top: var(--wash-top-d);
      --wash-middle: var(--wash-middle-d);
    }

    :global(:root:not([data-theme='light'])) .item-page.tinted {
      --accent: var(--cover-accent-d);
      --accent-soft: var(--cover-accent-soft-d);
    }
  }

  :global(:root[data-theme='dark']) .item-page {
    --wash-top: var(--wash-top-d);
    --wash-middle: var(--wash-middle-d);
  }

  :global(:root[data-theme='dark']) .item-page.tinted {
    --accent: var(--cover-accent-d);
    --accent-soft: var(--cover-accent-soft-d);
  }

  /* Behind everything, across the top of the page (the first screen), scrolling with it. */
  .wash {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 100vh;
    z-index: -1;
    pointer-events: none;
    background: linear-gradient(to bottom, var(--wash-top) 0, var(--wash-middle) 55%, transparent 100%);
    animation: wash-in 0.6s ease-out;
  }

  @keyframes wash-in {
    from {
      opacity: 0;
    }
  }

  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  .hero {
    /* Phones: a large cover; wider screens put it beside the details. */
    --hero-cover: min(86vw, 340px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.25rem;
    text-align: center;
  }

  .main-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
    width: 100%;
  }

  .main-col h1 {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .alt,
  .by {
    margin: 0;
  }

  .actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    justify-content: center;
    margin: 0.6rem 0 0.3rem;
  }

  .actions .pinned {
    color: var(--accent);
  }

  .progress {
    width: 100%;
    max-width: 360px;
  }

  .cover-col {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    width: var(--hero-cover);
    max-width: 100%;
  }

  .cover-btn {
    position: relative;
    padding: 0;
    border: none;
    background: none;
    display: block;
    border-radius: 4px;
  }

  /* In a corner, clear of the writing on the cover. */
  .cover-hint {
    position: absolute;
    right: 8px;
    top: 8px;
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    white-space: nowrap;
    font-size: 0.75rem;
    padding: 0.2em 0.6em;
    border-radius: 999px;
    background: rgb(15 18 21 / 0.72);
    color: #eef1f3;
    opacity: 0.9;
  }

  .cover-btn:hover .cover-hint,
  .cover-btn:focus-visible .cover-hint {
    opacity: 1;
    background: rgb(15 18 21 / 0.88);
  }

  .dates-row {
    width: 100%;
    margin-top: 0.2rem;
  }

  .by a {
    color: inherit;
  }

  .wip {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 0.5rem 0.7rem;
    margin: 0.3rem 0;
    max-width: 440px;
  }

  .new-chapters {
    color: var(--accent);
    font-weight: 600;
    font-size: 0.9rem;
  }

  .char-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .rating {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-top: 0.3rem;
  }

  .main-col .chips {
    justify-content: center;
    margin-top: 0.4rem;
  }

  .main-col p {
    margin: 0.2rem 0;
  }

  @media (min-width: 700px) {
    .hero {
      --hero-cover: 180px;
      flex-direction: row;
      align-items: flex-start;
      text-align: left;
      gap: 2rem;
    }

    .main-col,
    .rating {
      align-items: flex-start;
    }

    .actions,
    .main-col .chips {
      justify-content: flex-start;
    }
  }

  /* minmax(0, …): something wide inside can't make the column (and the page) wider than the screen. */
  .columns {
    display: grid;
    gap: 1.5rem;
    margin-top: 2rem;
    grid-template-columns: minmax(0, 1fr);
  }

  @media (min-width: 900px) {
    .columns {
      grid-template-columns: minmax(0, 1fr) 320px;
      align-items: start;
    }
  }

  .desc.clamped {
    max-height: 9.5em;
    overflow: hidden;
    mask-image: linear-gradient(to bottom, #000 60%, transparent);
  }

  .spoiler-cover {
    text-align: center;
  }

  .spoiler-cover p {
    margin: 0 0 0.5rem;
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.35rem 1rem;
    margin: 0;
  }

  dt {
    color: var(--text-2);
    font-size: 0.9rem;
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .tag-group + .tag-group {
    margin-top: 0.75rem;
  }

  .tag-group .label {
    display: block;
    margin-bottom: 0.25rem;
  }

  .purchases {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .purchases li {
    display: flex;
    flex-direction: column;
  }
</style>
