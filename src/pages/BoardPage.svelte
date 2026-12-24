<script lang="ts">
  import { onMount, tick } from 'svelte';
  import BoardCard from '../components/board/BoardCard.svelte';
  import BoardColumnsMenu from '../components/board/BoardColumnsMenu.svelte';
  import ScheduleDialog from '../components/calendar/ScheduleDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import {
    BOARD_COLUMN,
    READ_SHOWN,
    WANT_SHOWN,
    canMove,
    columnOf,
    nextPlans,
    shownColumns,
    sortColumn,
    upcomingSessions,
    type BoardColumnId,
  } from '../lib/board';
  import { TYPES } from '../lib/constants';
  import { readingRemovedByUndo } from '../lib/reading';
  import { router } from '../lib/router.svelte';
  import { seriesOf } from '../lib/series';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Author, Item, Reading, ReadingSession } from '../lib/types';
  import { normalize, plural } from '../lib/util';

  // The board: your books in columns by where they stand. Drag a book (with a mouse) or use its
  // Move menu to put it in another column, and its status changes to match.

  // Filters live in the URL so Back returns to the same board.
  const q = $derived(router.route.query);
  const search = $derived(q.get('q') ?? '');
  const type = $derived(q.get('type') ?? '');
  const needle = $derived(normalize(search.trim()));

  // Planned times move on with the clock.
  let now = $state(new Date());
  $effect(() => {
    const t = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(t);
  });
  const plans = $derived(nextPlans(library.schedule, now));

  const authorsById = $derived(new Map(library.data.authors.map((a) => [a.id, a])));
  function haystack(item: Item): string {
    const authors = item.authorIds
      .map((id) => authorsById.get(id))
      .filter((a): a is Author => !!a)
      .flatMap((a) => [a.name, ...(a.altNames ?? [])]);
    return normalize(
      [item.title, item.originalTitle, item.titleReading, ...authors, ...seriesOf(item).map((s) => library.name('series', s.id))]
        .filter(Boolean)
        .join('\n'),
    );
  }

  const columns = $derived(shownColumns(library.settings.board?.hidden));
  const grouped = $derived.by(() => {
    const g: Record<BoardColumnId, Item[]> = { want: [], scheduled: [], reading: [], read: [] };
    for (const item of library.items) {
      if (type && item.type !== type) continue;
      const col = columnOf(library.status(item.id), plans.has(item.id));
      if (!col || (needle && !haystack(item).includes(needle))) continue;
      g[col].push(item);
    }
    for (const id of Object.keys(g) as BoardColumnId[]) g[id] = sortColumn(id, g[id], (x) => library.readings(x), plans);
    return g;
  });

  // Want to Read can be long: its newest first, then "Show all". Read shows the latest few.
  let allWant = $state(false);
  function cards(id: BoardColumnId): Item[] {
    const list = grouped[id];
    if (needle) return list;
    if (id === 'want' && !allWant) return list.slice(0, WANT_SHOWN);
    if (id === 'read') return list.slice(0, READ_SHOWN);
    return list;
  }
  const count = (id: BoardColumnId) => (id === 'read' && !needle ? Math.min(grouped.read.length, READ_SHOWN) : grouped[id].length);

  // ---- Moving books ----

  let planning = $state<string | null>(null);

  async function move(item: Item, from: BoardColumnId, to: BoardColumnId) {
    if (!canMove(from, to)) return;
    // Scheduled means reading time planned: plan it, and the book moves once it's saved.
    if (to === 'scheduled') {
      planning = item.id;
      return;
    }
    const before = {
      item: $state.snapshot(item) as Item,
      readings: $state.snapshot(library.readings(item.id)) as Reading[],
      sessions: [] as ReadingSession[],
    };
    const status = library.status(item.id);
    let removedPlan = false;
    if (to === 'want') {
      if (status !== 'want-to-read') {
        const r = readingRemovedByUndo(library.readings(item.id));
        if (
          r &&
          (r.log.length || r.startDate || r.finishDate) &&
          !confirm('Move back to Want to Read? This deletes the latest read-through, including its dates and progress notes.')
        )
          return;
        await library.setStatus(item, 'want-to-read');
      }
      // Its planned reading time would keep it in Scheduled.
      const upcoming = upcomingSessions(library.schedule, item.id, new Date());
      if (upcoming.length) {
        before.sessions = $state.snapshot(upcoming) as ReadingSession[];
        await library.remove('schedule', upcoming);
        removedPlan = true;
      }
    } else {
      await library.setStatus(item, to === 'reading' ? 'currently-reading' : 'read');
    }
    toasts.show(
      `Moved “${item.title}” to ${BOARD_COLUMN[to].title}${removedPlan ? ' and removed its planned reading time' : ''}.`,
      'info',
      6000,
      { label: 'Undo', run: () => void library.restoreStatus(before) },
    );
  }

  // Dragging with a mouse (touch screens use the Move menu).
  const finePointer = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  let drag = $state<{ item: Item; from: BoardColumnId } | null>(null);
  let over = $state<BoardColumnId | null>(null);

  function dragStart(e: DragEvent, item: Item, from: BoardColumnId) {
    e.dataTransfer?.setData('text/plain', item.title);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    drag = { item, from };
  }

  function dragEnd() {
    drag = null;
    over = null;
  }

  function dragOver(e: DragEvent, to: BoardColumnId) {
    if (!drag || !canMove(drag.from, to)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    over = to;
  }

  // Over anything that doesn't take the book (the gaps, a column it can't go to): no outline.
  // (Leaving a column can't be told from moving onto a card inside it, so this asks the column.)
  function dragOverPage(e: DragEvent) {
    if (drag && !e.defaultPrevented) over = null;
  }

  function drop(e: DragEvent, to: BoardColumnId) {
    e.preventDefault();
    const d = drag;
    dragEnd();
    if (d && canMove(d.from, to)) void move(d.item, d.from, to);
  }

  // ---- Phones: one column at a time, a tab for each ----

  const COLUMN_KEY = 'board-column';
  let lanes: HTMLDivElement | undefined = $state();
  let active = $state<BoardColumnId>(readColumn());

  function readColumn(): BoardColumnId {
    try {
      const v = localStorage.getItem(COLUMN_KEY);
      return v === 'want' || v === 'scheduled' || v === 'reading' || v === 'read' ? v : 'want';
    } catch {
      return 'want';
    }
  }

  function remember(id: BoardColumnId) {
    active = id;
    try {
      localStorage.setItem(COLUMN_KEY, id);
    } catch {
      /* storage blocked: it starts at the first column next time */
    }
  }

  const laneOf = (id: BoardColumnId) => lanes?.querySelector<HTMLElement>(`[data-column="${id}"]`);
  const pad = () => (lanes ? parseFloat(getComputedStyle(lanes).paddingLeft) || 0 : 0);

  function show(id: BoardColumnId, smooth = true) {
    const lane = laneOf(id);
    if (!lanes || !lane) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    lanes.scrollTo({ left: lane.offsetLeft - pad(), behavior: smooth && !reduce ? 'smooth' : 'auto' });
    remember(id);
  }

  // The tab follows the column you swipe to.
  function scrolled() {
    if (!lanes) return;
    let best: BoardColumnId | null = null;
    let dist = Infinity;
    for (const c of columns) {
      const lane = laneOf(c.id);
      if (!lane) continue;
      const d = Math.abs(lane.offsetLeft - pad() - lanes.scrollLeft);
      if (d < dist) [best, dist] = [c.id, d];
    }
    if (best && best !== active) remember(best);
  }

  // Back on the board: the column you last looked at.
  onMount(() => {
    void tick().then(() => {
      if (columns.some((c) => c.id === active)) show(active, false);
      else if (columns[0]) remember(columns[0].id);
    });
  });
</script>

<svelte:document ondragover={dragOverPage} />

<div class="board">
  <header class="head">
    <div class="title-row">
      <h1 class="view-title">Board</h1>
      <a class="btn primary small add" href="#/add"><Icon name="plus" size={16} /> Add a book</a>
    </div>
    <p class="muted small hint">
      {finePointer
        ? 'Drag a book to another column and its status changes to match. Moving one to Scheduled plans its reading time.'
        : 'Tap ⇄ on a book to move it to another column; its status changes to match.'}
    </p>
  </header>

  <div class="tools">
    <label class="fld q">
      <span class="tlabel">Search</span>
      <input
        type="search"
        placeholder="Title, author or series"
        value={search}
        oninput={(e) => router.setQuery({ q: e.currentTarget.value || undefined })}
      />
    </label>
    <label class="fld kind">
      <span class="tlabel">Type</span>
      <select value={type} onchange={(e) => router.setQuery({ type: e.currentTarget.value || undefined })}>
        <option value="">All types</option>
        {#each TYPES as t (t.value)}<option value={t.value}>{t.plural}</option>{/each}
      </select>
    </label>
    <BoardColumnsMenu />
  </div>

  {#if columns.length > 1}
    <div class="switch" role="tablist" aria-label="Columns">
      {#each columns as c (c.id)}
        <button
          type="button"
          role="tab"
          aria-selected={active === c.id}
          aria-controls="lane-{c.id}"
          class:on={active === c.id}
          onclick={() => show(c.id)}
        >
          <span>{c.title}</span>
          <span class="n">{count(c.id)}</span>
        </button>
      {/each}
    </div>
  {/if}

  <div class="lanes" bind:this={lanes} onscroll={scrolled} class:dragging={!!drag}>
    {#each columns as c (c.id)}
      {@const list = cards(c.id)}
      {@const total = grouped[c.id].length}
      <section
        class="lane lane-{c.id}"
        id="lane-{c.id}"
        data-column={c.id}
        aria-labelledby="lane-{c.id}-title"
        class:over={over === c.id}
        class:nodrop={!!drag && drag.from !== c.id && !canMove(drag.from, c.id)}
        ondragover={(e) => dragOver(e, c.id)}
        ondrop={(e) => drop(e, c.id)}
      >
        <div class="lh">
          <h2 id="lane-{c.id}-title">{c.title}</h2>
          <span class="jp" lang="ja">{c.jp}</span>
          <span class="count" aria-label="{count(c.id)} {plural(count(c.id), 'book')}">{count(c.id)}</span>
        </div>
        {#if needle && c.id === 'read'}
          <p class="ls">Matches among all the books you’ve read.</p>
        {:else if c.note}
          <p class="ls">{c.note}</p>
        {/if}
        {#each list as item (item.id)}
          <BoardCard
            {item}
            column={c.id}
            plan={plans.get(item.id)}
            draggable={finePointer}
            dragging={drag?.item.id === item.id}
            ondragstart={(e) => dragStart(e, item, c.id)}
            ondragend={dragEnd}
            onmove={(to) => move(item, c.id, to)}
          />
        {:else}
          <p class="empty">{needle || type ? 'Nothing here matches.' : c.empty}</p>
        {/each}
        {#if c.id === 'want' && !needle && total > WANT_SHOWN}
          <button type="button" class="foot" onclick={() => (allWant = !allWant)}>
            {allWant ? 'Show fewer' : `Show all ${total}`}
          </button>
        {:else if c.id === 'read' && !needle && total > READ_SHOWN}
          <a class="foot" href="#/library?status=read&sort=read{type ? `&type=${type}` : ''}">All {total} read</a>
        {/if}
      </section>
    {/each}
  </div>
</div>

<ScheduleDialog open={!!planning} itemId={planning ?? undefined} onclose={() => (planning = null)} />

<style>
  .board {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .head {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .title-row h1 {
    margin: 0;
  }

  .hint {
    margin: 0;
    max-width: 70ch;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.6rem 0.9rem;
  }

  .fld {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .fld.q {
    flex: 1 1 240px;
    max-width: 360px;
  }

  .fld.kind {
    width: 150px;
  }

  .tlabel {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--text-2);
  }

  /* The columns: side by side, scrolling sideways when they don't fit. */
  .lanes {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 18px;
    overflow-x: auto;
    padding: 4px 4px 16px;
    scroll-snap-type: x proximity;
  }

  .lane {
    position: relative;
    display: flex;
    flex: 1 0 252px;
    flex-direction: column;
    gap: 0.7rem;
    max-width: 380px;
    min-height: 240px;
    padding: 0.2rem;
    border-radius: var(--radius);
    scroll-snap-align: start;
    transition: opacity 0.15s;
  }

  .lane.over {
    outline: 3px dashed var(--accent);
    outline-offset: 4px;
  }

  .lane.nodrop {
    opacity: 0.5;
  }

  .lh {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.45rem 0.7rem;
    border-radius: var(--radius-sm);
    background: var(--surface);
    border: 1px solid var(--border);
  }

  .lh h2 {
    margin: 0;
    font-size: 1.05rem;
  }

  /* The Japanese subtitles are part of the Task Hub look. */
  .jp {
    display: none;
  }

  .count {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 28px;
    height: 28px;
    padding: 0 0.4rem;
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 0.85rem;
    font-weight: 650;
  }

  .lane-reading .lh {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-contrast);
  }

  .lane-reading .count {
    background: var(--accent-contrast);
    color: var(--accent);
  }

  .ls {
    margin: -0.35rem 0 0;
    font-size: 0.8rem;
    color: var(--text-2);
  }

  .empty {
    margin: 0;
    padding: 0.9rem 0.7rem;
    border: 1px dashed var(--border);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--surface) 70%, transparent);
    color: var(--text-2);
    font-size: 0.85rem;
    text-align: center;
  }

  .foot {
    align-self: flex-start;
    padding: 0.2rem 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 0.9rem;
    font-weight: 600;
    text-decoration: none;
  }

  .foot:hover {
    text-decoration: underline;
  }

  /* Tabs for the columns: phones only. */
  .switch {
    display: none;
  }

  @media (max-width: 759.98px) {
    .title-row .add {
      padding-inline: 0.6em;
    }

    /* Room for the columns: the fields say what they are without labels above them. */
    .tlabel {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }

    .tools {
      gap: 0.5rem;
    }

    .fld.q {
      flex-basis: 100%;
      max-width: none;
    }

    .fld.kind {
      flex: 1;
    }

    .switch {
      position: sticky;
      z-index: 6;
      top: var(--sat);
      display: flex;
      gap: 0.35rem;
      margin: 0 -1rem;
      padding: 0.45rem 1rem;
      overflow-x: auto;
      scrollbar-width: none;
      background: color-mix(in srgb, var(--bg) 92%, transparent);
      -webkit-backdrop-filter: blur(10px);
      backdrop-filter: blur(10px);
    }

    .switch::-webkit-scrollbar {
      display: none;
    }

    .switch button {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      min-height: 40px;
      padding: 0 0.8rem;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: var(--text);
      font-size: 0.9rem;
      white-space: nowrap;
    }

    .switch button.on {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-contrast);
      font-weight: 600;
    }

    .switch .n {
      font-size: 0.8rem;
      opacity: 0.8;
    }

    /* One column fills the screen, with a peek at the next; swipe between them. */
    .lanes {
      margin: 0 -1rem;
      padding: 4px 1rem 16px;
      scroll-padding-inline: 1rem;
      scroll-snap-type: x mandatory;
      gap: 12px;
      scrollbar-width: none;
    }

    .lanes::-webkit-scrollbar {
      display: none;
    }

    .lane {
      flex: 0 0 calc(100vw - 3.25rem);
      max-width: none;
    }
  }
</style>
