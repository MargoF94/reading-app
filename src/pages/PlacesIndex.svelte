<script lang="ts">
  import BrowseNav from '../components/BrowseNav.svelte';
  import Icon from '../components/Icon.svelte';
  import PlaceAvatar from '../components/places/PlaceAvatar.svelte';
  import { PLACE_KINDS, placeLine, placeTree } from '../lib/places';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { normalize, plural } from '../lib/util';

  // Every place, each with the places in it beneath it.
  let query = $state('');
  const byId = $derived(new Map(library.places.map((p) => [p.id, p])));
  const tree = $derived(placeTree(library.places));
  const shown = $derived.by(() => {
    const q = normalize(query.trim());
    if (!q) return tree;
    return tree.filter((r) => [r.place.name, ...r.place.altNames].some((n) => normalize(n).includes(q))).map((r) => ({ ...r, depth: 0 }));
  });

  // How many characters and books each place has.
  const people = $derived.by(() => {
    const m = new Map<string, number>();
    for (const c of library.characters) for (const id of new Set((c.places ?? []).map((l) => l.to))) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  });
  const books = $derived.by(() => {
    const m = new Map<string, number>();
    for (const i of library.items) for (const id of new Set(i.placeIds ?? [])) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  });
  function info(id: string, searching: boolean): string {
    const p = byId.get(id)!;
    const counts = [people.get(id) ? plural(people.get(id)!, 'person', 'people') : '', books.get(id) ? plural(books.get(id)!, 'book') : ''];
    return [searching ? placeLine(p, byId) : p.kind, ...counts].filter(Boolean).join(' · ');
  }

  let adding = $state(false);
  let fName = $state('');
  let fKind = $state('');
  let fPartOf = $state('');

  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (!fName.trim()) return;
    const p = await library.createPlace(fName, { kind: fKind.trim() || undefined, partOf: fPartOf || undefined });
    adding = false;
    fName = fKind = fPartOf = '';
    router.go(`/place/${p.id}`);
  }
</script>

<h1 class="view-title">Library</h1>
<BrowseNav current="places" />

<div class="tools">
  <label class="visually-hidden" for="pq">Search places</label>
  <input id="pq" type="search" bind:value={query} placeholder="Search places…" autocomplete="off" />
  <button type="button" class="btn" aria-expanded={adding} onclick={() => (adding = !adding)}><Icon name="plus" size={18} /> Add a place</button>
</div>

{#if adding}
  <form class="card add-form" onsubmit={add}>
    <label class="field">
      <span>Name</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input bind:value={fName} required autocomplete="off" placeholder="e.g. Dragon’s Keep" autofocus />
    </label>
    <div class="grid-2">
      <label class="field">
        <span>What it is <span class="muted">(optional)</span></span>
        <input bind:value={fKind} list="new-place-kinds" autocomplete="off" placeholder="e.g. kingdom, castle, school" />
      </label>
      <label class="field">
        <span>Where it is <span class="muted">(optional)</span></span>
        <select bind:value={fPartOf}>
          <option value="">— not in another place —</option>
          {#each library.places as p (p.id)}<option value={p.id}>{p.name}{p.kind ? ` (${p.kind})` : ''}</option>{/each}
        </select>
      </label>
    </div>
    <div class="row buttons">
      <button type="submit" class="btn primary">Add</button>
      <button type="button" class="btn ghost" onclick={() => (adding = false)}>Cancel</button>
    </div>
    <datalist id="new-place-kinds">
      {#each PLACE_KINDS as k (k)}<option value={k}></option>{/each}
    </datalist>
  </form>
{/if}

{#if library.places.length === 0}
  {#if !adding}
    <div class="empty">
      <p>No places yet.</p>
      <p class="small">Add countries, kingdoms, cities, castles, schools… Then tie characters to them on their pages, and add them to books.</p>
    </div>
  {/if}
{:else if shown.length === 0}
  <p class="empty">No places match.</p>
{:else}
  <ul class="list">
    {#each shown as r (r.place.id)}
      {@const line = info(r.place.id, !!query.trim())}
      <li style:--depth={r.depth} class:inner={r.depth > 0}>
        <a href="#/place/{r.place.id}">
          <PlaceAvatar place={r.place} size={r.depth ? 32 : 40} />
          <span class="body">
            <strong>{r.place.name}</strong>
            {#if line}<span class="small muted">{line}</span>{/if}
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
    max-width: 760px;
    margin: 0.6rem 0 0.4rem;
  }

  .tools input {
    flex: 1;
    min-width: 0;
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

  /* Places in a place sit beneath it, set in a step for each level. */
  .list li {
    padding-left: calc(var(--depth) * 1.5rem);
  }

  .list a {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.55rem 0;
    border-bottom: 1px solid var(--border);
    color: var(--text);
    text-decoration: none;
  }

  .inner a {
    padding: 0.4rem 0;
  }

  .body {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
