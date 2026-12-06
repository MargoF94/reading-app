<script lang="ts">
  import { router } from '../../lib/router.svelte';
  import { library } from '../../lib/store.svelte';
  import { inOrder } from '../../lib/timelines';
  import { plural } from '../../lib/util';
  import Icon from '../Icon.svelte';

  // A series' timelines, with their first events, and a new one.
  let { seriesId }: { seriesId: string } = $props();

  const timelines = $derived(library.timelines.filter((t) => t.seriesIds?.includes(seriesId)));

  async function create() {
    const t = await library.createTimeline(library.name('series', seriesId), { seriesIds: [seriesId] });
    router.go(`/timeline/${t.id}`);
  }
</script>

<section class="series-timelines">
  <div class="row head">
    <h2>Timelines</h2>
    <button type="button" class="btn small" onclick={create}><Icon name="plus" size={16} /> New timeline</button>
  </div>
  {#if timelines.length}
    <ul>
      {#each timelines as t (t.id)}
        {@const first = inOrder(t.events).slice(0, 3)}
        <li>
          <a href="#/timeline/{t.id}">
            <span class="ticon" aria-hidden="true"><Icon name="timeline" size={18} /></span>
            <span class="txt">
              <strong>{t.name}</strong>
              <span class="small muted">
                {plural(t.events.length, 'event')}{first.length ? ` · ${first.map((e) => e.title).join(' → ')}${t.events.length > 3 ? ' → …' : ''}` : ''}
              </span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="small muted hint">Keep the series’ events in order (when, who and where), and open them while you read.</p>
  {/if}
</section>

<style>
  .series-timelines {
    max-width: 760px;
    margin-top: 1.6rem;
  }

  .head {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
  }

  .hint {
    margin: 0.4rem 0 0;
  }

  ul {
    list-style: none;
    margin: 0.4rem 0 0;
    padding: 0;
  }

  a {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
    color: var(--text);
    text-decoration: none;
  }

  .ticon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    flex-shrink: 0;
    border-radius: 9px;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
