<script lang="ts">
  import { library } from '../../lib/store.svelte';
  import { eventsWhere } from '../../lib/timelines';
  import type { TimelineEvent } from '../../lib/types';

  // A character's or a place's events, from every timeline, each opening its timeline there.
  // Shown only when there are some.
  let { test }: { test: (e: TimelineEvent) => boolean } = $props();

  const refs = $derived(eventsWhere(library.timelines, test));
</script>

{#if refs.length}
  <section class="events-about">
    <div class="row head">
      <h2>Events</h2>
      <span class="muted small">{refs.length}</span>
    </div>
    <ul>
      {#each refs as { timeline, event } (`${timeline.id}:${event.id}`)}
        <li>
          <a href="#/timeline/{timeline.id}?event={event.id}">
            <span class="dot" aria-hidden="true"></span>
            <span class="txt">
              {#if event.when}<span class="when">{event.when}</span>{/if}
              <strong>{event.title}</strong>
              <span class="small muted">{timeline.name}</span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .events-about {
    max-width: 760px;
  }

  .head {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
  }

  ul {
    list-style: none;
    margin: 0.3rem 0 0;
    padding: 0;
  }

  a {
    display: flex;
    align-items: flex-start;
    gap: 0.7rem;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
    color: var(--text);
    text-decoration: none;
  }

  a:hover strong {
    color: var(--accent);
  }

  .dot {
    width: 10px;
    height: 10px;
    margin-top: 0.4rem;
    flex-shrink: 0;
    box-sizing: border-box;
    border-radius: 50%;
    border: 2px solid var(--accent);
  }

  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .when {
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--accent);
  }
</style>
