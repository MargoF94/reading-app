<script lang="ts">
  import { BACKGROUND_FOCUS, BACKGROUND_LEVELS, BACKGROUND_STYLES, cleanBackground, NEW_BACKGROUND } from '../lib/background';
  import { coverSrc, discardCover, resizeImage, saveRepoImage } from '../lib/covers';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { AppBackground } from '../lib/types';

  // Settings → Background: a picture behind the app's pages, how it's shown and how muted.
  const bg = $derived(cleanBackground(library.settings.background));
  let preview = $state<string | null>(null);
  $effect(() => {
    const image = bg?.image;
    preview = null;
    if (!image) return;
    let current = true;
    void coverSrc(image).then((src) => {
      if (current) preview = src;
    });
    return () => {
      current = false;
    };
  });

  let input: HTMLInputElement | undefined = $state();
  let busy = $state(false);

  async function choose(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    busy = true;
    try {
      // Big enough for a computer screen, small enough to sync quickly.
      const blob = await resizeImage(file, 2400, 2400);
      const image = await saveRepoImage('images', 'background', blob);
      const old = bg?.image;
      await library.saveSettings({ background: { ...NEW_BACKGROUND, ...bg, image } });
      if (old && old !== image) await discardCover(old);
      toasts.show('Background picture set.');
    } catch {
      toasts.show('Couldn’t use this picture.', 'error');
    } finally {
      busy = false;
    }
  }

  async function remove() {
    const old = bg?.image;
    await library.saveSettings({ background: undefined });
    await discardCover(old);
    toasts.show('Background picture removed.');
  }

  function set(patch: Partial<AppBackground>) {
    if (bg) void library.saveSettings({ background: { ...bg, ...patch } });
  }
</script>

<section class="card stack" aria-labelledby="bg-heading">
  <h2 id="bg-heading">Background</h2>
  {#if bg}
    <div class="row pick">
      {#if preview}<img class="thumb" src={preview} alt="Background" />{/if}
      <div class="row buttons">
        <button type="button" class="btn" disabled={busy} onclick={() => input?.click()}>{busy ? 'Saving…' : 'Change picture…'}</button>
        <button type="button" class="btn ghost danger" disabled={busy} onclick={remove}>Remove</button>
      </div>
    </div>
    <div class="grid-2">
      <label class="field">
        <span>Style</span>
        <select value={bg.style} onchange={(e) => set({ style: e.currentTarget.value as AppBackground['style'] })}>
          {#each BACKGROUND_STYLES as s (s.value)}<option value={s.value}>{s.label}</option>{/each}
        </select>
        <span class="small muted">{bg.style === 'glass' ? 'Cards and tabs are frosted glass it shows through.' : 'Cards stay solid; it shows around them.'}</span>
      </label>
      <label class="field">
        <span>How muted</span>
        <select value={bg.level} onchange={(e) => set({ level: e.currentTarget.value as AppBackground['level'] })}>
          {#each BACKGROUND_LEVELS as l (l.value)}<option value={l.value}>{l.label}</option>{/each}
        </select>
        <span class="small muted">Faint barely shows it; Strong shows it clearly.</span>
      </label>
      <label class="field">
        <span>On a phone, show its</span>
        <select value={bg.focus} onchange={(e) => set({ focus: e.currentTarget.value as AppBackground['focus'] })}>
          {#each BACKGROUND_FOCUS as f (f.value)}<option value={f.value}>{f.label}</option>{/each}
        </select>
        <span class="small muted">An upright screen shows part of a wide picture; wider screens show all of it.</span>
      </label>
    </div>
  {:else}
    <p class="small muted" style="margin:0">A picture behind the app’s pages, muted so they stay easy to read.</p>
    <div class="row buttons">
      <button type="button" class="btn" disabled={busy} onclick={() => input?.click()}>{busy ? 'Saving…' : 'Choose a picture…'}</button>
    </div>
  {/if}
  <p class="small muted" style="margin:0">It’s saved with your library, so it shows on all your devices.</p>
  <input bind:this={input} type="file" accept="image/*" hidden onchange={choose} />
</section>

<style>
  .pick {
    gap: 0.9rem;
    align-items: center;
    flex-wrap: wrap;
  }

  .thumb {
    width: 120px;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
  }

  .buttons {
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .danger {
    color: var(--danger);
  }
</style>
