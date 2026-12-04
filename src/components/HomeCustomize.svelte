<script lang="ts">
  import { tick } from 'svelte';
  import { HOME_SECTIONS, homeLayout, isDefaultHome, moveSection, showSection, type HomeSection, type HomeSectionId } from '../lib/home';
  import { library } from '../lib/store.svelte';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  // Choose what Home shows, and in what order. Each change is saved (and synced) straight away.
  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const layout = $derived(homeLayout(library.settings.homeSections));
  const info = (id: HomeSectionId) => HOME_SECTIONS.find((s) => s.id === id)!;

  function save(next: HomeSection[] | undefined) {
    void library.saveSettings({ homeSections: next });
  }

  let list: HTMLOListElement | undefined = $state();

  async function move(id: HomeSectionId, by: -1 | 1) {
    await library.saveSettings({ homeSections: moveSection(layout, id, by) });
    await tick();
    // Keep the keyboard on the section that moved (its other arrow once it reaches the end).
    const arrow = (dir: string) => list?.querySelector<HTMLButtonElement>(`button[data-move="${id}:${dir}"]`);
    const same = arrow(by < 0 ? 'up' : 'down');
    (same && !same.disabled ? same : arrow(by < 0 ? 'down' : 'up'))?.focus();
  }
</script>

<Modal {open} title="Customize Home" {onclose}>
  <p class="small muted intro">Choose what Home shows, and in what order. A section only appears when there’s something in it.</p>
  <ol class="sections" bind:this={list}>
    {#each layout as s, i (s.id)}
      {@const sec = info(s.id)}
      <li class:off={s.hidden}>
        <label class="check">
          <input type="checkbox" checked={!s.hidden} onchange={(e) => save(showSection(layout, s.id, e.currentTarget.checked))} />
          <span class="txt">
            <strong>{sec.label}</strong>
            <span class="small muted">{sec.about}</span>
          </span>
        </label>
        <span class="moves">
          <button
            type="button"
            class="btn ghost icon small"
            aria-label="Move {sec.label} up"
            data-move="{s.id}:up"
            disabled={i === 0}
            onclick={() => move(s.id, -1)}
          >
            <Icon name="up" size={18} />
          </button>
          <button
            type="button"
            class="btn ghost icon small"
            aria-label="Move {sec.label} down"
            data-move="{s.id}:down"
            disabled={i === layout.length - 1}
            onclick={() => move(s.id, 1)}
          >
            <Icon name="chevron" size={18} />
          </button>
        </span>
      </li>
    {/each}
  </ol>
  {#snippet footer()}
    <div class="row foot">
      <button type="button" class="btn ghost" disabled={isDefaultHome(layout)} onclick={() => save(undefined)}>Reset to default</button>
      <button type="button" class="btn primary" onclick={onclose}>Done</button>
    </div>
  {/snippet}
</Modal>

<style>
  .intro {
    margin: 0 0 0.6rem;
  }

  .sections {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0;
    border-bottom: 1px solid var(--border);
  }

  .check {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    cursor: pointer;
  }

  .check input {
    width: 1.15rem;
    height: 1.15rem;
    flex-shrink: 0;
    accent-color: var(--accent);
  }

  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .off .txt strong {
    color: var(--text-2);
    font-weight: 500;
  }

  .moves {
    display: flex;
    flex-shrink: 0;
  }

  .moves .btn:disabled {
    opacity: 0.3;
  }

  .foot {
    width: 100%;
    justify-content: space-between;
    gap: 0.5rem;
  }
</style>
