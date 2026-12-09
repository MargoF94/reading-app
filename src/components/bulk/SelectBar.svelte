<script lang="ts">
  import { countLabel } from '../../lib/bulk';
  import type { Selection } from '../../lib/selection.svelte';
  import { library } from '../../lib/store.svelte';
  import type { Item } from '../../lib/types';
  import BulkEdit from './BulkEdit.svelte';

  // The bar at the bottom while a page is selecting: how many are ticked, tick all, and Edit.
  let { selection, visible }: { selection: Selection; visible: Item[] } = $props();

  let editing = $state(false);
  const picked = $derived([...selection.ids].map((id) => library.item(id)).filter((i): i is Item => !!i));
  const allShown = $derived(visible.length > 0 && visible.every((i) => selection.has(i.id)));

  // While it's up: room for it at the end of the page, and messages shown above it.
  $effect(() => {
    if (!selection.on) return;
    const root = document.documentElement;
    root.classList.add('selecting');
    return () => root.classList.remove('selecting');
  });

  function keydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && selection.on && !editing && !document.querySelector('dialog[open]')) selection.stop();
  }

  function toggleAll() {
    const ids = visible.map((i) => i.id);
    if (allShown) selection.drop(ids);
    else selection.add(ids);
  }
</script>

<svelte:window onkeydown={keydown} />

{#if selection.on}
  <div class="select-bar" role="region" aria-label="Selection">
    <button type="button" class="btn ghost small" onclick={() => selection.stop()}>Done</button>
    <span class="count" aria-live="polite">{picked.length ? `${countLabel(picked)} selected` : 'Tap to select'}</span>
    {#if visible.length}
      <button type="button" class="btn ghost small" onclick={toggleAll}>{allShown ? 'Select none' : 'Select all'}</button>
    {/if}
    <button type="button" class="btn primary small" disabled={!picked.length} onclick={() => (editing = true)}>Edit</button>
  </div>
  <BulkEdit items={picked} open={editing} onclose={() => (editing = false)} />
{/if}

<style>
  .select-bar {
    position: fixed;
    z-index: 25;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    min-height: calc(var(--nav-h) + env(safe-area-inset-bottom));
    padding: 0 0.6rem env(safe-area-inset-bottom);
    background: var(--surface);
    border-top: 1px solid var(--border);
  }

  .count {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    font-size: 0.92rem;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .btn {
    flex-shrink: 0;
  }

  .btn.primary {
    min-width: 4.5rem;
  }

  .btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  /* Wide screens: a floating bar over the page, clear of the side menu (and of a running timer). */
  @media (min-width: 900px) {
    .select-bar {
      left: calc(50% + 110px);
      right: auto;
      bottom: 1.2rem;
      translate: -50% 0;
      width: min(560px, calc(100% - 220px - 3rem));
      min-height: 0;
      padding: 0.5rem 0.6rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
    }

    :global(body:has(.timer-bar)) .select-bar {
      bottom: 6.5rem;
    }
  }
</style>
