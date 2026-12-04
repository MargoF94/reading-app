<script lang="ts">
  import { characterHref } from '../../lib/characters';
  import { connectionsAmong } from '../../lib/connections';
  import { library } from '../../lib/store.svelte';
  import type { Character, Item } from '../../lib/types';
  import { collator } from '../../lib/util';
  import CharacterAvatar from './CharacterAvatar.svelte';

  // A series' characters (from its books' character lists and its fics' character tags), most
  // often seen first, and the connections among them.
  let { items }: { items: Item[] } = $props();

  const ids = $derived(new Set(items.map((i) => i.id)));
  const cast = $derived(
    library.characterIndex
      .map((entry) => ({ entry, count: entry.items.filter((i) => ids.has(i.id)).length }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count || collator.compare(a.entry.name, b.entry.name)),
  );
  const pairs = $derived(connectionsAmong(cast.map((x) => x.entry.character).filter((c): c is Character => !!c)));
</script>

{#if cast.length}
  <section class="cast">
    <div class="row head">
      <h2>Characters</h2>
      <span class="muted small">{cast.length}</span>
    </div>
    <div class="chips">
      {#each cast as { entry, count } (entry.character?.id ?? entry.key)}
        <a class="cchip" href={characterHref(entry.character, entry.name)} title="In {count} of {items.length}">
          <CharacterAvatar character={entry.character} name={entry.name} size={24} />
          {entry.name}
        </a>
      {/each}
    </div>
    {#if pairs.length}
      <h3>Connections</h3>
      <ul class="pairs">
        {#each pairs as p (`${p.left.id}|${p.right.id}|${p.label}`)}
          <li>
            <a class="side left" href={characterHref(p.left)}>
              <span class="nm">{p.left.name}</span>
              <CharacterAvatar character={p.left} name={p.left.name} size={32} />
            </a>
            <span class="mid">
              <span class="pill">{p.label}</span>
              {#if p.note}<span class="small muted">{p.note}</span>{/if}
            </span>
            <a class="side right" href={characterHref(p.right)}>
              <CharacterAvatar character={p.right} name={p.right.name} size={32} />
              <span class="nm">{p.right.name}</span>
            </a>
          </li>
        {/each}
      </ul>
    {:else if cast.length > 1}
      <p class="small muted hint">How they’re related (family, partners, rivals…) shows here. Add connections on a character’s page.</p>
    {/if}
  </section>
{/if}

<style>
  .cast {
    max-width: 760px;
    margin-top: 1.8rem;
  }

  .head {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.5rem;
  }

  .cchip {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: 999px;
    padding: 2px 0.7rem 2px 2px;
    font-size: 0.9rem;
    color: var(--text);
    text-decoration: none;
  }

  .cchip:hover {
    border-color: var(--accent);
  }

  h3 {
    margin: 1.1rem 0 0.2rem;
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-2);
  }

  .hint {
    margin: 0.7rem 0 0;
  }

  .pairs {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  /* "Arthur — parent of — Lily": the names either side of what connects them. */
  .pairs li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 0.6rem;
    padding: 0.45rem 0;
    border-bottom: 1px solid var(--border);
  }

  .side {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    color: var(--text);
    text-decoration: none;
  }

  .side.left {
    justify-content: flex-end;
    text-align: right;
  }

  .side:hover .nm {
    color: var(--accent);
  }

  .nm {
    font-weight: 600;
    overflow-wrap: anywhere;
    min-width: 0;
  }

  .mid {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    max-width: 11rem;
  }

  .pill {
    padding: 0.1rem 0.7rem;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.85rem;
    font-weight: 600;
  }

  /* On phones: each name under its picture, so longer names don't break beside it. */
  @media (max-width: 560px) {
    .side,
    .side.left {
      flex-direction: column;
      justify-content: flex-start;
      gap: 0.25rem;
      text-align: center;
    }

    .side.left {
      flex-direction: column-reverse;
      justify-content: flex-end;
    }

    .nm {
      font-size: 0.92rem;
    }
  }
</style>
