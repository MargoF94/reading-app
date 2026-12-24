<script lang="ts">
  import Cover from '../components/Cover.svelte';
  import GoalsCard from '../components/GoalsCard.svelte';
  import Icon from '../components/Icon.svelte';
  import HomePlanner from '../components/calendar/HomePlanner.svelte';
  import ItemCard from '../components/ItemCard.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import ProgressDialog from '../components/ProgressDialog.svelte';
  import TodayCard from '../components/TodayCard.svelte';
  import TimerButton from '../components/TimerButton.svelte';
  import HomeCustomize from '../components/HomeCustomize.svelte';
  import { homeLayout } from '../lib/home';
  import { nextInSeries, nextLabel, unitOf, type NextInSeries } from '../lib/nextInSeries';
  import { saveDraft } from '../lib/drafts';
  import { router } from '../lib/router.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { reviewWords } from '../lib/review';
  import { formatDuration, timeLeft } from '../lib/readingTime';
  import { percentOf, readableFile } from '../lib/reader';
  import { activeReading, entryLabel, entryPercent, lastFinishDate, latestEntry, unreadChapters } from '../lib/reading';
  import { library } from '../lib/store.svelte';
  import type { Item } from '../lib/types';
  import { formatDate, plural, today } from '../lib/util';

  const byStatus = (s: string) => library.items.filter((i) => library.status(i.id) === s);

  // The sections, in the order chosen in Customize (some maybe hidden).
  const layout = $derived(homeLayout(library.settings.homeSections));
  const shows = (id: string) => layout.some((s) => s.id === id && !s.hidden);
  let customizing = $state(false);

  const reading = $derived(byStatus('currently-reading'));
  // Pinned items have their own section; the rest of what you're reading follows in its own.
  // With Pinned hidden, everything you're reading is in "Currently reading".
  const pinnedShown = $derived(shows('pinned') && library.pinned.length > 0);
  const pinnedIds = $derived(new Set(pinnedShown ? library.pinned.map((i) => i.id) : []));
  const readingRest = $derived(reading.filter((i) => !pinnedIds.has(i.id)));
  // Most recently active first: last progress update, else start date, else when added.
  const lastActivity = (item: Item) => {
    const r = activeReading(library.readings(item.id));
    return latestEntry(r)?.date ?? r?.startDate ?? item.createdAt.slice(0, 10);
  };
  const SHOWN = 6;
  const readingShown = $derived(
    [...readingRest].sort((a, b) => lastActivity(b).localeCompare(lastActivity(a))).slice(0, SHOWN),
  );
  const onHold = $derived(byStatus('on-hold'));
  // Unfinished fics you've paused until the author posts more.
  const waiting = $derived(
    onHold
      .filter((i) => i.fic && !i.fic.complete)
      .sort((a, b) => (b.fic?.updatedDate ?? '').localeCompare(a.fic?.updatedDate ?? '')),
  );
  const updated = $derived(
    [...reading, ...onHold]
      .map((item) => ({ item, n: unreadChapters(item, library.readings(item.id)) }))
      .filter((x) => x.n > 0),
  );
  const recent = $derived(
    library.items
      .filter((i) => library.status(i.id) === 'read')
      .map((i) => ({ item: i, date: lastFinishDate(library.readings(i.id)) ?? '' }))
      .filter((x) => x.date)
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 6),
  );
  const wantCount = $derived(byStatus('want-to-read').length);
  const year = new Date().getFullYear();
  const readThisYear = $derived(
    library.data.readings.filter(
      (r) => !r.deleted && r.outcome === 'finished' && r.finishDate?.startsWith(String(year)) && library.item(r.itemId),
    ),
  );
  const booksThisYear = $derived(readThisYear.filter((r) => library.item(r.itemId)?.type === 'book').length);
  const mangaThisYear = $derived(readThisYear.filter((r) => library.item(r.itemId)?.type === 'manga').length);
  const ficsThisYear = $derived(readThisYear.filter((r) => library.item(r.itemId)?.type === 'fic').length);

  // The book after the last one you finished, in each series you've been reading.
  const nextUp = $derived(
    nextInSeries(library.items, {
      status: (id) => library.status(id),
      finished: (id) => lastFinishDate(library.readings(id)),
      total: (id) => library.data.series.find((s) => s.id === id && !s.deleted)?.totalCount,
    }),
  );
  /** "Nov 28" this year, "Nov 28, 2025" before. */
  const shortDate = (d: string) => formatDate(d).replace(`, ${year}`, '');

  async function startNext(item: Item) {
    await library.setStatus(item, 'currently-reading');
    toasts.show(`Started “${item.title}”.`);
  }

  /** The Add page, filled in with the series, its number and author. */
  function addNext(x: NextInSeries) {
    const series = library.name('series', x.seriesId);
    const draft = saveDraft({
      type: x.type,
      source: series,
      series,
      seriesNumber: x.number,
      authors: x.after.item.authorIds.map((id) => library.name('authors', id)).filter(Boolean),
      language: x.after.item.language,
    });
    router.go(`/add?draft=${draft}`);
  }

  // Word review: shown once words you've reviewed before are due again.
  const wordsDue = $derived(reviewWords(library.vocabulary, today()));
  const wordsAgain = $derived(wordsDue.filter((w) => w.review).length);

  let updating = $state<Item | null>(null);

  function progress(item: Item) {
    const e = latestEntry(activeReading(library.readings(item.id)));
    return { percent: entryPercent(item, e) ?? 0, label: e ? entryLabel(item, e) : 'Not started' };
  }
