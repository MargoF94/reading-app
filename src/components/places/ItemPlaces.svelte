<script lang="ts">
  import { library } from '../../lib/store.svelte';
  import type { Item, Place } from '../../lib/types';
  import Icon from '../Icon.svelte';
  import PlaceAvatar from './PlaceAvatar.svelte';
  import PlacePicker from './PlacePicker.svelte';

  // The places a book is set in, each linking to its page.
  let { item }: { item: Item } = $props();

  const places = $derived((item.placeIds ?? []).map((id) => library.place(id)).filter((p): p is Place => !!p));
  let picking = $state(false);
  let editing = $state(false);
  const current = () => library.item(item.id) ?? item;

  async function add(p: Place) {
    const fresh = current();
    const ids = fresh.placeIds ?? [];
    if (!ids.includes(p.id)) await library.saveItem({ ...fresh, placeIds: [...ids, p.id] });
    picking = false;
  }

  async function remove(p: Place) {
    const fresh = current();
    await library.saveItem({ ...fresh, placeIds: (fresh.placeIds ?? []).filter((id) => id !== p.id) });
  }
</script>

<div class="places">
  <span class="label">Places</span>
  <div class="chips">
    {#each places as p (p.id)}
      <span class="pchip">
        <a href="#/place/{p.id}"><PlaceAvatar place={p} size={24} /> {p.name}</a>
        {#if editing}
          <button type="button" class="x" aria-label="Remove {p.name} from this book" onclick={() => remove(p)}><Icon name="close" size={14} /></button>
        {/if}
      </span>
    {/each}
    <button type="button" class="pchip add" onclick={() => (picking = true)}><Icon name="plus" size={14} /> Add</button>
    {#if places.length}
      <button type="button" class="btn ghost small" onclick={() => (editing = !editing)}>{editing ? 'Done' : 'Edit'}</button>
    {/if}
  </div>
</div>

<PlacePicker open={picking} title="A place in “{item.title}”" exclude={item.placeIds ?? []} onpick={add} onclose={() => (picking = false)} />

<style>
  .places {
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

  .pchip {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: 999px;
    padding: 2px 0.6rem 2px 2px;
    font-size: 0.9rem;
  }

  .pchip a {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--text);
    text-decoration: none;
  }

  .add {
    padding: 0.25rem 0.7rem;
    border-style: dashed;
    color: var(--text-2);
    font: inherit;
    font-size: 0.9rem;
    cursor: pointer;
  }

  .x {
    border: none;
    background: none;
    color: var(--text-2);
    padding: 0 0 0 0.2rem;
    display: inline-flex;
    cursor: pointer;
  }
</style>
