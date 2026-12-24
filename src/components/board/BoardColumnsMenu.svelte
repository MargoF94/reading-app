<script lang="ts">
  import { BOARD_COLUMNS } from '../../lib/board';
  import { library } from '../../lib/store.svelte';
  import type { BoardColumnId } from '../../lib/types';
  import Icon from '../Icon.svelte';

  // Which of the board's columns show. Kept in Settings, so every device shows the same.
  let open = $state(false);
  const hidden = $derived(new Set(library.settings.board?.hidden ?? []));
  const shownCount = $derived(BOARD_COLUMNS.filter((c) => !hidden.has(c.id)).length);

  function set(id: BoardColumnId, show: boolean) {
    const next = BOARD_COLUMNS.map((c) => c.id).filter((x) => (x === id ? !show : hidden.has(x)));
    void library.saveSettings({ board: { ...library.settings.board, hidden: next } });
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (open && e.key === 'Escape') open = false;
  }}
/>

<div
  class="cols"
  onfocusout={(e) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) open = false;
  }}
>
  <button type="button" class="btn" aria-expanded={open} aria-controls="board-columns" onclick={() => (open = !open)}>
    <Icon name="sliders" size={16} /> Columns{#if shownCount < BOARD_COLUMNS.length}<span class="n">{shownCount}/{BOARD_COLUMNS.length}</span>{/if}
  </button>
  {#if open}
    <div class="panel" id="board-columns" role="group" aria-labelledby="board-columns-title">
      <p class="ptitle" id="board-columns-title">Columns</p>
      {#each BOARD_COLUMNS as c (c.id)}
        {@const on = !hidden.has(c.id)}
        <label class="check">
          <input type="checkbox" checked={on} disabled={on && shownCount === 1} onchange={(e) => set(c.id, e.currentTarget.checked)} />
          {c.title}
        </label>
      {/each}
      <p class="small muted note">Hiding a column only hides it here: its books stay as they are. At least one column stays.</p>
    </div>
  {/if}
</div>

<style>
  .cols {
    position: relative;
  }

  .n {
    margin-left: 0.15rem;
    font-size: 0.8em;
    opacity: 0.75;
  }

  .panel {
    position: absolute;
    z-index: 40;
    top: calc(100% + 6px);
    right: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    width: min(290px, calc(100vw - 2rem));
    padding: 0.8rem 0.9rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  .ptitle {
    margin: 0 0 0.2rem;
    font-weight: 650;
  }

  .check {
    align-items: center;
    min-height: 40px;
  }

  .note {
    margin: 0.2rem 0 0;
  }
</style>
