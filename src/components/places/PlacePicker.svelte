<script lang="ts">
  import { placeLine, placeNamed } from '../../lib/places';
  import { library } from '../../lib/store.svelte';
  import type { Place } from '../../lib/types';
  import { normalize } from '../../lib/util';
  import Modal from '../Modal.svelte';
  import PlaceAvatar from './PlaceAvatar.svelte';

  // Pick a place, or make a new one by typing its name.
  let {
    open,
    title = 'Add a place',
    exclude = [],
    onpick,
    onclose,
  }: { open: boolean; title?: string; exclude?: string[]; onpick: (p: Place) => void; onclose: () => void } = $props();

  let query = $state('');
  const byId = $derived(new Map(library.places.map((p) => [p.id, p])));
  const matches = $derived.by(() => {
    const q = normalize(query.trim());
    return library.places
      .filter((p) => !exclude.includes(p.id))
      .filter((p) => !q || [p.name, ...p.altNames].some((n) => normalize(n).includes(q)))
      .slice(0, 40);
  });
  const exact = $derived(!!query.trim() && !!placeNamed(library.places, query));

  function pick(p: Place) {
    query = '';
    onpick(p);
  }

  async function create() {
    const p = await library.createPlace(query.trim());
    query = '';
    onpick(p);
  }
</script>

<Modal {open} {title} {onclose}>
  <label class="visually-hidden" for="place-q">Place name</label>
  <!-- svelte-ignore a11y_autofocus -->
  <input id="place-q" bind:value={query} placeholder="Name" autocomplete="off" autofocus />
  <ul class="opts">
    {#each matches as p (p.id)}
      {@const line = placeLine(p, byId)}
      <li>
        <button type="button" onclick={() => pick(p)}>
          <PlaceAvatar place={p} size={36} />
          <span class="txt">
            <strong>{p.name}</strong>
            {#if line}<span class="small muted">{line}</span>{/if}
          </span>
        </button>
      </li>
    {/each}
    {#if query.trim() && !exact}
      <li>
        <button type="button" class="new" onclick={create}>
          <span class="plus" aria-hidden="true">+</span>
          <strong>Create “{query.trim()}”</strong>
        </button>
      </li>
    {/if}
  </ul>
  {#if !matches.length && !query.trim()}
    <p class="small muted">No places yet. Type a name to create one: a country, kingdom, city, castle, school…</p>
  {/if}
</Modal>

<style>
  input {
    width: 100%;
    font-size: 1rem;
  }

  .opts {
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0;
  }

  .opts button {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    width: 100%;
    padding: 0.55rem 0.1rem;
    border: none;
    border-bottom: 1px solid var(--border);
    background: none;
    font: inherit;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .new {
    color: var(--accent) !important;
  }

  .plus {
    width: 36px;
    text-align: center;
    font-size: 1.3rem;
  }
</style>
