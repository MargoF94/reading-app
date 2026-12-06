<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import EventForm from '../components/timelines/EventForm.svelte';
  import TimelineEvents from '../components/timelines/TimelineEvents.svelte';
  import { placesWithin } from '../lib/places';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Character, Item, Place, TimelineEvent } from '../lib/types';
  import { collator, plural } from '../lib/util';

  // A timeline: its events in order, with who and where, and the series and books it's for.
  let { id }: { id: string } = $props();

  const timeline = $derived(library.timeline(id));
  const highlight = $derived(router.route.query.get('event') ?? undefined);
  const events = $derived(timeline?.events ?? []);

  // Showing only someone's events, or a place's (and the places in it).
  let filter = $state('');
  const people = $derived(
    [...new Set(events.flatMap((e) => e.characterIds ?? []))]
      .map((cid) => library.character(cid))
      .filter((c): c is Character => !!c)
      .sort((a, b) => collator.compare(a.name, b.name)),
  );
  const spots = $derived(
    [...new Set(events.flatMap((e) => e.placeIds ?? []))]
      .map((pid) => library.place(pid))
      .filter((p): p is Place => !!p)
      .sort((a, b) => collator.compare(a.name, b.name)),
  );
  const show = $derived.by((): ((e: TimelineEvent) => boolean) | undefined => {
    if (!filter) return undefined;
    const key = filter.slice(2);
    if (filter.startsWith('c:')) return (e) => !!e.characterIds?.includes(key);
    const within = placesWithin(key, library.places);
    return (e) => !!e.placeIds?.some((p) => within.has(p));
  });
  const shownCount = $derived(show ? events.filter(show).length : events.length);

  let adding = $state(false);
  let reorder = $state(false);

  // The timeline itself: name, description, and the series and books it's for.
  let editing = $state(false);
  let fName = $state('');
  let fDesc = $state('');
  let fSeries = $state<string[]>([]);
  let fItems = $state<string[]>([]);
  const seriesChoices = $derived(library.data.series.filter((s) => !s.deleted && !fSeries.includes(s.id)).sort((a, b) => collator.compare(a.name, b.name)));
  const itemChoices = $derived(library.items.filter((i) => !fItems.includes(i.id)).sort((a, b) => collator.compare(a.title, b.title)));
  const linkedSeries = $derived((timeline?.seriesIds ?? []).filter((s) => library.name('series', s)));
  const linkedItems = $derived((timeline?.itemIds ?? []).map((i) => library.item(i)).filter((i): i is Item => !!i));

  function startEdit() {
    if (!timeline) return;
    fName = timeline.name;
    fDesc = timeline.description ?? '';
    fSeries = [...(timeline.seriesIds ?? [])];
    fItems = [...(timeline.itemIds ?? [])];
    editing = true;
  }

  async function saveEdit(e: SubmitEvent) {
    e.preventDefault();
    if (!timeline || !fName.trim()) return;
    const fresh = library.timeline(timeline.id) ?? timeline;
    await library.saveTimeline({
      ...fresh,
      name: fName.trim(),
      description: fDesc.trim() || undefined,
      seriesIds: fSeries.length ? fSeries : undefined,
      itemIds: fItems.length ? fItems : undefined,
    });
    editing = false;
  }

  async function remove() {
    if (!timeline || !confirm(`Delete the timeline “${timeline.name}” and its ${plural(timeline.events.length, 'event')}?`)) return;
    await library.deleteTimeline(timeline);
    toasts.show('Timeline deleted.');
    router.back('/browse/timelines');
  }
</script>

