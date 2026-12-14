<script lang="ts">
  import type { ItemDraft } from '../lib/drafts';
  import { draftFromFile } from '../lib/import/payload';
  import { ao3EpubFromFile } from '../lib/import/ao3Epub';
  import Icon from './Icon.svelte';

  // Reads an AO3 EPUB or HTML download (or a saved page), or a Wattpad story's EPUB, and hands the fic's details over.
  let { onimport }: { onimport: (draft: ItemDraft, file: File) => void } = $props();

  let input: HTMLInputElement | undefined = $state();
  let message = $state('');

  async function read(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    message = '';
    try {
      const draft = await draftFromFile(file);
      if (draft.type !== 'fic') throw new Error('That file is a book page, not an AO3 or Wattpad fic.');
      const epub = /\.epub$/i.test(file.name) ? undefined : await ao3EpubFromFile(file).catch(() => undefined);
      onimport(draft, epub ?? file);
      message = /\.epub$/i.test(file.name)
        ? `Filled in from the ${draft.fic?.site === 'wattpad' ? 'Wattpad' : 'AO3'} EPUB. Check the details below.`
        : `Filled in from the AO3 page${epub ? `, and made “${epub.name}” from it to read here` : ''}. Check the details below.`;
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    } finally {
      if (input) input.value = '';
    }
  }
</script>

<div class="card fic-import">
  <div class="row">
    <div class="grow">
      <span class="label">Fill in from AO3 or Wattpad</span>
      <p class="small muted">
        On AO3, open the fic and use <strong>Download → EPUB</strong> or <strong>HTML</strong>, or save the page from
        your browser. Then choose the file; an HTML file is made into an EPUB too. The <a href="#/import">AO3 bookmarklet</a> does it in one click.
        A Wattpad story’s EPUB works too.
      </p>
    </div>
    <button type="button" class="btn" onclick={() => input?.click()}>
      <Icon name="upload" size={18} /> Choose file
    </button>
  </div>
  <input bind:this={input} type="file" accept=".epub,.html,.htm,application/epub+zip,text/html" hidden onchange={read} />
  {#if message}<p class="small msg" role="status">{message}</p>{/if}
</div>

<style>
  .fic-import {
    padding: 0.8rem 1rem;
  }

  .row {
    flex-wrap: nowrap;
    align-items: center;
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  p {
    margin: 0.2rem 0 0;
  }

  .msg {
    margin-top: 0.6rem;
  }

  @media (max-width: 480px) {
    .row {
      flex-wrap: wrap;
    }
  }
</style>
