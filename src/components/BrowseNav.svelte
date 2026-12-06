<script lang="ts">
  import { BROWSE_KINDS } from '../lib/browse';

  // Row of links to the browse pages; scrolls sideways on narrow screens.
  let { current = '' }: { current?: string } = $props();
  const links = [
    { href: '#/library', label: 'All', key: 'library' },
    { href: '#/lists', label: 'Lists', key: 'lists' },
    ...BROWSE_KINDS.filter((k) => k.kind !== 'fictags').flatMap((k) => [
      { href: `#/browse/${k.kind}`, label: k.label, key: k.kind as string },
      // Places and timelines have their own pages, next to characters.
      ...(k.kind === 'characters'
        ? [
            { href: '#/browse/places', label: 'Places', key: 'places' },
            { href: '#/browse/timelines', label: 'Timelines', key: 'timelines' },
          ]
        : []),
    ]),
  ];
</script>

<nav class="browse-nav" aria-label="Browse">
  {#each links as l (l.key)}
    <a href={l.href} class="chip" class:accent={current === l.key} aria-current={current === l.key ? 'page' : undefined}>
      {l.label}
    </a>
  {/each}
</nav>

<style>
  .browse-nav {
    display: flex;
    gap: 0.4rem;
    overflow-x: auto;
    padding-bottom: 0.3rem;
    margin-bottom: 1rem;
    scrollbar-width: thin;
  }

  .browse-nav a {
    white-space: nowrap;
    padding: 0.35em 0.9em;
  }
</style>
