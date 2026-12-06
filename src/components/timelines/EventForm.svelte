<script lang="ts">
  import { inSeries } from '../../lib/series';
  import { library } from '../../lib/store.svelte';
  import { eventLine, inOrder, orderFor } from '../../lib/timelines';
  import { toasts } from '../../lib/toast.svelte';
  import type { Character, Item, Place, Timeline, TimelineEvent } from '../../lib/types';
  import { collator, newId } from '../../lib/util';
  import CharacterAvatar from '../characters/CharacterAvatar.svelte';
  import CharacterPicker from '../characters/CharacterPicker.svelte';
  import Icon from '../Icon.svelte';
  import PlaceAvatar from '../places/PlaceAvatar.svelte';
  import PlacePicker from '../places/PlacePicker.svelte';

  // Adding or changing an event: what happens, when, who's in it, where, and where in a book
  // it's told. From the reader, `here` fills in the book and the spot you're at.
  let {
    timeline,
    event = undefined,
    here = undefined,
    onsaved = undefined,
    onclose,
  }: {
    timeline: Timeline;
    event?: TimelineEvent;
    here?: { itemId: string; fileId?: string; cfi?: string; where?: string };
    onsaved?: (e: TimelineEvent) => void;
    onclose: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  const start = event;
  let title = $state(start?.title ?? '');
  let when = $state(start?.when ?? '');
  let note = $state(start?.note ?? '');
  let characterIds = $state<string[]>([...(start?.characterIds ?? [])]);
  let placeIds = $state<string[]>([...(start?.placeIds ?? [])]);
  // svelte-ignore state_referenced_locally
  let itemId = $state(start ? (start.itemId ?? '') : (here?.itemId ?? ''));
  // svelte-ignore state_referenced_locally
  let where = $state(start ? (start.where ?? '') : (here?.where ?? ''));
  // The spot in the book from the reader, kept while the book stays the same.
  // svelte-ignore state_referenced_locally
  const spot = start?.cfi ? { itemId: start.itemId, fileId: start.fileId, cfi: start.cfi } : here?.cfi ? here : undefined;
  let after = $state<string>('end');
  let busy = $state(false);
  let picking = $state<'who' | 'where' | null>(null);

  const characters = $derived(characterIds.map((id) => library.character(id)).filter((c): c is Character => !!c));
  const places = $derived(placeIds.map((id) => library.place(id)).filter((p): p is Place => !!p));

  // Books to choose from: the timeline's own and its series', and the one being read.
  const books = $derived.by(() => {
    const ids = new Set([...(timeline.itemIds ?? []), ...(here ? [here.itemId] : []), ...(start?.itemId ? [start.itemId] : [])]);
    for (const i of library.items) if (timeline.seriesIds?.some((s) => inSeries(i, s))) ids.add(i.id);
    return [...ids]
      .map((id) => library.item(id))
      .filter((i): i is Item => !!i)
      .sort((a, b) => collator.compare(a.title, b.title));
  });

  // Quick picks: who and where already in this timeline, and in the book.
  const book = $derived(itemId ? library.item(itemId) : undefined);
  const whoSuggested = $derived.by(() => {
    const ids = new Set([...timeline.events.flatMap((e) => e.characterIds ?? []), ...(book?.characterIds ?? [])]);
    return [...ids]
      .filter((id) => !characterIds.includes(id))
      .map((id) => library.character(id))
      .filter((c): c is Character => !!c)
      .slice(0, 8);
  });
  const whereSuggested = $derived.by(() => {
    const ids = new Set([...timeline.events.flatMap((e) => e.placeIds ?? []), ...(book?.placeIds ?? [])]);
    return [...ids]
      .filter((id) => !placeIds.includes(id))
      .map((id) => library.place(id))
      .filter((p): p is Place => !!p)
      .slice(0, 8);
  });

  const ordered = $derived(inOrder(timeline.events));

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    busy = true;
    try {
      const fresh = library.timeline(timeline.id) ?? timeline;
      const order = start ? start.order : orderFor(fresh.events, after === 'end' ? undefined : after === 'start' ? null : after);
      const next: TimelineEvent = { id: start?.id ?? newId(), title: title.trim(), order };
      if (when.trim()) next.when = when.trim();
      if (note.trim()) next.note = note.trim();
      if (characterIds.length) next.characterIds = [...characterIds];
      if (placeIds.length) next.placeIds = [...placeIds];
      if (itemId) {
        next.itemId = itemId;
        if (where.trim()) next.where = where.trim();
        if (spot?.cfi && spot.itemId === itemId) {
          next.fileId = spot.fileId;
          next.cfi = spot.cfi;
        }
      }
      const events = fresh.events.some((x) => x.id === next.id) ? fresh.events.map((x) => (x.id === next.id ? next : x)) : [...fresh.events, next];
      await library.saveTimeline({ ...fresh, events });
      onsaved?.(next);
      onclose();
    } finally {
      busy = false;
    }
  }

  async function remove() {
    if (!start) return;
    const fresh = library.timeline(timeline.id) ?? timeline;
    await library.saveTimeline({ ...fresh, events: fresh.events.filter((x) => x.id !== start.id) });
    onclose();
    toasts.show(`“${start.title}” removed.`, 'info', 6000, {
      label: 'Undo',
      run: () => {
        const now = library.timeline(timeline.id);
        if (now) void library.saveTimeline({ ...now, events: [...now.events, start] });
      },
    });
  }
