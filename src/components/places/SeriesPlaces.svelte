<script lang="ts">
  import { library } from '../../lib/store.svelte';
  import type { Item, Place } from '../../lib/types';
  import { collator } from '../../lib/util';
  import PlaceAvatar from './PlaceAvatar.svelte';

  // The places a series' books are set in, most often first.
  let { items }: { items: Item[] } = $props();

  const places = $derived.by(() => {
    const count = new Map<string, number>();
    for (const i of items) for (const id of new Set(i.placeIds ?? [])) count.set(id, (count.get(id) ?? 0) + 1);
    return [...count]
      .map(([id, n]) => ({ place: library.place(id), n }))
      .filter((x): x is { place: Place; n: number } => !!x.place)
      .sort((a, b) => b.n - a.n || collator.compare(a.place.name, b.place.name));
  });
</script>

{#if places.length}
  <section class="series-places">
    <div class="row head">
      <h2>Places</h2>
      <span class="muted small">{places.length}</span>
    </div>
    <div class="chips">
      {#each places as { place, n } (place.id)}
        <a class="pchip" href="#/place/{place.id}" title="In {n} of {items.length}">
          <PlaceAvatar {place} size={24} />
          {place.name}
        </a>
      {/each}
    </div>
  </section>
{/if}

<style>
  .series-places {
    max-width: 760px;
    margin-top: 1.6rem;
  }

  .head {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.5rem;
  }

  .pchip {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: 999px;
    padding: 2px 0.7rem 2px 2px;
    font-size: 0.9rem;
    color: var(--text);
    text-decoration: none;
  }

  .pchip:hover {
    border-color: var(--accent);
  }
</style>