</script>

<div class="row page-head">
  <h1 class="view-title">Home</h1>
  {#if library.items.length}
    <button type="button" class="btn ghost small" onclick={() => (customizing = true)}>
      <Icon name="sliders" size={18} /> Customize
    </button>
  {/if}
</div>

{#snippet nowCard(item: Item, pinned: boolean)}
  {@const p = progress(item)}
  {@const epub = readableFile(item)}
  {@const left = epub?.position ? timeLeft(library.timeFor(item.id), epub.position.fraction) : undefined}
  <div class="card now">
    <a href="#/item/{item.id}" style="text-decoration:none"><Cover {item} width={72} /></a>
    <div class="now-info">
      <a class="title" href="#/item/{item.id}">{item.title}</a>
      <span class="small muted">{library.authorNames(item)}</span>
      <ProgressBar percent={p.percent} label={p.label} />
      {#if left !== undefined}<span class="small muted">about {formatDuration(left)} left</span>{/if}
      <div class="row now-actions">
        {#if epub}
          <a class="btn small primary" href="#/read/{item.id}/{epub.id}">
            {epub.position?.fraction ? `Continue · ${percentOf(epub.position.fraction)}%` : 'Read'}
          </a>
        {:else}
          <TimerButton {item} />
        {/if}
        <button type="button" class="btn small" onclick={() => (updating = item)}>Update progress</button>
      </div>
    </div>
    <button
      type="button"
      class="btn ghost icon small pin"
      class:on={pinned}
      aria-label={pinned ? `Unpin ${item.title}` : `Pin ${item.title} to the top of Home`}
      title={pinned ? 'Unpin' : 'Pin to the top of Home'}
      onclick={() => library.setPinned(item, !pinned)}><Icon name="pin" filled={pinned} size={18} /></button
    >
  </div>
{/snippet}

{#if library.items.length === 0}
  <div class="card empty">
    <h2>Your library is empty</h2>
    <p>Add your first book, manga or fic to get started.</p>
    <div class="row" style="justify-content:center">
      <a class="btn primary" href="#/add">Add a book</a>
      <a class="btn" href="#/add?type=manga">Add manga</a>
      <a class="btn" href="#/add?type=fic">Add a fic</a>
    </div>
    <p class="small" style="margin-top:1.5rem">
      Using another device already? <a href="#/settings">Connect sync</a> to load your library.
    </p>
  </div>
{:else}
  <div class="blocks">
    {#each layout as section (section.id)}
      {#if section.hidden}
        <!-- hidden in Customize -->
      {:else if section.id === 'pinned'}
        {#if library.pinned.length}
          <section aria-labelledby="pinned-heading">
            <h2 id="pinned-heading" class="pinned-head"><Icon name="pin" filled size={18} /> Pinned</h2>
            <div class="current">
              {#each library.pinned as item (item.id)}{@render nowCard(item, true)}{/each}
            </div>
          </section>
        {/if}
      {:else if section.id === 'today'}
        <TodayCard />
      {:else if section.id === 'releases'}
        <HomePlanner part="releases" />
      {:else if section.id === 'upnext'}
        <HomePlanner part="upnext" />
      {:else if section.id === 'numbers'}
        <div class="stats">
          <div class="stat"><strong>{booksThisYear}</strong><span>{booksThisYear === 1 ? 'book' : 'books'} read in {year}</span></div>
          {#if mangaThisYear}<div class="stat"><strong>{mangaThisYear}</strong><span>manga read in {year}</span></div>{/if}
          <div class="stat"><strong>{ficsThisYear}</strong><span>{ficsThisYear === 1 ? 'fic' : 'fics'} read in {year}</span></div>
          <a class="stat" href="#/library?status=want-to-read"><strong>{wantCount}</strong><span>want to read</span></a>
        </div>
      {:else if section.id === 'goals'}
        <GoalsCard {year} compact />
      {:else if section.id === 'reading'}
        {#if reading.length === 0 || readingRest.length}
          <section>
            <h2>{pinnedShown && reading.length ? 'Also reading' : 'Currently reading'}</h2>
            {#if reading.length === 0}
              <p class="muted">Nothing in progress. <a href="#/library?status=want-to-read">Pick something to read</a>.</p>
            {:else}
              <div class="current">
                {#each readingShown as item (item.id)}{@render nowCard(item, false)}{/each}
              </div>
              {#if readingRest.length > SHOWN}
                <p><a href="#/library?status=currently-reading">See all {reading.length} books you’re reading</a></p>
              {/if}
            {/if}
          </section>
        {/if}
      {:else if section.id === 'nextseries'}
        {#if nextUp.length}
          <section aria-labelledby="next-heading">
            <h2 id="next-heading" class="count-head">Next in your series <span class="small muted">{nextUp.length}</span></h2>
            <div class="next-row">
              {#each nextUp as x (x.seriesId)}
                <div class="card next-card">
                  {#if x.item}
                    <a class="next-cover" href="#/item/{x.item.id}" tabindex="-1" aria-hidden="true"><Cover item={x.item} width={64} /></a>
                  {:else}
                    <span class="next-cover no-cover" aria-hidden="true">#{x.number}</span>
                  {/if}
                  <div class="next-info">
                    <span class="next-series">{library.name('series', x.seriesId)}</span>
                    {#if x.item}
                      <a class="next-title" href="#/item/{x.item.id}">{nextLabel(x)}</a>
                    {:else}
                      <strong class="next-title">{nextLabel(x)}</strong>
                    {/if}
                    <span class="small muted">
                      {x.item ? 'You' : 'Not in your library yet · you'} finished {unitOf(x.type)} {x.after.number}{x.after.date ? ` on ${shortDate(x.after.date)}` : ''}
                    </span>
                    {#if x.item}
                      {@const next = x.item}
                      <button type="button" class="btn small primary" onclick={() => startNext(next)}>Start reading</button>
                    {:else}
                      <button type="button" class="btn small" onclick={() => addNext(x)}>Add it</button>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          </section>
        {/if}
      {:else if section.id === 'review'}
        {#if wordsAgain}
          <section class="card words-due" aria-label="Words to review">
            <span class="words-icon" aria-hidden="true"><Icon name="repeat" size={20} /></span>
            <span class="words-text">
              <strong>{plural(wordsDue.length, 'word')} to review</strong>
              <span class="small muted">
                {wordsAgain === wordsDue.length ? 'Words you’ve saved, due to go over again' : `${wordsAgain} to go over again · ${wordsDue.length - wordsAgain} new`}
              </span>
            </span>
            <a class="btn small primary" href="#/words/review">Review</a>
          </section>
        {/if}
      {:else if section.id === 'chapters'}
        {#if updated.length}
          <section>
            <h2>New chapters</h2>
            <ul class="updates">
              {#each updated as { item, n } (item.id)}
                <li>
                  <a href="#/item/{item.id}">{item.title}</a>
                  <span class="chip accent">+{n} {n === 1 ? 'chapter' : 'chapters'}</span>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {:else if section.id === 'waiting'}
        {#if waiting.length}
          <section>
            <h2>Waiting for updates</h2>
            <ul class="updates">
              {#each waiting as item (item.id)}
                <li>
                  <a href="#/item/{item.id}">{item.title}</a>
                  <span class="small muted">
                    {item.fic?.chaptersAvailable ?? '?'}/{item.fic?.chaptersTotal ?? '?'} ch.{item.fic?.updatedDate
                      ? ` · updated ${formatDate(item.fic.updatedDate)}`
                      : ''}
                  </span>
                  {#if item.fic?.url}<a class="small" href={item.fic.url} target="_blank" rel="noopener noreferrer">Check AO3</a>{/if}
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {:else if section.id === 'onhold'}
        {#if onHold.length}
          <section>
            <h2>On hold</h2>
            <div class="grid">
              {#each onHold as item (item.id)}<ItemCard {item} />{/each}
            </div>
          </section>
        {/if}
      {:else if section.id === 'recent'}
        {#if recent.length}
          <section>
            <h2>Recently finished</h2>
            <div class="grid">
              {#each recent as { item, date } (item.id)}
                <div>
                  <ItemCard {item} />
                  <span class="small muted">{formatDate(date)}</span>
                </div>
              {/each}
            </div>
          </section>
        {/if}
      {/if}
    {/each}
  </div>
{/if}

<HomeCustomize open={customizing} onclose={() => (customizing = false)} />

{#if updating}
  <ProgressDialog item={updating} open={!!updating} onclose={() => (updating = null)} />
{/if}

<style>
  .page-head {
    justify-content: space-between;
    margin-bottom: 0.8rem;
  }

  .page-head h1 {
    margin: 0;
  }

  /* Home's sections, in the chosen order, evenly spaced (ones with nothing to show leave no gap). */
  .blocks {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.6rem;
  }

  .stats {
    display: grid;
    /* One row: three tiles, or four once there's manga. */
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 0.6rem;
  }

  .stat {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.8rem;
    display: flex;
    flex-direction: column;
    color: inherit;
    text-decoration: none;
  }

  .stat strong {
    font-size: 1.6rem;
    font-family: var(--font-serif);
    line-height: 1.1;
  }

  .stat span {
    font-size: 0.8rem;
    color: var(--text-2);
  }

  .current {
    display: grid;
    gap: 0.75rem;
    grid-template-columns: 1fr;
  }

  @media (min-width: 700px) {
    .current {
      grid-template-columns: 1fr 1fr;
    }
  }

  .now {
    display: flex;
    gap: 0.9rem;
    align-items: flex-start;
    position: relative;
  }

  /* Pin / unpin, in the card's top corner. */
  .pin {
    position: absolute;
    top: 0.35rem;
    right: 0.35rem;
    width: 36px;
    min-height: 36px;
    color: var(--text-2);
  }

  .pin.on {
    color: var(--accent);
  }

  .pinned-head {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .count-head {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
  }

  /* Next in your series: cards side by side, scrolling sideways when there are more. */
  .next-row {
    display: flex;
    gap: 0.75rem;
    overflow-x: auto;
    padding-bottom: 0.3rem;
    scroll-snap-type: x mandatory;
  }

  .next-card {
    flex: 0 0 min(270px, 78%);
    scroll-snap-align: start;
    display: flex;
    gap: 0.8rem;
    padding: 0.8rem;
  }

  .next-cover {
    width: 64px;
    flex-shrink: 0;
    text-decoration: none;
  }

  /* A book not in the library: a dashed outline with its number. */
  .no-cover {
    aspect-ratio: 2 / 3;
    border: 2px dashed var(--border);
    border-radius: 4px;
    display: grid;
    place-items: center;
    align-self: flex-start;
    color: var(--text-2);
    font: 700 1.1rem var(--font-serif);
  }

  .next-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .next-series {
    font-size: 0.78rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-2);
    overflow-wrap: anywhere;
  }

  .next-title {
    font-weight: 600;
    color: var(--text);
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  .next-info .btn {
    margin-top: auto;
    align-self: flex-start;
  }

  .next-info .small {
    margin-bottom: 0.5rem;
  }

  .words-due {
    display: flex;
    align-items: center;
    gap: 0.8rem;
  }

  .words-icon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .words-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .now-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .now-info .btn {
    align-self: flex-start;
    margin-top: 0.2rem;
  }

  .title {
    font-weight: 600;
    color: inherit;
    text-decoration: none;
    overflow-wrap: anywhere;
    padding-right: 2rem; /* clear of the pin */
  }

  .updates {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .updates li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .grid {
    display: grid;
    gap: 1rem;
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  }

  @media (min-width: 700px) {
    .grid {
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    }
  }
  .now-actions {
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .now-actions .btn.primary {
    text-decoration: none;
  }
</style>
