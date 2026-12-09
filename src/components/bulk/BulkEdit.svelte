<script lang="ts">
  import {
    addId,
    addSeries,
    addToList,
    countLabel,
    removeFromList,
    removeId,
    removeSeries,
    shareLabel,
    tally,
    type Change,
    type IdField,
  } from '../../lib/bulk';
  import { seriesOf } from '../../lib/series';
  import { library, type NamedCollection } from '../../lib/store.svelte';
  import { isBookLike, type Character, type Item, type Place, type ReadingList } from '../../lib/types';
  import { collator, plural } from '../../lib/util';
  import Combobox from '../Combobox.svelte';
  import Cover from '../Cover.svelte';
  import Icon from '../Icon.svelte';
  import Modal from '../Modal.svelte';
  import CharacterAvatar from '../characters/CharacterAvatar.svelte';
  import CharacterPicker from '../characters/CharacterPicker.svelte';
  import PlaceAvatar from '../places/PlaceAvatar.svelte';
  import PlacePicker from '../places/PlacePicker.svelte';

  // Edits the selected items together: what they have (and how many of them have it), with
  // "Add to all" and "Remove" for each, and a way to add something new to all of them.
  // Every change is saved at once and can be undone from its message.
  let { items, open, onclose }: { items: Item[]; open: boolean; onclose: () => void } = $props();

  interface Row {
    id: string;
    name: string;
    count: number;
  }

  /** Characters are for books and manga: fics have their AO3 character tags. */
  const books = $derived(items.filter((i) => isBookLike(i.type)));
  const fics = $derived(items.length - books.length);
  const what = $derived(countLabel(items));
  const MAX_COVERS = 14;

  const rowsOf = (among: Item[], values: (i: Item) => string[], name: (id: string) => string | undefined): Row[] =>
    tally(among, values)
      .map(([id, count]) => ({ id, count, name: name(id) ?? '' }))
      .filter((r) => r.name)
      .sort((a, b) => b.count - a.count || collator.compare(a.name, b.name));

  const characters = $derived(rowsOf(books, (i) => i.characterIds ?? [], (id) => library.character(id)?.name));
  const places = $derived(rowsOf(items, (i) => i.placeIds ?? [], (id) => library.place(id)?.name));
  const series = $derived(rowsOf(items, (i) => seriesOf(i).map((s) => s.id), (id) => library.name('series', id)));
  const genres = $derived(rowsOf(items, (i) => i.genreIds, (id) => library.name('genres', id)));
  const tags = $derived(rowsOf(items, (i) => i.tagIds, (id) => library.name('tags', id)));
  const lists = $derived(
    library.lists
      .map((l) => ({ id: l.id, name: l.name, count: items.filter((i) => l.entries.some((e) => e.itemId === i.id)).length }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count || collator.compare(a.name, b.name)),
  );

  /** Ids every one of them already has: no use offering those. */
  const onAll = (rows: Row[], total: number) => new Set(rows.filter((r) => r.count === total).map((r) => r.id));
  const namedOptions = (coll: NamedCollection, rows: Row[]) => {
    const all = onAll(rows, items.length);
    return library
      .named(coll)
      .filter((r) => !all.has(r.id))
      .map((r) => ({ value: r.id, label: r.name }));
  };
  const listOptions = $derived.by(() => {
    const all = onAll(lists, items.length);
    return library.lists.filter((l) => !all.has(l.id)).map((l) => ({ value: l.id, label: l.name }));
  });

  let picking = $state<'character' | 'place' | null>(null);

  /** The items as they are now (a change may have come from sync since the page drew them). */
  const fresh = (among: Item[]) => among.map((i) => library.item(i.id)).filter((i): i is Item => !!i);

  // What the last change did, with its Undo. Shown in the sheet itself: messages at the
  // bottom of the screen would be hidden behind it.
  let last = $state<{ text: string; undo?: () => Promise<void> } | null>(null);
  $effect(() => {
    if (!open) last = null;
  });

  async function saveItems(change: Change<Item>, message: string) {
    if (!change.records.length) return;
    await library.put('items', change.records);
    last = { text: message, undo: () => library.put('items', change.undo((id) => library.item(id))) };
  }

  async function saveList(change: Change<ReadingList>, message: string) {
    if (!change.records.length) return;
    await library.put('lists', change.records);
    last = { text: message, undo: () => library.put('lists', change.undo((id) => library.list(id))) };
  }

  async function undoLast() {
    const undo = last?.undo;
    if (!undo) return;
    last = { text: 'Undone.' };
    await undo();
  }

  function addIdTo(field: IdField, among: Item[], id: string, name: string) {
    const change = addId(fresh(among), field, id);
    return saveItems(change, `Added ${name} to ${countLabel(change.records)}.`);
  }

  function removeIdFrom(field: IdField, among: Item[], id: string, name: string) {
    const change = removeId(fresh(among), field, id);
    return saveItems(change, `Removed ${name} from ${countLabel(change.records)}.`);
  }

  function addToSeries(id: string) {
    const change = addSeries(fresh(items), id);
    return saveItems(change, `Added ${countLabel(change.records)} to the series ${library.name('series', id)}.`);
  }

  function removeFromSeries(id: string) {
    const change = removeSeries(fresh(items), id);
    return saveItems(change, `Took ${countLabel(change.records)} out of the series ${library.name('series', id)}.`);
  }

  function listAdd(id: string) {
    const list = library.list(id);
    if (!list) return;
    const adding = items.filter((i) => !list.entries.some((e) => e.itemId === i.id));
    return saveList(addToList(list, adding.map((i) => i.id)), `Added ${countLabel(adding)} to “${list.name}”.`);
  }

  function listRemove(id: string) {
    const list = library.list(id);
    if (!list) return;
    const taking = items.filter((i) => list.entries.some((e) => e.itemId === i.id));
    return saveList(removeFromList(list, taking.map((i) => i.id)), `Took ${countLabel(taking)} off “${list.name}”.`);
  }

  async function newList(name: string): Promise<string> {
    return (await library.createList(name)).id;
  }

  function pickCharacter(c: Character) {
    picking = null;
    void addIdTo('characterIds', books, c.id, c.name);
  }

  function pickPlace(p: Place) {
    picking = null;
    void addIdTo('placeIds', items, p.id, p.name);
  }
</script>

{#snippet rowList(rows: Row[], total: number, avatar: 'character' | 'place' | null, add: (r: Row) => unknown, remove: (r: Row) => unknown)}
  {#if rows.length}
    <ul class="rows">
      {#each rows as r (r.id)}
        <li>
          {#if avatar === 'character'}
            <CharacterAvatar character={library.character(r.id)} name={r.name} size={30} />
          {:else if avatar === 'place'}
            <PlaceAvatar place={library.place(r.id)} size={30} />
          {/if}
          <span class="name">
            <span class="nm">{r.name}</span>
            {#if total > 1}<span class="share small muted">{shareLabel(r.count, total)}</span>{/if}
          </span>
          <span class="acts">
            {#if r.count < total}
              <button type="button" class="btn small" aria-label="Add to all: {r.name}" onclick={() => add(r)}>Add to all</button>
            {/if}
            <button type="button" class="btn small ghost" aria-label="Remove: {r.name}" onclick={() => remove(r)}>Remove</button>
          </span>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

<Modal {open} title="Edit {what}" {onclose}>
  <div class="covers" aria-hidden="true">
    {#each items.slice(0, MAX_COVERS) as i (i.id)}<Cover item={i} width={38} />{/each}
    {#if items.length > MAX_COVERS}<span class="more small muted">+{items.length - MAX_COVERS}</span>{/if}
  </div>
  <p class="intro small muted">
    {items.length > 1 ? 'Changes apply to all of them' : 'Changes apply to it'} and are saved straight away. The last one can be undone at the bottom.
  </p>

  <section aria-labelledby="bulk-characters">
    <h3 id="bulk-characters">Characters</h3>
    {#if books.length}
      {@render rowList(
        characters,
        books.length,
        'character',
        (r) => addIdTo('characterIds', books, r.id, r.name),
        (r) => removeIdFrom('characterIds', books, r.id, r.name),
      )}
      <button type="button" class="add" onclick={() => (picking = 'character')}>
        <Icon name="plus" size={16} /> Add a character{books.length > 1 ? ` to all ${books.length}` : ''}
      </button>
    {/if}
    {#if fics}
      <p class="note small muted">
        {fics === 1 ? 'The fic keeps' : `The ${plural(fics, 'fic')} keep`} the characters from {fics === 1 ? 'its' : 'their'} AO3 tags.
      </p>
    {/if}
  </section>

  <section aria-labelledby="bulk-places">
    <h3 id="bulk-places">Places</h3>
    {@render rowList(
      places,
      items.length,
      'place',
      (r) => addIdTo('placeIds', items, r.id, r.name),
      (r) => removeIdFrom('placeIds', items, r.id, r.name),
    )}
    <button type="button" class="add" onclick={() => (picking = 'place')}>
      <Icon name="plus" size={16} /> Add a place{items.length > 1 ? ` to all ${items.length}` : ''}
    </button>
  </section>

  <section aria-labelledby="bulk-series">
    <h3 id="bulk-series">Series</h3>
    {@render rowList(series, items.length, null, (r) => addToSeries(r.id), (r) => removeFromSeries(r.id))}
    <label class="visually-hidden" for="bulk-add-series">Add to a series</label>
    <Combobox
      id="bulk-add-series"
      options={namedOptions('series', series)}
      value={undefined}
      clearable={false}
      placeholder="Add to a series…"
      oncreate={(name) => library.ensureNamed('series', name)}
      onchange={(id) => id && addToSeries(id)}
    />
    {#if series.length}
      <p class="note small muted">Numbers in a series are set on each book’s page.</p>
    {/if}
  </section>

  <section aria-labelledby="bulk-genres">
    <h3 id="bulk-genres">Genres</h3>
    {@render rowList(
      genres,
      items.length,
      null,
      (r) => addIdTo('genreIds', items, r.id, r.name),
      (r) => removeIdFrom('genreIds', items, r.id, r.name),
    )}
    <label class="visually-hidden" for="bulk-add-genre">Add a genre</label>
    <Combobox
      id="bulk-add-genre"
      options={namedOptions('genres', genres)}
      value={undefined}
      clearable={false}
      placeholder="Add a genre…"
      oncreate={(name) => library.ensureNamed('genres', name)}
      onchange={(id) => id && addIdTo('genreIds', items, id, library.name('genres', id))}
    />
  </section>

  <section aria-labelledby="bulk-tags">
    <h3 id="bulk-tags">Tags</h3>
    {@render rowList(
      tags,
      items.length,
      null,
      (r) => addIdTo('tagIds', items, r.id, r.name),
      (r) => removeIdFrom('tagIds', items, r.id, r.name),
    )}
    <label class="visually-hidden" for="bulk-add-tag">Add a tag</label>
    <Combobox
      id="bulk-add-tag"
      options={namedOptions('tags', tags)}
      value={undefined}
      clearable={false}
      placeholder="Add a tag…"
      oncreate={(name) => library.ensureNamed('tags', name)}
      onchange={(id) => id && addIdTo('tagIds', items, id, library.name('tags', id))}
    />
  </section>

  <section aria-labelledby="bulk-lists">
    <h3 id="bulk-lists">Lists</h3>
    {@render rowList(lists, items.length, null, (r) => listAdd(r.id), (r) => listRemove(r.id))}
    <label class="visually-hidden" for="bulk-add-list">Add to a list</label>
    <Combobox
      id="bulk-add-list"
      options={listOptions}
      value={undefined}
      clearable={false}
      placeholder={library.lists.length ? 'Add to a list, or type a new name…' : 'Type a name for a new list…'}
      oncreate={newList}
      onchange={(id) => id && listAdd(id)}
    />
  </section>

  <CharacterPicker
    open={picking === 'character'}
    title={books.length > 1 ? `A character in all ${books.length}` : 'Add a character'}
    exclude={[...onAll(characters, books.length)]}
    onpick={pickCharacter}
    onclose={() => (picking = null)}
  />
  <PlacePicker
    open={picking === 'place'}
    title={items.length > 1 ? `A place in all ${items.length}` : 'Add a place'}
    exclude={[...onAll(places, items.length)]}
    onpick={pickPlace}
    onclose={() => (picking = null)}
  />

  {#snippet footer()}
    <p class="status small" role="status">
      {#if last}
        {last.text}
        {#if last.undo}<button type="button" class="undo" onclick={undoLast}>Undo</button>{/if}
      {/if}
    </p>
    <button type="button" class="btn primary" onclick={onclose}>Done</button>
  {/snippet}
</Modal>

<style>
  .covers {
    display: flex;
    gap: 0.35rem;
    overflow-x: auto;
    padding-bottom: 0.2rem;
    align-items: flex-end;
    scrollbar-width: none;
  }

  .covers > :global(*) {
    flex-shrink: 0;
  }

  .more {
    align-self: center;
    padding: 0 0.3rem;
  }

  .intro {
    margin: 0.6rem 0 0.4rem;
  }

  section {
    padding: 0.9rem 0 1rem;
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  section:first-of-type {
    margin-top: 0.5rem;
  }

  h3 {
    margin: 0;
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-2);
  }

  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .rows li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.3rem 0;
    min-height: 44px;
  }

  .name {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }

  .nm {
    overflow-wrap: anywhere;
  }

  .acts {
    display: flex;
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .acts .btn {
    min-height: 34px;
    padding: 0.25em 0.7em;
  }

  .add {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    border: 1px dashed var(--border);
    background: none;
    color: var(--text-2);
    border-radius: 999px;
    padding: 0.4rem 0.9rem;
    font: inherit;
    font-size: 0.92rem;
    cursor: pointer;
  }

  .add:hover {
    color: var(--text);
    border-color: var(--text-2);
  }

  .note {
    margin: 0;
  }

  .status {
    flex: 1;
    min-width: 0;
    margin: 0;
    align-self: center;
  }

  .undo {
    border: none;
    background: none;
    padding: 0.3rem 0.4rem;
    margin: -0.3rem 0;
    color: var(--accent);
    font: inherit;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 0.2em;
    cursor: pointer;
  }
</style>