</script>

<form class="event-form" onsubmit={save}>
  <label class="field">
    <span>What happens</span>
    <!-- svelte-ignore a11y_autofocus -->
    <input bind:value={title} required autocomplete="off" placeholder="e.g. The fall of the Red Keep" autofocus />
  </label>
  <label class="field">
    <span>When <span class="muted">(optional)</span></span>
    <input bind:value={when} autocomplete="off" placeholder="e.g. Year 298, 16 years before the story" />
  </label>

  <div class="field">
    <span>Who’s in it</span>
    <div class="chips">
      {#each characters as c (c.id)}
        <span class="pick">
          <CharacterAvatar character={c} name={c.name} size={22} />
          {c.name}
          <button type="button" class="x" aria-label="Take {c.name} out" onclick={() => (characterIds = characterIds.filter((id) => id !== c.id))}>
            <Icon name="close" size={13} />
          </button>
        </span>
      {/each}
      {#each whoSuggested as c (c.id)}
        <button type="button" class="pick maybe" aria-label="Add {c.name}" onclick={() => (characterIds = [...characterIds, c.id])}>
          <Icon name="plus" size={13} />
          {c.name}
        </button>
      {/each}
      <button type="button" class="pick more" onclick={() => (picking = 'who')}><Icon name="search" size={13} /> Someone else</button>
    </div>
  </div>

  <div class="field">
    <span>Where</span>
    <div class="chips">
      {#each places as p (p.id)}
        <span class="pick">
          <PlaceAvatar place={p} size={22} />
          {p.name}
          <button type="button" class="x" aria-label="Take {p.name} out" onclick={() => (placeIds = placeIds.filter((id) => id !== p.id))}>
            <Icon name="close" size={13} />
          </button>
        </span>
      {/each}
      {#each whereSuggested as p (p.id)}
        <button type="button" class="pick maybe" aria-label="Add {p.name}" onclick={() => (placeIds = [...placeIds, p.id])}>
          <Icon name="plus" size={13} />
          {p.name}
        </button>
      {/each}
      <button type="button" class="pick more" onclick={() => (picking = 'where')}><Icon name="search" size={13} /> Another place</button>
    </div>
  </div>

  <div class="grid-2">
    <label class="field">
      <span>In the book</span>
      <select bind:value={itemId}>
        <option value="">— no book —</option>
        {#each books as b (b.id)}<option value={b.id}>{b.title}</option>{/each}
      </select>
    </label>
    {#if itemId}
      <label class="field">
        <span>Where in it <span class="muted">(optional)</span></span>
        <input bind:value={where} autocomplete="off" placeholder="e.g. Chapter 3" />
      </label>
    {/if}
  </div>
  {#if itemId && spot?.cfi && spot.itemId === itemId}
    <p class="small muted spot"><Icon name="bookmark" size={14} /> The spot you’re at in the reader is kept too, to go back to it.</p>
  {/if}

  <label class="field">
    <span>Note <span class="muted">(optional)</span></span>
    <textarea bind:value={note} rows="3"></textarea>
  </label>

  {#if !start && ordered.length}
    <label class="field">
      <span>Put it</span>
      <select bind:value={after}>
        <option value="end">at the end</option>
        <option value="start">at the start</option>
        {#each ordered as e (e.id)}<option value={e.id}>after “{eventLine(e)}”</option>{/each}
      </select>
    </label>
  {/if}

  <div class="row buttons">
    <button type="submit" class="btn primary" disabled={busy}>{start ? 'Save' : 'Add event'}</button>
    <button type="button" class="btn ghost" onclick={onclose}>Cancel</button>
    {#if start}<button type="button" class="btn ghost danger" onclick={remove}>Remove</button>{/if}
  </div>
</form>

<CharacterPicker
  open={picking === 'who'}
  title="Who’s in it?"
  exclude={characterIds}
  onpick={(c) => {
    characterIds = [...characterIds, c.id];
    picking = null;
  }}
  onclose={() => (picking = null)}
/>
<PlacePicker
  open={picking === 'where'}
  title="Where does it happen?"
  exclude={placeIds}
  onpick={(p) => {
    placeIds = [...placeIds, p.id];
    picking = null;
  }}
  onclose={() => (picking = null)}
/>

<style>
  .event-form {
    display: grid;
    gap: 0.7rem;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .pick {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    border-radius: 999px;
    padding: 2px 0.55rem 2px 2px;
    font: inherit;
    font-size: 0.88rem;
  }

  .maybe,
  .more {
    padding: 0.2rem 0.65rem;
    border-style: dashed;
    color: var(--text-2);
    cursor: pointer;
  }

  .x {
    display: inline-flex;
    border: none;
    background: none;
    padding: 0;
    color: var(--text-2);
    cursor: pointer;
  }

  .spot {
    display: flex;
    align-items: flex-start;
    gap: 0.3rem;
    margin: -0.3rem 0 0;
  }

  /* The icon stays by the first line when the words wrap. */
  .spot :global(svg) {
    flex-shrink: 0;
    margin-top: 0.2em;
  }

  .buttons {
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .danger {
    color: var(--danger);
  }
</style>
