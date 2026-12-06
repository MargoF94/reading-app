<script lang="ts">
  import { characterHref } from '../../lib/characters';
  import { library } from '../../lib/store.svelte';
  import { inOrder, moveEvent } from '../../lib/timelines';
  import type { Character, Place, Timeline, TimelineEvent } from '../../lib/types';
  import CharacterAvatar from '../characters/CharacterAvatar.svelte';
  import Icon from '../Icon.svelte';
  import PlaceAvatar from '../places/PlaceAvatar.svelte';
  import EventForm from './EventForm.svelte';

  // A timeline's events down a line, in order: when, what, who, where, and where in a book.
  // In the reader, events in the open book can be gone to; elsewhere they open the reader there.
  let {
    timeline,
    show = undefined,
    reorder = false,
    highlight = undefined,
    reader = undefined,
  }: {
    timeline: Timeline;
    /** Only the events this keeps (a filter). */
    show?: (e: TimelineEvent) => boolean;
    /** Up and down buttons on each event. */
    reorder?: boolean;
    /** An event to bring into view. */
    highlight?: string;
    /** In the reader: the open book, and going to a spot in it. */
    reader?: { itemId: string; fileId: string; ongo: (cfi: string) => void };
  } = $props();

  const all = $derived(inOrder(timeline.events));
  const list = $derived(show ? all.filter(show) : all);
  let editing = $state<string | null>(null);

  const who = (e: TimelineEvent) => (e.characterIds ?? []).map((id) => library.character(id)).filter((c): c is Character => !!c);
  const where = (e: TimelineEvent) => (e.placeIds ?? []).map((id) => library.place(id)).filter((p): p is Place => !!p);

  /** The reader at the event's spot, when its book still has that file. */
  function readerLink(e: TimelineEvent): string | undefined {
    if (!e.itemId || !e.fileId || !e.cfi) return undefined;
    return library.item(e.itemId)?.files?.some((f) => f.id === e.fileId) ? `#/read/${e.itemId}/${e.fileId}?at=${encodeURIComponent(e.cfi)}` : undefined;
  }

  async function move(id: string, by: -1 | 1) {
    const fresh = library.timeline(timeline.id) ?? timeline;
    await library.saveTimeline({ ...fresh, events: moveEvent(fresh.events, id, by) });
  }

  // Bring the chosen event into view once it's shown.
  let listEl: HTMLOListElement | undefined = $state();
  $effect(() => {
    if (highlight && listEl) listEl.querySelector(`[data-event="${highlight}"]`)?.scrollIntoView({ block: 'center' });
  });
</script>

{#if list.length}
  <ol class="events" bind:this={listEl}>
    {#each list as e (e.id)}
      {@const book = e.itemId ? library.item(e.itemId) : undefined}
      {@const here = reader && e.itemId === reader.itemId && e.fileId === reader.fileId && e.cfi ? e.cfi : undefined}
      {@const link = here ? undefined : readerLink(e)}
      {@const i = all.indexOf(e)}
      <li class="event" class:lit={highlight === e.id} data-event={e.id}>
        <span class="dot" aria-hidden="true"></span>
        {#if editing === e.id}
          <div class="card body"><EventForm {timeline} event={e} onclose={() => (editing = null)} /></div>
        {:else}
          <div class="card body">
            <div class="top">
              <div class="what">
                {#if e.when}<span class="when">{e.when}</span>{/if}
                <strong>{e.title}</strong>
              </div>
              <span class="acts">
                {#if reorder}
                  <button type="button" class="btn ghost icon small" aria-label="Move “{e.title}” earlier" disabled={i === 0} onclick={() => move(e.id, -1)}>
                    <Icon name="up" size={16} />
                  </button>
                  <button
                    type="button"
                    class="btn ghost icon small"
                    aria-label="Move “{e.title}” later"
                    disabled={i === all.length - 1}
                    onclick={() => move(e.id, 1)}
                  >
                    <Icon name="chevron" size={16} />
                  </button>
                {/if}
                <button type="button" class="btn ghost icon small" aria-label="Change “{e.title}”" onclick={() => (editing = e.id)}>
                  <Icon name="edit" size={15} />
                </button>
              </span>
            </div>
            {#if who(e).length || where(e).length}
              <div class="tags">
                {#each who(e) as c (c.id)}
                  <svelte:element this={reader ? 'span' : 'a'} class="tag" href={reader ? undefined : characterHref(c)}>
                    <CharacterAvatar character={c} name={c.name} size={20} />
                    {c.name}
                  </svelte:element>
                {/each}
                {#each where(e) as p (p.id)}
                  <svelte:element this={reader ? 'span' : 'a'} class="tag" href={reader ? undefined : `#/place/${p.id}`}>
                    <PlaceAvatar place={p} size={20} />
                    {p.name}
                  </svelte:element>
                {/each}
              </div>
            {/if}
            {#if book}
              <div class="book small">
                <span class="muted"><Icon name="book" size={14} /> {book.title}{e.where ? ` · ${e.where}` : ''}</span>
                {#if here}
                  <button type="button" class="btn ghost small go" onclick={() => reader?.ongo(here)}>Go to it</button>
                {:else if link}
                  <a class="go" href={link}>Open in the reader</a>
                {/if}
              </div>
            {/if}
            {#if e.note}<p class="note small">{e.note}</p>{/if}
          </div>
        {/if}
      </li>
    {/each}
  </ol>
{/if}

<style>
  /* A line down the left, with a dot for each event. */
  .events {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 0 0 0 1.5rem;
  }

  .events::before {
    content: '';
    position: absolute;
    left: 0.5rem;
    top: 0.5rem;
    bottom: 0.5rem;
    width: 2px;
    border-radius: 2px;
    background: var(--border);
  }

  .event {
    position: relative;
    padding: 0.35rem 0;
  }

  .dot {
    position: absolute;
    left: calc(-1.5rem + 0.5rem + 1px - 6px);
    top: 1.15rem;
    width: 12px;
    height: 12px;
    box-sizing: border-box;
    border-radius: 50%;
    background: var(--bg);
    border: 2px solid var(--accent);
  }

  .lit .dot {
    background: var(--accent);
  }

  .lit .body {
    border-color: var(--accent);
  }

  .body {
    display: grid;
    gap: 0.4rem;
    padding: 0.7rem 0.85rem;
    min-width: 0;
  }

  .top {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
  }

  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow-wrap: anywhere;
  }

  .when {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--accent);
  }

  .what strong {
    font-size: 1.02rem;
  }

  .acts {
    display: flex;
    flex-shrink: 0;
    margin: -0.3rem -0.4rem 0 0;
  }

  .acts .btn:disabled {
    opacity: 0.3;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .tag {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 1px 0.55rem 1px 1px;
    font-size: 0.85rem;
    color: var(--text);
    text-decoration: none;
  }

  a.tag:hover {
    border-color: var(--accent);
  }

  .book {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem 0.6rem;
  }

  .book .muted {
    display: inline-flex;
    align-items: flex-start;
    gap: 0.3rem;
    overflow-wrap: anywhere;
  }

  /* The book icon stays by the first line when the words wrap. */
  .book .muted :global(svg) {
    flex-shrink: 0;
    margin-top: 0.15em;
  }

  .go {
    font-weight: 600;
  }

  button.go {
    min-height: 0;
    padding: 0.1rem 0.5rem;
    color: var(--accent);
  }

  .note {
    margin: 0;
    color: var(--text-2);
    white-space: pre-wrap;
  }
</style>
