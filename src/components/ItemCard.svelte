<script lang="ts">
  import { STATUS_LABEL, FORMAT_LABEL, TYPE_LABEL } from '../lib/constants';
  import { activeReading, entryPercent, latestEntry } from '../lib/reading';
  import type { Selection } from '../lib/selection.svelte';
  import { library } from '../lib/store.svelte';
  import type { Item } from '../lib/types';
  import Cover from './Cover.svelte';
  import Icon from './Icon.svelte';
  import ProgressBar from './ProgressBar.svelte';
  import StarRating from './StarRating.svelte';

  // While a page is selecting, a tap ticks the item instead of opening it.
  let { item, view = 'grid', selection }: { item: Item; view?: 'grid' | 'list'; selection?: Selection } = $props();

  const status = $derived(library.status(item.id));
  const percent = $derived.by(() => {
    if (status !== 'currently-reading' && status !== 'on-hold') return undefined;
    return entryPercent(item, latestEntry(activeReading(library.readings(item.id)))) ?? 0;
  });
  const kind = $derived(item.type !== 'book' ? TYPE_LABEL[item.type] : item.book?.format ? FORMAT_LABEL[item.book.format] : 'Book');
</script>

{#snippet body()}
  <div class="info">
    <span class="title">{item.title}</span>
    <span class="author small muted">{library.authorNames(item)}</span>
    {#if view === 'list'}
      <span class="small muted">{kind} · {STATUS_LABEL[status]}</span>
    {/if}
    {#if item.rating}<StarRating value={item.rating} size={view === 'grid' ? 14 : 15} />{/if}
    {#if percent !== undefined}<ProgressBar {percent} />{/if}
  </div>
{/snippet}

{#if selection?.on}
  {@const picked = selection.has(item.id)}
  <label class="card-link {view} picking" class:picked>
    <input
      type="checkbox"
      class="visually-hidden"
      checked={picked}
      aria-label={[item.title, library.authorNames(item)].filter(Boolean).join(', ')}
      onchange={() => selection.toggle(item.id)}
    />
    <span class="cover-box">
      <Cover {item} width={view === 'grid' ? 160 : 56} />
      <span class="tick" aria-hidden="true">{#if picked}<Icon name="check" size={view === 'grid' ? 18 : 14} />{/if}</span>
    </span>
    {@render body()}
  </label>
{:else}
  <a class="card-link {view}" href="#/item/{item.id}">
    <Cover {item} width={view === 'grid' ? 160 : 56} />
    {@render body()}
  </a>
{/if}

<style>
  .card-link {
    color: inherit;
    text-decoration: none;
    display: flex;
    min-width: 0;
  }

  .grid {
    flex-direction: column;
    gap: 0.5rem;
  }

  .grid :global(.cover) {
    width: 100% !important;
  }

  .list {
    gap: 0.8rem;
    align-items: center;
    padding: 0.6rem 0;
    border-bottom: 1px solid var(--border);
  }

  .info {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
    flex: 1;
  }

  .title {
    font-weight: 600;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .author {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .card-link:hover .title {
    color: var(--accent);
  }

  /* Selecting: a round tick on the cover's corner, filled when ticked. */
  .picking {
    position: relative;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .cover-box {
    position: relative;
    display: block;
    flex-shrink: 0;
    border-radius: var(--radius-sm);
  }

  .grid .cover-box {
    width: 100%;
  }

  .picked .cover-box {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }

  .picking:has(input:focus-visible) .cover-box {
    outline: 3px solid var(--accent);
    outline-offset: 4px;
  }

  .picking:hover .title {
    color: inherit;
  }

  .tick {
    position: absolute;
    top: 6px;
    left: 6px;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    border: 2px solid #fff;
    background: rgb(0 0 0 / 0.3);
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.4);
    color: #fff;
  }

  .list .tick {
    top: auto;
    left: auto;
    right: -6px;
    bottom: -6px;
    width: 22px;
    height: 22px;
  }

  .picked .tick {
    background: var(--accent);
    border-color: var(--accent-contrast);
    color: var(--accent-contrast);
  }
</style>
