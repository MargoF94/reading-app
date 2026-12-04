<script lang="ts">
  import { lifeOrder, PLACE_HOWS, PLACE_TIES, tieAfter } from '../../lib/places';
  import { library } from '../../lib/store.svelte';
  import { toasts } from '../../lib/toast.svelte';
  import type { Character, Place, PlaceLink } from '../../lib/types';
  import { newId } from '../../lib/util';
  import Icon from '../Icon.svelte';
  import PlaceAvatar from './PlaceAvatar.svelte';
  import PlacePicker from './PlacePicker.svelte';

  // A character's places, in the order of their life: "was born at the Red Keep 16 years ago",
  // "studied at Green Keep for 2 years, 5 years ago", "lives in Dragon's Keep".
  let {
    character = undefined,
    name,
    ensure,
  }: {
    character?: Character;
    name: string;
    /** This character's record, created if they're only known from fic tags so far. */
    ensure: () => Promise<Character>;
  } = $props();

  const ties = $derived(
    character
      ? lifeOrder(character.places ?? [])
          .map((link) => ({ link, place: library.place(link.to) }))
          .filter((x): x is { link: PlaceLink; place: Place } => !!x.place)
      : [],
  );

  const OTHER = '__other';
  let picking = $state(false);
  let busy = $state(false);
  let form = $state<{ editing?: PlaceLink; place: Place; how: string; custom: string; when: string; howLong: string; note: string } | null>(null);
  const formHow = $derived(form ? (form.how === OTHER ? form.custom : form.how).trim() : '');

  function startAdd(place: Place) {
    picking = false;
    form = { place, how: '', custom: '', when: '', howLong: '', note: '' };
  }

  function startEdit(link: PlaceLink, place: Place) {
    const known = PLACE_HOWS.includes(link.how);
    form = { editing: link, place, how: known ? link.how : OTHER, custom: known ? '' : link.how, when: link.when ?? '', howLong: link.howLong ?? '', note: link.note ?? '' };
  }

  async function keep(links: (current: PlaceLink[]) => PlaceLink[]) {
    const me = await ensure();
    const fresh = library.character(me.id) ?? me;
    await library.saveCharacter({ ...fresh, places: links(fresh.places ?? []) });
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const f = form;
    if (!f || busy || !formHow) return;
    busy = true;
    try {
      const link: PlaceLink = { id: f.editing?.id ?? newId(), to: f.place.id, how: formHow };
      if (f.when.trim()) link.when = f.when.trim();
      if (f.howLong.trim()) link.howLong = f.howLong.trim().replace(/^for\s+/i, '');
      if (f.note.trim()) link.note = f.note.trim();
      await keep((links) => (links.some((l) => l.id === link.id) ? links.map((l) => (l.id === link.id ? link : l)) : [...links, link]));
      form = null;
    } finally {
      busy = false;
    }
  }

  async function remove(link: PlaceLink, place: Place) {
    await keep((links) => links.filter((l) => l.id !== link.id));
    form = null;
    toasts.show(`${place.name} removed.`, 'info', 6000, { label: 'Undo', run: () => void keep((links) => [...links, link]) });
  }
</script>

<section class="places">
  <div class="row head">
    <h2>Places</h2>
    {#if ties.length}<span class="muted small">{ties.length}</span>{/if}
  </div>
  {#if ties.length}
    <ul>
      {#each ties as { link, place } (link.id)}
        <li>
          {#if form?.editing?.id === link.id}
            {@render editor()}
          {:else}
            <a class="pic" href="#/place/{place.id}" tabindex="-1" aria-hidden="true"><PlaceAvatar {place} size={40} /></a>
            <span class="txt">
              <span>{link.how} <a href="#/place/{place.id}">{place.name}</a>{tieAfter(link)}</span>
              {#if link.note}<span class="small muted">{link.note}</span>{/if}
            </span>
            <button type="button" class="btn ghost icon small" aria-label="Change “{link.how} {place.name}”" onclick={() => startEdit(link, place)}>
              <Icon name="edit" size={16} />
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if !form}
    <p class="muted small hint">Where does {name} live, come from, study, rule…? Add places to the story of their life.</p>
  {/if}
  {#if form && !form.editing}{@render editor()}{/if}
  {#if !form}
    <button type="button" class="btn small add" onclick={() => (picking = true)}><Icon name="plus" size={16} /> Add a place</button>
  {/if}

  <PlacePicker open={picking} title="A place in {name}’s life" onpick={startAdd} onclose={() => (picking = false)} />
</section>

{#snippet editor()}
  {#if form}
    <form class="card editor" onsubmit={save}>
      <div class="sentence">
        <strong>{name}</strong>
        <label class="visually-hidden" for="place-how">How {name} is tied to {form.place.name}</label>
        <select id="place-how" bind:value={form.how} required>
          <option value="" disabled>choose…</option>
          {#each PLACE_TIES as g (g.label)}
            <optgroup label={g.label}>
              {#each g.hows as h (h)}<option value={h}>{h}</option>{/each}
            </optgroup>
          {/each}
          <option value={OTHER}>something else…</option>
        </select>
        {#if form.how === OTHER}
          <label class="visually-hidden" for="place-custom">In your words</label>
          <!-- svelte-ignore a11y_autofocus -->
          <input id="place-custom" bind:value={form.custom} required autocomplete="off" placeholder="e.g. was crowned at" autofocus />
        {/if}
        <span class="where"><PlaceAvatar place={form.place} size={26} /> <strong>{form.place.name}</strong></span>
      </div>
      <div class="grid-2">
        <label class="field">
          <span>When <span class="muted">(optional)</span></span>
          <input bind:value={form.when} autocomplete="off" placeholder="e.g. 16 years ago" />
        </label>
        <label class="field">
          <span>For how long <span class="muted">(optional)</span></span>
          <input bind:value={form.howLong} autocomplete="off" placeholder="e.g. 2 years" />
        </label>
      </div>
      <label class="field">
        <span>Note <span class="muted">(optional)</span></span>
        <input bind:value={form.note} autocomplete="off" placeholder="e.g. as a squire" />
      </label>
      {#if formHow}
        <p class="small muted preview">“{name} {formHow} {form.place.name}{tieAfter({ when: form.when, howLong: form.howLong })}”</p>
      {/if}
      <div class="row buttons">
        <button type="submit" class="btn primary" disabled={busy}>Save</button>
        <button type="button" class="btn ghost" onclick={() => (form = null)}>Cancel</button>
        {#if form.editing}
          {@const link = form.editing}
          {@const place = form.place}
          <button type="button" class="btn ghost danger" onclick={() => remove(link, place)}>Remove</button>
        {/if}
      </div>
    </form>
  {/if}
{/snippet}

<style>
  .head {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
  }

  ul,
  .hint,
  .editor {
    max-width: 760px;
  }

  .hint {
    margin: 0.3rem 0 0;
  }

  ul {
    list-style: none;
    margin: 0.3rem 0 0;
    padding: 0;
  }

  li {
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

  .txt a {
    font-weight: 600;
  }

  .add {
    margin-top: 0.6rem;
  }

  .editor {
    display: grid;
    gap: 0.65rem;
    width: 100%;
    margin-top: 0.4rem;
  }

  li .editor {
    margin-top: 0;
  }

  .sentence {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .sentence select {
    width: auto;
  }

  .sentence input {
    flex: 1 1 9rem;
    width: auto;
    min-width: 0;
  }

  .where {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .preview {
    margin: 0;
    font-style: italic;
  }

  .buttons {
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .danger {
    color: var(--danger);
  }
</style>
