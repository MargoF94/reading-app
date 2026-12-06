<script lang="ts">
  import { seriesOf } from '../../lib/series';
  import { library } from '../../lib/store.svelte';
  import { timelinesFor } from '../../lib/timelines';
  import type { Item, TimelineEvent } from '../../lib/types';
  import Icon from '../Icon.svelte';
  import EventForm from '../timelines/EventForm.svelte';
  import TimelineEvents from '../timelines/TimelineEvents.svelte';

  // The book's timeline while reading: its events in order (going to the ones in this book),
  // and adding an event at the spot you're reading.
  let {
    item,
    fileId,
    here,
    ongo,
  }: {
    item: Item;
    fileId: string;
    /** The spot you're reading: where in the EPUB, and its chapter. */
    here: { cfi?: string; where?: string };
    ongo: (cfi: string) => void;
  } = $props();

  const timelines = $derived(timelinesFor(item, library.timelines));
  const series = $derived(seriesOf(item)[0]?.id);

  // The timeline last looked at with this book, when it has more than one.
  const key = () => `reading-app:reader-timeline:${item.id}`;
  function remembered(): string {
    try {
      return localStorage.getItem(key()) ?? '';
    } catch {
      return '';
    }
  }
  let chosenId = $state(remembered());
  const timeline = $derived(timelines.find((t) => t.id === chosenId) ?? timelines[0]);
  function choose(id: string) {
    chosenId = id;
    try {
      localStorage.setItem(key(), id);
    } catch {
      /* not remembered: the first one shows next time */
    }
  }

  let adding = $state(false);
  // Only the events told in this book.
  let thisBook = $state(false);
  const inThisBook = (e: TimelineEvent) => e.itemId === item.id;

  async function start() {
    const t = series
      ? await library.createTimeline(library.name('series', series), { seriesIds: [series] })
      : await library.createTimeline(item.title, { itemIds: [item.id] });
    choose(t.id);
    adding = true;
  }
</script>

{#if !timeline}
  <p class="small muted intro">
    Keep the story’s events in order: when they happen, who’s in them and where. Add them as you read, and come back to any of them
    later.
  </p>
  <button type="button" class="btn primary" onclick={start}>
    <Icon name="timeline" size={18} /> Start a timeline for {series ? library.name('series', series) : 'this book'}
  </button>
{:else}
  <div class="tools">
    {#if timelines.length > 1}
      <label class="visually-hidden" for="rt-which">Timeline</label>
      <select id="rt-which" value={timeline.id} onchange={(e) => choose(e.currentTarget.value)}>
        {#each timelines as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
      </select>
    {:else}
      <strong class="name">{timeline.name}</strong>
    {/if}
    {#if !adding}
      <button type="button" class="btn small primary" onclick={() => (adding = true)}><Icon name="plus" size={16} /> Add an event here</button>
    {/if}
  </div>

  {#if adding}
    <div class="card adding">
      <EventForm {timeline} here={{ itemId: item.id, fileId, cfi: here.cfi, where: here.where }} onclose={() => (adding = false)} />
    </div>
  {/if}

  {#if timeline.events.length}
    {#if timeline.events.some((e) => !inThisBook(e))}
      <label class="check small only">
        <input type="checkbox" bind:checked={thisBook} /> Only events in this book
      </label>
    {/if}
    <TimelineEvents {timeline} show={thisBook ? inThisBook : undefined} reader={{ itemId: item.id, fileId, ongo }} />
  {:else if !adding}
    <p class="small muted">No events yet. Add one at the spot you’re reading: what happens, when, who and where.</p>
  {/if}

  <a class="small all" href="#/timeline/{timeline.id}">Open the whole timeline</a>
{/if}

<style>
  .intro {
    margin: 0.4rem 0 0.8rem;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin: 0.5rem 0 0.7rem;
  }

  .tools select {
    width: auto;
    flex: 1 1 10rem;
    min-width: 0;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .adding {
    margin-bottom: 0.8rem;
  }

  .only {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0 0 0.4rem;
  }

  .all {
    display: inline-block;
    margin-top: 0.6rem;
  }
</style>