{#if !timeline}
  <div class="empty">
    <h1>Not found</h1>
    <p>This timeline was deleted. <a href="#/browse/timelines">All timelines</a></p>
  </div>
{:else}
  <div class="top row">
    <button type="button" class="btn ghost small" onclick={() => router.back('/browse/timelines')}><Icon name="back" size={18} /> Back</button>
    {#if !editing}<button type="button" class="btn small" onclick={startEdit}><Icon name="edit" size={16} /> Edit</button>{/if}
  </div>

  {#if editing}
    <form class="card stack edit" onsubmit={saveEdit}>
      <label class="field"><span>Name</span><input bind:value={fName} required autocomplete="off" /></label>
      <label class="field"><span>Description <span class="muted">(optional)</span></span><textarea bind:value={fDesc} rows="2"></textarea></label>
      <div class="field">
        <span>For these series</span>
        <div class="chips">
          {#each fSeries as s (s)}
            <span class="chip">
              {library.name('series', s)}
              <button type="button" class="x" aria-label="Not for {library.name('series', s)}" onclick={() => (fSeries = fSeries.filter((x) => x !== s))}>
                <Icon name="close" size={13} />
              </button>
            </span>
          {/each}
        </div>
        <select aria-label="Add a series" value="" onchange={(e) => { if (e.currentTarget.value) fSeries = [...fSeries, e.currentTarget.value]; e.currentTarget.value = ''; }}>
          <option value="">Add a series…</option>
          {#each seriesChoices as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
        </select>
      </div>
      <div class="field">
        <span>And these books</span>
        <div class="chips">
          {#each fItems as i (i)}
            <span class="chip">
              {library.item(i)?.title ?? 'A deleted book'}
              <button type="button" class="x" aria-label="Not for {library.item(i)?.title ?? 'this book'}" onclick={() => (fItems = fItems.filter((x) => x !== i))}>
                <Icon name="close" size={13} />
              </button>
            </span>
          {/each}
        </div>
        <select aria-label="Add a book" value="" onchange={(e) => { if (e.currentTarget.value) fItems = [...fItems, e.currentTarget.value]; e.currentTarget.value = ''; }}>
          <option value="">Add a book…</option>
          {#each itemChoices as i (i.id)}<option value={i.id}>{i.title}</option>{/each}
        </select>
        <span class="small muted">The timeline shows on their pages, and in the reader while you read them.</span>
      </div>
      <div class="row buttons">
        <button type="submit" class="btn primary">Save</button>
        <button type="button" class="btn ghost" onclick={() => (editing = false)}>Cancel</button>
        <button type="button" class="btn ghost danger" onclick={remove}>Delete timeline</button>
      </div>
    </form>
  {:else}
    <p class="kind small muted">Timeline</p>
    <h1>{timeline.name}</h1>
    {#if timeline.description}<p class="desc">{timeline.description}</p>{/if}
    {#if linkedSeries.length || linkedItems.length}
      <p class="for small">
        <span class="muted">For</span>
        {#each linkedSeries as s (s)}<a class="chip" href="#/browse/series/{s}">{library.name('series', s)}</a>{/each}
        {#each linkedItems as i (i.id)}<a class="chip" href="#/item/{i.id}">{i.title}</a>{/each}
      </p>
    {/if}
  {/if}

  <div class="toolbar">
    <button type="button" class="btn primary" onclick={() => (adding = true)}><Icon name="plus" size={18} /> Add an event</button>
    {#if events.length > 1}
      <button type="button" class="btn" class:on={reorder} aria-pressed={reorder} onclick={() => (reorder = !reorder)}>
        {reorder ? 'Done' : 'Reorder'}
      </button>
    {/if}
    {#if people.length || spots.length}
      <label class="visually-hidden" for="tl-filter">Show</label>
      <select id="tl-filter" bind:value={filter}>
        <option value="">Everyone, everywhere</option>
        {#if people.length}
          <optgroup label="Only with">
            {#each people as c (c.id)}<option value="c:{c.id}">{c.name}</option>{/each}
          </optgroup>
        {/if}
        {#if spots.length}
          <optgroup label="Only at">
            {#each spots as p (p.id)}<option value="p:{p.id}">{p.name}</option>{/each}
          </optgroup>
        {/if}
      </select>
    {/if}
  </div>

  {#if adding}
    <div class="card adding">
      <EventForm {timeline} onclose={() => (adding = false)} />
    </div>
  {/if}

  {#if !events.length && !adding}
    <div class="empty">
      <p>No events yet.</p>
      <p class="small">Add the first: what happens, when, who’s in it and where. You can add events while reading, too.</p>
    </div>
  {:else if show && !shownCount}
    <p class="muted">No events with them yet.</p>
  {/if}

  <div class="line"><TimelineEvents {timeline} {show} {reorder} {highlight} /></div>
{/if}

<style>
  .top {
    justify-content: space-between;
    margin-bottom: 0.6rem;
  }

  .kind {
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-size: 0.75rem;
  }

  h1 {
    margin: 0.1rem 0 0.3rem;
    overflow-wrap: anywhere;
  }

  .desc {
    margin: 0 0 0.4rem;
    color: var(--text-2);
    white-space: pre-wrap;
    max-width: 640px;
  }

  .for {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    margin: 0.2rem 0 0;
  }

  .edit {
    gap: 0.75rem;
    max-width: 640px;
  }

  .edit select {
    margin-top: 0.3rem;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .chip .x {
    display: inline-flex;
    border: none;
    background: none;
    padding: 0;
    color: var(--text-2);
    cursor: pointer;
  }

  .buttons {
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .danger {
    color: var(--danger);
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 1rem 0 0.8rem;
    max-width: 760px;
  }

  .toolbar select {
    width: auto;
    flex: 1 1 12rem;
  }

  .toolbar .on {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .adding {
    max-width: 760px;
    margin-bottom: 0.8rem;
  }

  .line {
    max-width: 760px;
  }
</style>
