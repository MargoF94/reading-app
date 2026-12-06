<script lang="ts">
  import { router } from '../../lib/router.svelte';
  import { seriesOf } from '../../lib/series';
  import { library } from '../../lib/store.svelte';
  import { timelinesFor } from '../../lib/timelines';
  import type { Item } from '../../lib/types';
  import { plural } from '../../lib/util';
  import Icon from '../Icon.svelte';

  // A book's timelines (its own, its series', or ones with events in it), and a new one.
  let { item }: { item: Item } = $props();

  const timelines = $derived(timelinesFor(item, library.timelines));
  const series = $derived(seriesOf(item)[0]?.id);

  // A new timeline is for the book's series when it's in one, else for the book.
  async function create() {
    const t = series
      ? await library.createTimeline(library.name('series', series), { seriesIds: [series] })
      : await library.createTimeline(item.title, { itemIds: [item.id] });
    router.go(`/timeline/${t.id}`);
  }
</script>

<div class="timelines">
  <span class="label">Timelines</span>
  <div class="chips">
    {#each timelines as t (t.id)}
      <a class="tchip" href="#/timeline/{t.id}">
        <Icon name="timeline" size={15} />
        {t.name}<span class="muted">{` · ${plural(t.events.length, 'event')}`}</span>
      </a>
    {/each}
    <button type="button" class="tchip add" onclick={create}><Icon name="plus" size={14} /> {timelines.length ? 'New' : 'New timeline'}</button>
  </div>
</div>

<style>
  .timelines {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    width: 100%;
    margin-top: 0.4rem;
  }

  .label {
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-2);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }

  .tchip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: 999px;
    padding: 0.25rem 0.7rem;
    font-size: 0.9rem;
    color: var(--text);
    text-decoration: none;
  }

  a.tchip:hover {
    border-color: var(--accent);
  }

  .add {
    border-style: dashed;
    color: var(--text-2);
    font: inherit;
    font-size: 0.9rem;
    cursor: pointer;
  }
</style>
