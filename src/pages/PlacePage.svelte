<script lang="ts">
  import CharacterAvatar from '../components/characters/CharacterAvatar.svelte';
  import Cover from '../components/Cover.svelte';
  import Icon from '../components/Icon.svelte';
  import PictureGallery from '../components/images/PictureGallery.svelte';
  import PlaceAvatar from '../components/places/PlaceAvatar.svelte';
  import PlacePicker from '../components/places/PlacePicker.svelte';
  import EventsAbout from '../components/timelines/EventsAbout.svelte';
  import { characterHref, splitNames } from '../lib/characters';
  import { STATUS_LABEL, TYPE_LABEL } from '../lib/constants';
  import { PLACE_KINDS, placeLine, placesAround, placesWithin, tieAfter, tiesAt } from '../lib/places';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { ItemImage, Place } from '../lib/types';
  import { collator } from '../lib/util';

  // A place: what it is and where, its pictures (maps!), the places in it, the characters tied to
  // it or to places in it, and the books set there.
  let { id }: { id: string } = $props();

  const place = $derived(library.place(id));
  const byId = $derived(new Map(library.places.map((p) => [p.id, p])));
  const around = $derived(place ? placesAround(place, byId) : []);
  const inside = $derived(place ? library.places.filter((p) => p.partOf === place.id && p.id !== place.id) : []);
  const within = $derived(place ? placesWithin(place.id, library.places) : new Set<string>());
  const people = $derived(place ? tiesAt(within, library.characters, byId) : []);
  const items = $derived(
    place ? library.items.filter((i) => i.placeIds?.some((p) => within.has(p))).sort((a, b) => collator.compare(a.title, b.title)) : [],
  );
  const kindLabel = $derived(place?.kind ? place.kind.charAt(0).toUpperCase() + place.kind.slice(1) : '');

  let editing = $state(false);
  let fName = $state('');
  let fAlt = $state('');
  let fKind = $state('');
  let fPartOf = $state('');
  let fNote = $state('');
  // It can't be in itself, or in a place that's in it.
  const partOfChoices = $derived(library.places.filter((p) => !within.has(p.id)));

  function startEdit() {
    if (!place) return;
    fName = place.name;
    fAlt = place.altNames.join(', ');
    fKind = place.kind ?? '';
    fPartOf = place.partOf ?? '';
    fNote = place.note ?? '';
    editing = true;
  }

  async function saveEdit(e: SubmitEvent) {
    e.preventDefault();
    const name = fName.trim();
    if (!place || !name) return;
    await library.savePlace({
      ...place,
      name,
      altNames: splitNames(fAlt).filter((n) => n !== name),
      kind: fKind.trim() || undefined,
      partOf: fPartOf || undefined,
      note: fNote.trim() || undefined,
    });
    editing = false;
  }

  async function remove() {
    if (!place) return;
    const up = around[0]?.name;
    const moved = inside.length ? ` The places in it move ${up ? `into ${up}` : 'to the top level'}.` : '';
    if (!confirm(`Delete ${place.name} and its pictures?${moved} Characters and books no longer mention it.`)) return;
    await library.deletePlace(place);
    toasts.show('Place deleted.');
    router.back('/browse/places');
  }

  async function saveImages(images: ItemImage[]) {
    const fresh = place && library.place(place.id);
    if (fresh) await library.savePlace({ ...fresh, images });
  }

  async function setMain(imageId: string) {
    if (place) await library.savePlace({ ...place, mainImageId: imageId });
  }

  // Putting another place in this one: not this place, nor the places it's in (that'd be a loop).
  let picking = $state(false);
  const cantGoIn = $derived(place ? [place.id, ...around.map((p) => p.id), ...inside.map((p) => p.id)] : []);
  async function addInside(p: Place) {
    picking = false;
    if (place) await library.savePlace({ ...(library.place(p.id) ?? p), partOf: place.id });
  }

  function statusText(itemId: string): string {
    const s = library.status(itemId);
    const it = library.item(itemId);
    return s === 'read' && it?.rating ? `${STATUS_LABEL[s]} · ${it.rating}★` : STATUS_LABEL[s];
  }
