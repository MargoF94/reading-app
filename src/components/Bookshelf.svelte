<script lang="ts">
  import { untrack } from 'svelte';
  import { TYPES } from '../lib/constants';
  import { coverColour, knownCoverColour, type Rgb } from '../lib/coverColour';
  import { coverSrc } from '../lib/covers';
  import { clothColour, spineAuthor, spineInk, spineSize, spineTitle } from '../lib/shelf';
  import { library } from '../lib/store.svelte';
  import type { Item } from '../lib/types';

  // The library as books on wooden shelves: a shelf (or more) for each type, every book a
  // spine. What you're reading stands pulled out a little, with a bookmark ribbon.
  let { items }: { items: Item[] } = $props();

  const groups = $derived(TYPES.map((t) => ({ ...t, items: items.filter((i) => i.type === t.value) })).filter((g) => g.items.length));

  // Cover colours, by cover address, as they're worked out (remembered on this device).
  let colours = $state<Record<string, Rgb | null>>({});
  $effect(() => {
    const urls = [...new Set(items.map((i) => i.coverUrl).filter((u): u is string => !!u))];
    untrack(() => {
      for (const url of urls) {
        if (url in colours) continue;
        const known = knownCoverColour(url);
        colours[url] = known ?? null;
        if (known === undefined) void coverColour(url, coverSrc).then((c) => (colours[url] = c));
      }
    });
  });

  const colourOf = (item: Item): Rgb => (item.coverUrl && colours[item.coverUrl]) || clothColour(item);
  const authorOf = (item: Item) => spineAuthor(library.name('authors', item.authorIds[0] ?? ''));
</script>

<div class="shelves">
  {#each groups as g (g.value)}
    <h2 class="shelf-label">{g.plural} · {g.items.length}</h2>
    <div class="shelf">
      {#each g.items as item (item.id)}
        {@const size = spineSize(item)}
        {@const c = colourOf(item)}
        {@const reading = library.status(item.id) === 'currently-reading'}
        {@const author = authorOf(item)}
        <div class="slot">
          <a
            class="spine"
            class:pull={reading}
            href="#/item/{item.id}"
            title="{item.title}{author ? ` · ${library.authorNames(item)}` : ''}"
            aria-label="{item.title}{author ? `, by ${library.authorNames(item)}` : ''}{reading ? ', currently reading' : ''}"
            style:width="{size.width}px"
            style:height="{size.height}px"
            style:background-color="rgb({c[0]} {c[1]} {c[2]})"
            style:color={spineInk(c)}
          >
            {#if reading}<span class="ribbon" aria-hidden="true"></span>{/if}
            <span class="t" lang={item.language} aria-hidden="true">{spineTitle(item.title)}</span>
            {#if author}<span class="a" aria-hidden="true">{author}</span>{/if}
          </a>
        </div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .shelves {
    margin-top: 0.4rem;
  }

  .shelf-label {
    margin: 0.4rem 0 0.5rem 8px;
    font-size: 0.78rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-2);
  }

  /* Rows of books, each standing on a wooden plank (drawn under every 210px-high row). */
  .shelf {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    column-gap: 3px;
    row-gap: 46px;
    padding: 0 8px 46px;
    background: linear-gradient(
        to bottom,
        transparent 210px,
        #b8885a 210px,
        #8a5f3a 224px,
        rgb(0 0 0 / 0.16) 224px,
        transparent 236px
      )
      0 0 / 100% 256px repeat-y;
  }

  .slot {
    height: 210px;
    display: flex;
    align-items: flex-end;
  }

  .spine {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: center;
    padding: 10px 0 8px;
    box-sizing: border-box;
    border-radius: 3px 3px 1px 1px;
    text-decoration: none;
    overflow: hidden;
    transition: transform 0.15s;
    box-shadow:
      inset 3px 0 4px rgb(255 255 255 / 0.12),
      inset -4px 0 6px rgb(0 0 0 / 0.18),
      0 1px 2px rgb(0 0 0 / 0.25);
  }

  .spine:hover,
  .spine:focus-visible {
    transform: translateY(-6px);
  }

  .spine:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  /* What you're reading: pulled out a little, with a bookmark ribbon. */
  .spine.pull {
    transform: translateY(-10px);
    padding-top: 30px;
  }

  .spine.pull:hover,
  .spine.pull:focus-visible {
    transform: translateY(-14px);
  }

  .ribbon {
    position: absolute;
    top: -2px;
    right: 5px;
    width: 7px;
    height: 26px;
    background: #d84a3a;
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
  }

  /* The title takes the room the author's name leaves, ending in "…" when it doesn't fit. */
  .t {
    flex: 0 1 auto;
    min-height: 0;
    writing-mode: vertical-rl;
    font: 600 12.5px/1.1 var(--font-serif);
    letter-spacing: 0.02em;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* Upright CJK: fonts made for vertical writing first (others can run characters together). */
  .t:lang(ja),
  .t:lang(zh),
  .t:lang(ko) {
    font-family: 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', 'Noto Serif JP', 'IPAPMincho', 'Hiragino Sans',
      'Noto Sans CJK JP', 'IPAPGothic', 'IPAGothic', sans-serif;
    font-weight: 400;
    font-size: 14px;
    letter-spacing: 0.12em;
  }

  .a {
    flex: none;
    margin-top: 6px;
    writing-mode: vertical-rl;
    max-height: 70px;
    overflow: hidden;
    font: 600 9px system-ui, sans-serif;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    opacity: 0.8;
  }
</style>
