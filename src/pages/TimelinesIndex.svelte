<script lang="ts">
  import BrowseNav from '../components/BrowseNav.svelte';
  import Icon from '../components/Icon.svelte';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import type { Timeline } from '../lib/types';
  import { collator, plural } from '../lib/util';

  // Every timeline, with how many events and what it's for; and a new one.
  let adding = $state(false);
  let fName = $state('');
  let fSeries = $state('');
  let fItem = $state('');
  const series = $derived(library.data.series.filter((s) => !s.deleted).sort((a, b) => collator.compare(a.name, b.name)));
  const items = $derived([...library.items].sort((a, b) => collator.compare(a.title, b.title)));

  // Naming it after the series or book chosen, unless you've typed a name.
  function chose(kind: 'series' | 'item', value: string) {
    if (kind === 'series') fSeries = value;
    else fItem = value;
    if (!fName.trim() && value) fName = kind === 'series' ? library.name('series', value) : (library.item(value)?.title ?? '');
  }

  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (!fName.trim()) return;
    const t = await library.createTimeline(fName, {
      seriesIds: fSeries ? [fSeries] : undefined,
      itemIds: fItem ? [fItem] : undefined,
    });
    adding = false;
    fName = fSeries = fItem = '';
    router.go(`/timeline/${t.id}`);
  }

  function forWhat(t: Timeline): string {
    return [
      ...(t.seriesIds ?? []).map((s) => library.name('series', s)),
      ...(t.itemIds ?? []).map((i) => library.item(i)?.title ?? ''),
    ]
      .filter(Boolean)
      .join(', ');
  }
</script>

<h1 class="view-title">Library</h1>
<BrowseNav current="timelines" />

<div class="tools">
  <button type="button" class="btn" aria-expanded={adding} onclick={() => (adding = !adding)}><Icon name="plus" size={18} /> New timeline</button>
</div>

{#if adding}
  <form class="card add-form" onsubmit={add}>
    <div class="grid-2">
      <label class="field">
        <span>For a series <span class="muted">(optional)</span></span>
        <select value={fSeries} onchange={(e) => chose('series', e.currentTarget.value)}>
          <option value="">—</option>
          {#each series as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>Or a book <span class="muted">(optional)</span></span>
        <select value={fItem} onchange={(e) => chose('item', e.currentTarget.value)}>
          <option value="">—</option>
          {#each items as i (i.id)}<option value={i.id}>{i.title}</option>{/each}
        </select>
      </label>
    </div>
    <label class="field">
      <span>Name</span>
      <input bind:value={fName} required autocomplete="off" placeholder="e.g. The War of the Two Keeps" />
    </label>
    <div class="row buttons">
      <button type="submit" class="btn primary">Create</button>
      <button type="button" class="btn ghost" onclick={() => (adding = false)}>Cancel</button>
    </div>
  </form>
{/if}

{#if library.timelines.length === 0}
  {#if !adding}
    <div class="empty">
      <p>No timelines yet.</p>
      <p class="small">
        A timeline keeps a story’s events in order: when they happen, who’s in them and where. Make one for a series or a book, and
        open it while you read.
      </p>
    </div>
  {/if}
{:else}
  <ul class="list">
    {#each library.timelines as t (t.id)}
      {@const what = forWhat(t)}
      <li>
        <a href="#/timeline/{t.id}">
          <span class="ticon" aria-hidden="true"><Icon name="timeline" size={20} /></span>
          <span class="body">
            <strong>{t.name}</strong>
            <span class="small muted">{plural(t.events.length, 'event')}{what ? ` · ${what}` : ''}</span>
          </span>
        </a>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .tools {
    display: flex;
    gap: 0.5rem;
    margin: 0.6rem 0 0.6rem;
  }

  .add-form {
    display: grid;
    gap: 0.7rem;
    max-width: 760px;
    margin-bottom: 0.6rem;
  }

  .buttons {
    gap: 0.5rem;
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    max-width: 760px;
  }

  .list a {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.6rem 0;
    border-bottom: 1px solid var(--border);
    color: var(--text);
    text-decoration: none;
  }

  .ticon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    border-radius: 10px;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .body {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