</script>

{#if !place}
  <div class="empty">
    <h1>Not found</h1>
    <p>This place was deleted. <a href="#/browse/places">All places</a></p>
  </div>
{:else}
  <div class="top row">
    <button type="button" class="btn ghost small" onclick={() => router.back('/browse/places')}><Icon name="back" size={18} /> Back</button>
    {#if !editing}<button type="button" class="btn small" onclick={startEdit}><Icon name="edit" size={16} /> Edit</button>{/if}
  </div>

  {#if editing}
    <form class="card stack edit" onsubmit={saveEdit}>
      <label class="field"><span>Name</span><input bind:value={fName} required autocomplete="off" /></label>
      <label class="field">
        <span>Other names <span class="muted">(comma-separated)</span></span>
        <input bind:value={fAlt} autocomplete="off" placeholder="e.g. The Crimson Hold" />
      </label>
      <div class="grid-2">
        <label class="field">
          <span>What it is</span>
          <input bind:value={fKind} list="place-kinds" autocomplete="off" placeholder="e.g. kingdom, castle, school" />
        </label>
        <label class="field">
          <span>Where it is</span>
          <select bind:value={fPartOf}>
            <option value="">— not in another place —</option>
            {#each partOfChoices as p (p.id)}<option value={p.id}>{p.name}{p.kind ? ` (${p.kind})` : ''}</option>{/each}
          </select>
        </label>
      </div>
      <label class="field"><span>Note</span><textarea bind:value={fNote} rows="3"></textarea></label>
      <div class="row buttons">
        <button type="submit" class="btn primary">Save</button>
        <button type="button" class="btn ghost" onclick={() => (editing = false)}>Cancel</button>
        <button type="button" class="btn ghost danger" onclick={remove}>Delete place</button>
      </div>
      <datalist id="place-kinds">
        {#each PLACE_KINDS as k (k)}<option value={k}></option>{/each}
      </datalist>
    </form>
  {:else}
    <header class="hero">
      <PlaceAvatar {place} size={96} />
      <div class="who">
        <h1>{place.name}</h1>
        {#if kindLabel || around.length}
          <p class="where">
            {kindLabel}{#if around.length}{kindLabel ? ' · in ' : 'In '}{#each around as p, i (p.id)}{#if i > 0}{', '}{/if}<a href="#/place/{p.id}">{p.name}</a>{/each}{/if}
          </p>
        {/if}
        {#if place.altNames.length}<p class="muted alt">also: {place.altNames.join(' · ')}</p>{/if}
      </div>
    </header>
    {#if place.note}<p class="note">{place.note}</p>{/if}
  {/if}

  <section class="block">
    <div class="row head">
      <h2>Places in {place.name}</h2>
      {#if inside.length}<span class="muted small">{inside.length}</span>{/if}
    </div>
    {#if inside.length}
      <div class="chips">
        {#each inside as p (p.id)}
          <a class="pchip" href="#/place/{p.id}">
            <PlaceAvatar place={p} size={24} />
            {p.name}{#if p.kind}<span class="muted">{` · ${p.kind}`}</span>{/if}
          </a>
        {/each}
      </div>
    {/if}
    <button type="button" class="btn small add" onclick={() => (picking = true)}><Icon name="plus" size={16} /> Add a place in it</button>
  </section>

  <section class="block">
    <div class="row head">
      <h2>People</h2>
      {#if people.length}<span class="muted small">{people.length}</span>{/if}
    </div>
    {#if people.length}
      <ul class="rows">
        {#each people as t (t.link.id)}
          <li>
            <a class="pic" href={characterHref(t.character)} tabindex="-1" aria-hidden="true">
              <CharacterAvatar character={t.character} name={t.character.name} size={36} />
            </a>
            <span class="txt">
              <span
                ><a class="who-link" href={characterHref(t.character)}>{t.character.name}</a>
                {t.link.how}
                {#if t.place.id === place.id}{t.place.name}{:else}<a href="#/place/{t.place.id}">{t.place.name}</a>{/if}{tieAfter(t.link)}</span
              >
              {#if t.link.note}<span class="small muted">{t.link.note}</span>{/if}
            </span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted small">No one yet. Tie characters to {place.name} on their pages (Places → Add a place).</p>
    {/if}
  </section>

  <div class="block-events"><EventsAbout test={(e) => !!e.placeIds?.some((p) => within.has(p))} /></div>

  <PictureGallery
    images={place.images ?? []}
    ownerId="place-{place.id}"
    title={place.name}
    empty="Add pictures of {place.name}: maps, views… Upload them or add a link. The main picture is shown with its name."
    latest={() => library.place(place.id)?.images ?? []}
    onsave={saveImages}
    mainId={place.mainImageId}
    onsetmain={setMain}
    iconShape="rounded"
  />

  <section class="block featured">
    <div class="row head">
      <h2>Featured in</h2>
      {#if items.length}<span class="muted small">{items.length}</span>{/if}
    </div>
    {#if items.length}
      <ul class="rows">
        {#each items as it (it.id)}
          <li>
            <a class="book" href="#/item/{it.id}">
              <Cover item={it} width={44} />
              <span class="txt">
                <strong>{it.title}</strong>
                <span class="small muted">
                  {it.type === 'fic' ? `Fic · ${it.fic?.fandoms[0] ?? 'AO3'}` : `${TYPE_LABEL[it.type]}${library.authorNames(it) ? ` · ${library.authorNames(it)}` : ''}`}
                </span>
              </span>
              <span class="small muted status">{statusText(it.id)}</span>
            </a>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted small">No books yet. Add {place.name} from a book’s page (Places → Add).</p>
    {/if}
  </section>

  <PlacePicker open={picking} title="Add a place in {place.name}" exclude={cantGoIn} onpick={addInside} onclose={() => (picking = false)} />
{/if}

<style>
  .top {
    justify-content: space-between;
    margin-bottom: 0.8rem;
  }

  .hero {
    display: flex;
    align-items: center;
    gap: 1rem;
  }

  .who {
    min-width: 0;
  }

  .who h1 {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .who p {
    margin: 0.15rem 0 0;
    overflow-wrap: anywhere;
  }

  .note {
    color: var(--text-2);
    white-space: pre-wrap;
    margin: 0.9rem 0 0;
    max-width: 640px;
  }

  .edit {
    gap: 0.7rem;
    max-width: 640px;
  }

  .buttons {
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .danger {
    color: var(--danger);
  }

  .block {
    margin-top: 1.5rem;
  }

  /* The picture gallery between the sections. */
  .block + :global(section),
  .block-events + :global(section) {
    margin-top: 1.5rem;
  }

  .block-events:has(:global(section)) {
    margin-top: 1.5rem;
  }

  .head {
    justify-content: space-between;
  }

  .head h2 {
    margin: 0;
    overflow-wrap: anywhere;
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

  .add {
    margin-top: 0.6rem;
  }

  .rows {
    list-style: none;
    margin: 0.3rem 0 0;
    padding: 0;
    max-width: 760px;
  }

  .rows li {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.45rem 0;
    border-bottom: 1px solid var(--border);
  }

  .pic {
    display: flex;
    text-decoration: none;
  }

  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow-wrap: anywhere;
  }

  .who-link {
    font-weight: 600;
    color: var(--text);
  }

  .book {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    flex: 1;
    min-width: 0;
    color: var(--text);
    text-decoration: none;
  }

  .status {
    text-align: right;
    flex-shrink: 0;
    max-width: 40%;
  }
</style>
