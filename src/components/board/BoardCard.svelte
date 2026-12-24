<script lang="ts">
  import { BOARD_COLUMN, movesFrom, type BoardColumnId } from '../../lib/board';
  import { FORMAT_LABEL, TYPE_LABEL } from '../../lib/constants';
  import { activeReading, entryLabel, entryPercent, lastFinishDate, latestEntry } from '../../lib/reading';
  import { addDays } from '../../lib/schedule';
  import { seriesOf } from '../../lib/series';
  import { library } from '../../lib/store.svelte';
  import type { Item } from '../../lib/types';
  import { today } from '../../lib/util';
  import Cover from '../Cover.svelte';
  import Icon from '../Icon.svelte';

  // One book on the board: a card that opens the book, can be dragged to another column (with a
  // mouse), or moved with its Move menu (anywhere, touch and keyboard included).
  let {
    item,
    column,
    plan = undefined,
    draggable = false,
    dragging = false,
    ondragstart,
    ondragend,
    onmove,
  }: {
    item: Item;
    column: BoardColumnId;
    /** Its next planned reading time (Scheduled). */
    plan?: Date;
    draggable?: boolean;
    dragging?: boolean;
    ondragstart: (e: DragEvent) => void;
    ondragend: () => void;
    onmove: (to: BoardColumnId) => void;
  } = $props();

  const series = $derived(
    seriesOf(item)
      .map((s) => [library.name('series', s.id), s.number ? `#${s.number}` : ''].filter(Boolean).join(' '))
      .filter(Boolean)[0],
  );
  const authors = $derived(library.authorNames(item));
  const kind = $derived(item.type !== 'book' ? TYPE_LABEL[item.type] : item.book?.format ? FORMAT_LABEL[item.book.format] : '');
  const readings = $derived(library.readings(item.id));
  const entry = $derived(column === 'reading' ? latestEntry(activeReading(readings)) : undefined);
  const percent = $derived(column === 'reading' ? (entryPercent(item, entry) ?? 0) : undefined);
  const finished = $derived(column === 'read' ? lastFinishDate(readings) : undefined);

  const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const planDay = $derived(plan ? day(plan) : '');
  const planLabel = $derived.by(() => {
    if (!plan) return '';
    const t = today();
    const when = planDay === t ? 'Today' : planDay === addDays(t, 1) ? 'Tomorrow' : WEEKDAY.format(plan);
    return `${when} ${TIME.format(plan)}`;
  });
  const finishedLabel = $derived(finished ? `Finished ${SHORT.format(new Date(`${finished}T12:00:00`))}` : '');

  let menu = $state(false);
  const targets = $derived(movesFrom(column));
  // What moving there does, under each choice.
  const verb = (to: BoardColumnId) =>
    to === 'scheduled'
      ? 'Plan its reading time'
      : to === 'reading'
        ? column === 'read'
          ? 'Read it again, starting today'
          : 'Start it today'
        : to === 'read'
          ? 'Finished today'
          : column === 'scheduled'
            ? 'Remove its planned reading time'
            : 'Not reading it after all';
</script>

<article
  class="bcard col-{column}"
  class:dragging
  class:menu-open={menu}
  draggable={draggable ? 'true' : undefined}
  {ondragstart}
  {ondragend}
  aria-label={item.title}
>
  <a class="body" href="#/item/{item.id}" draggable="false">
    <Cover {item} width={46} />
    <span class="txt">
      {#if series}<span class="src">{series}</span>{/if}
      <span class="t">{item.title}</span>
      {#if authors}<span class="by">{authors}</span>{/if}
      <span class="chips">
        {#if planLabel}<span class="chip plan" class:today={planDay === today()}><Icon name="calendar" size={11} /> {planLabel}</span>{/if}
        {#if entry}<span class="chip">{entryLabel(item, entry)}</span>{:else if column === 'reading'}<span class="chip">Not started</span>{/if}
        {#if finishedLabel}<span class="chip done"><Icon name="check" size={11} /> {finishedLabel}</span>{/if}
        {#if column === 'read' && item.rating}<span class="chip">★ {item.rating}</span>{/if}
        {#if kind}<span class="chip">{kind}</span>{/if}
      </span>
      {#if percent !== undefined}
        <span class="bar" role="img" aria-label="{Math.round(percent)}% read"><i style:width="{percent}%"></i></span>
      {/if}
    </span>
  </a>
  <div
    class="mv"
    onfocusout={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) menu = false;
    }}
  >
    <button
      type="button"
      class="move"
      aria-label="Move “{item.title}”"
      title="Move to another column"
      aria-haspopup="menu"
      aria-expanded={menu}
      onclick={() => (menu = !menu)}
      onkeydown={(e) => {
        if (e.key === 'Escape' && menu) {
          e.stopPropagation();
          menu = false;
        }
      }}
    >
      <Icon name="move" size={16} />
    </button>
    {#if menu}
      <div class="menu" role="menu" aria-label="Move to">
        <span class="mhead">Move to</span>
        {#each targets as to (to)}
          <button
            type="button"
            role="menuitem"
            onclick={() => {
              menu = false;
              onmove(to);
            }}
            onkeydown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                menu = false;
              }
            }}
          >
            <span class="mt">{BOARD_COLUMN[to].title}</span>
            <span class="mv-sub">{verb(to)}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
</article>

<style>
  .bcard {
    position: relative;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    transition: opacity 0.15s;
  }

  .bcard[draggable='true'] {
    cursor: grab;
  }

  .bcard:hover {
    border-color: color-mix(in srgb, var(--text) 35%, var(--border));
  }

  .bcard.dragging {
    opacity: 0.45;
  }

  .bcard.menu-open {
    z-index: 5;
  }

  .body {
    display: flex;
    gap: 0.75rem;
    padding: 0.7rem 2.6rem 0.75rem 0.7rem;
    color: inherit;
    text-decoration: none;
  }

  .body :global(.cover) {
    flex-shrink: 0;
    align-self: flex-start;
  }

  .txt {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
    flex: 1;
  }

  .src {
    font-size: 0.75rem;
    color: var(--text-2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .t {
    font-weight: 650;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .by {
    font-size: 0.85rem;
    color: var(--text-2);
    overflow-wrap: anywhere;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin-top: 0.25rem;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
    padding: 0.05em 0.5em;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--text-2);
    font-size: 0.75rem;
    line-height: 1.6;
    white-space: nowrap;
  }

  .chip.plan.today {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 650;
  }

  .bar {
    display: block;
    height: 4px;
    margin-top: 0.4rem;
    border-radius: 2px;
    background: var(--surface-2);
    overflow: hidden;
  }

  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .mv {
    position: absolute;
    top: 0.35rem;
    right: 0.35rem;
  }

  .move {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--text-2);
  }

  .move:hover,
  .move[aria-expanded='true'] {
    background: var(--surface-2);
    color: var(--text);
  }

  .menu {
    position: absolute;
    z-index: 30;
    top: calc(100% + 4px);
    right: 0;
    display: flex;
    flex-direction: column;
    min-width: 13rem;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow);
  }

  .mhead {
    padding: 0.35rem 0.6rem 0.2rem;
    font-size: 0.75rem;
    font-weight: 650;
    color: var(--text-2);
  }

  .menu button {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.05rem;
    min-height: 44px;
    padding: 0.4rem 0.6rem;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--text);
    text-align: left;
  }

  .menu button:hover,
  .menu button:focus-visible {
    background: var(--surface-2);
  }

  .mt {
    font-weight: 600;
  }

  .mv-sub {
    font-size: 0.8rem;
    color: var(--text-2);
  }
</style>
