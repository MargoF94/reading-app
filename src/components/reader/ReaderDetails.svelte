<script lang="ts">
  import { appearances, charKey, characterForTag, characterHref, tagName, type CharacterEntry } from '../../lib/characters';
  import { renderMarkdown } from '../../lib/markdown';
  import { highlightSwatch, percentOf, type TocEntry } from '../../lib/reader';
  import { byDate, formatDuration } from '../../lib/readingTime';
  import { seriesOf } from '../../lib/series';
  import { library } from '../../lib/store.svelte';
  import { toasts } from '../../lib/toast.svelte';
  import { isBookLike, type Character, type Item, type Place, type Quote, type VocabWord } from '../../lib/types';
  import { normalize, today } from '../../lib/util';
  import Cover from '../Cover.svelte';
  import Icon from '../Icon.svelte';
  import { eventsWhere, timelinesFor } from '../../lib/timelines';
  import CharacterAvatar from '../characters/CharacterAvatar.svelte';
  import PlaceAvatar from '../places/PlaceAvatar.svelte';

  // The book's details beside the text on wide screens: the book, where you are, its contents,
  // its characters, what you saved from it and your notes. In the reader's own colours.
  // `part`: everything (details on the right), or the left or right side (details on both sides).
  let {
    item,
    fileId,
    part,
    percent,
    chapter = undefined,
    leftInChapter = undefined,
    leftInBook = undefined,
    toc,
    current = undefined,
    ongo,
    onword,
    onallquotes,
    ontimeline,
  }: {
    item: Item;
    fileId: string;
    part: 'all' | 'left' | 'right';
    percent: number;
    chapter?: string;
    leftInChapter?: number;
    leftInBook?: number;
    toc: TocEntry[];
    current?: string;
    ongo: (target: string) => void;
    onword: (w: VocabWord) => void;
    onallquotes: () => void;
    /** Opens the book's timeline. */
    ontimeline: () => void;
  } = $props();

  // The book's timeline: the events told in this book, in order.
  const bookTimelines = $derived(timelinesFor(item, library.timelines));
  const bookEvents = $derived(eventsWhere(bookTimelines, (e) => e.itemId === item.id));
  const EVENTS_SHOWN = 8;

  const QUOTES_SHOWN = 4;
  const WORDS_SHOWN = 24;
  const CHARACTERS_SHOWN = 10;

  const authors = $derived(library.authorNames(item));
  const series = $derived(
    seriesOf(item)
      .map((s) => [library.name('series', s.id), s.number ? `#${s.number}` : ''].filter(Boolean).join(' '))
      .filter(Boolean),
  );

  // Today's reading (what's been saved so far: the reader saves about once a minute).
  const goal = $derived(library.settings.dailyGoalMinutes ?? 0);
  const todayMin = $derived(Math.floor((byDate(library.readingTime).get(today()) ?? 0) / 60));

  // Characters: added to the book, or a fic's character tags (with their page, if there is one).
  type Row = { key: string; name: string; character?: Character; href: string; note?: string };
  const characters = $derived.by(() => {
    const out: Row[] = [];
    for (const id of item.characterIds ?? []) {
      const c = library.character(id);
      if (c) out.push({ key: c.id, name: c.name, character: c, href: characterHref(c), note: c.note?.trim() || undefined });
    }
    for (const tag of item.fic?.characters ?? []) {
      const c = characterForTag(library.characters, tag);
      if (c && out.some((o) => o.key === c.id)) continue;
      out.push({ key: c?.id ?? `tag:${tag}`, name: c?.name ?? tagName(tag), character: c, href: characterHref(c, tag), note: c?.note?.trim() || undefined });
    }
    return out;
  });
  let showAll = $state(false);
  const shownChars = $derived(showAll ? characters : characters.slice(0, CHARACTERS_SHOWN));
  // Places the book is set in.
  const places = $derived((item.placeIds ?? []).map((id) => library.place(id)).filter((p): p is Place => !!p));

  // ---- Adding characters (books and manga: a fic's characters are its own tags) ----

  const canAdd = $derived(isBookLike(item.type));
  const onBook = $derived(new Set(item.characterIds ?? []));
  const OPTIONS_SHOWN = 6;
  let adding = $state(false);
  let query = $state('');
  let active = $state(0);
  let busy = false;
  const uid = $props.id();

  const names = (e: CharacterEntry) => [e.name, ...(e.character?.altNames ?? [])];
  const addable = (e: CharacterEntry) => !(e.character && onBook.has(e.character.id));

  // Before anything is typed: the characters of the series' other books, most often seen first.
  const fromSeries = $derived.by(() => {
    const ids = seriesOf(item).map((s) => s.id);
    if (!ids.length) return [];
    const others = new Set(library.items.filter((i) => i.id !== item.id && seriesOf(i).some((s) => ids.includes(s.id))).map((i) => i.id));
    return library.characterIndex
      .filter(addable)
      .map((e) => ({ e, n: e.items.filter((i) => others.has(i.id)).length }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, OPTIONS_SHOWN)
      .map((x) => x.e);
  });
  // As you type: names that start with it first.
  const found = $derived.by(() => {
    const q = normalize(query.trim());
    if (!q) return [];
    return library.characterIndex
      .filter(addable)
      .map((e) => ({ e, ns: names(e).map(normalize) }))
      .filter((x) => x.ns.some((n) => n.includes(q)))
      .sort((a, b) => Number(!a.ns.some((n) => n.startsWith(q))) - Number(!b.ns.some((n) => n.startsWith(q))))
      .slice(0, OPTIONS_SHOWN)
      .map((x) => x.e);
  });
  const exact = $derived(
    query.trim() ? library.characterIndex.find((e) => names(e).some((n) => charKey(n) === charKey(query))) : undefined,
  );
  const alreadyHere = $derived(exact?.character && onBook.has(exact.character.id) ? exact.character : undefined);
  type Option = { entry: CharacterEntry } | { create: string };
  const options = $derived<Option[]>(
    query.trim()
      ? [...found.map((entry) => ({ entry })), ...(exact ? [] : [{ create: query.trim() }])]
      : fromSeries.map((entry) => ({ entry })),
  );

  function startAdding() {
    noteFor = null;
    query = '';
    active = 0;
    adding = true;
  }

  function stopAdding() {
    adding = false;
    query = '';
  }

  function findKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length) active = (active + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = options[active];
      if (o) void choose(o);
    }
  }

  /** Adds the character to the book. One without a note gets it started right away. */
  async function choose(o: Option) {
    if (busy) return;
    busy = true;
    try {
      // Characters only known from fic tags get a page the first time a book adds them.
      const c = 'create' in o ? await library.createCharacter(o.create) : (o.entry.character ?? (await library.createCharacter(o.entry.name)));
      const fresh = library.item(item.id) ?? item;
      const ids = fresh.characterIds ?? [];
      if (!ids.includes(c.id)) await library.saveItem({ ...fresh, characterIds: [...ids, c.id] });
      stopAdding();
      if (characters.findIndex((r) => r.key === c.id) >= CHARACTERS_SHOWN) showAll = true;
      if (!c.note?.trim()) startNote({ key: c.id });
    } finally {
      busy = false;
    }
  }

  async function removeFromBook(c: Character) {
    const fresh = library.item(item.id) ?? item;
    const ids = fresh.characterIds ?? [];
    const at = ids.indexOf(c.id);
    if (at < 0) return;
    noteFor = null;
    await library.saveItem({ ...fresh, characterIds: ids.filter((id) => id !== c.id) });
    toasts.show(`${c.name} removed from this book.`, 'info', 6000, {
      label: 'Undo',
      run: () => {
        const now = library.item(item.id);
        if (!now || !library.character(c.id)) return;
        const back = (now.characterIds ?? []).filter((id) => id !== c.id);
        back.splice(Math.min(at, back.length), 0, c.id);
        void library.saveItem({ ...now, characterIds: back });
      },
    });
  }

  // ---- A character's note (the same note as on their page) ----

  let noteFor = $state<string | null>(null);
  let draft = $state('');

  function startNote(r: Pick<Row, 'key' | 'note'>) {
    adding = false;
    draft = r.note ?? '';
    noteFor = r.key;
  }

  async function saveNote(r: Row) {
    if (busy) return;
    busy = true;
    try {
      const note = draft.trim() || undefined;
      if (r.character) {
        const c = library.character(r.character.id);
        if (c && (c.note?.trim() || undefined) !== note) await library.saveCharacter({ ...c, note });
      } else if (note) {
        // A fic's character without a page yet: the note starts one.
        await library.saveCharacter({ ...(await library.createCharacter(r.name)), note });
      }
      noteFor = null;
    } finally {
      busy = false;
    }
  }

  function noteKey(e: KeyboardEvent, r: Row) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void saveNote(r);
    }
  }

  /** Escape inside a form here closes the form, not the book. */
  function escapeCloses(node: HTMLElement, close: () => void) {
    const onkey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    node.addEventListener('keydown', onkey);
    return { destroy: () => node.removeEventListener('keydown', onkey) };
  }

  /** Focuses a field with the cursor after what's in it. */
  function focusEnd(node: HTMLInputElement | HTMLTextAreaElement) {
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
  }

  const quotes = $derived([...library.quotesFor(item.id)].reverse());
  const words = $derived([...library.wordsFor(item.id)].reverse());
  const canGo = (q: Quote) => q.fileId === fileId && !!q.cfi;

  // Keep the current chapter in view in the contents list (scrolling the list, not the panel).
  let list: HTMLOListElement | undefined = $state();
  $effect(() => {
    void current;
    const on = list?.querySelector<HTMLElement>('.on');
    if (!list || !on) return;
    const top = on.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + on.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, top - list.clientHeight / 3);
    }
  });
</script>

{#snippet book()}
  <div class="book">
    <Cover {item} width={part === 'all' ? 120 : 100} />
    <div class="who">
      <h2>{item.title}</h2>
      {#if authors}<p class="by">{authors}</p>{/if}
      {#each series as s (s)}<p class="ser">{s}</p>{/each}
    </div>
  </div>
{/snippet}

{#snippet progress()}
  <section aria-label="Progress">
    <h3>Progress</h3>
    <div class="bar" role="img" aria-label="{percent}% read"><i style:width="{percent}%"></i></div>
    <p class="big">{percent}%{chapter ? ` · ${chapter}` : ''}</p>
    <p class="meta">
      {#if leftInChapter !== undefined || leftInBook !== undefined}
        {[
          leftInChapter !== undefined ? `About ${formatDuration(leftInChapter)} left in this chapter` : '',
          leftInBook !== undefined ? `${formatDuration(leftInBook)} in the book` : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      {:else}
        Time left shows once your reading speed is known.
      {/if}
    </p>
    <p class="meta">Today: {goal ? `${todayMin} of ${goal} minutes` : `${todayMin} min`}</p>
  </section>
{/snippet}

{#snippet contents()}
  <section aria-label="Contents">
    <h3>Contents</h3>
    {#if toc.length}
      <ol class="toc" bind:this={list}>
        {#each toc as t, i (i)}
          <li>
            <button
              type="button"
              class:on={t.href === current}
              aria-current={t.href === current ? 'location' : undefined}
              style:padding-left="{0.5 + t.depth * 0.9}rem"
              onclick={() => ongo(t.href)}
            >
              <span class="entry">{t.label}</span>
              {#if t.fraction !== undefined}<span class="pct">{percentOf(t.fraction)}%</span>{/if}
            </button>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="meta">This book has no table of contents.</p>
    {/if}
  </section>
{/snippet}

{#snippet people()}
  {#if characters.length || canAdd}
    <section aria-label="Characters">
      <h3>Characters</h3>
      {#if characters.length}
        <ul class="chars">
          {#each shownChars as c (c.key)}
            {@const open = noteFor === c.key}
            <li>
              <div class="crow">
                <a href={c.href}>
                  <CharacterAvatar character={c.character} name={c.name} size={34} />
                  <span class="cname">{c.name}{#if c.note && !open}<small>{c.note}</small>{/if}</span>
                </a>
                <button
                  type="button"
                  class="pen"
                  aria-label={c.note ? `Edit the note about ${c.name}` : `Add a note about ${c.name}`}
                  title={c.note ? 'Edit note' : 'Add a note'}
                  aria-expanded={open}
                  onclick={() => (open ? (noteFor = null) : startNote(c))}
                >
                  <Icon name="edit" size={15} />
                </button>
              </div>
              {#if open}
                <div class="noteform" use:escapeCloses={() => (noteFor = null)}>
                  <textarea
                    bind:value={draft}
                    rows="4"
                    aria-label="Note about {c.name}"
                    placeholder="Who they are, what to remember about them…"
                    onkeydown={(e) => noteKey(e, c)}
                    use:focusEnd
                  ></textarea>
                  <div class="acts">
                    <button type="button" class="save" onclick={() => saveNote(c)}>Save</button>
                    <button type="button" class="plain" onclick={() => (noteFor = null)}>Cancel</button>
                    {#if c.character && onBook.has(c.character.id)}
                      {@const who = c.character}
                      <button type="button" class="plain remove" onclick={() => removeFromBook(who)}>Remove from this book</button>
                    {/if}
                  </div>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
        {#if characters.length > CHARACTERS_SHOWN}
          <button type="button" class="more" onclick={() => (showAll = !showAll)}>
            {showAll ? 'Show fewer' : `Show all ${characters.length}`}
          </button>
        {/if}
      {:else}
        <p class="meta">Add the people in this book as you meet them, with a note about each.</p>
      {/if}
      {#if canAdd}
        {#if adding}
          <div class="finder" use:escapeCloses={stopAdding}>
            <div class="find-row">
              <input
                bind:value={query}
                oninput={() => (active = 0)}
                onkeydown={findKey}
                placeholder="Name"
                autocomplete="off"
                role="combobox"
                aria-label="Find or create a character"
                aria-expanded={options.length > 0}
                aria-controls="{uid}-opts"
                aria-autocomplete="list"
                aria-activedescendant={options[active] ? `${uid}-opt-${active}` : undefined}
                use:focusEnd
              />
              <button type="button" class="pen" aria-label="Stop adding" title="Cancel" onclick={stopAdding}><Icon name="close" size={16} /></button>
            </div>
            {#if alreadyHere}
              <p class="meta">{alreadyHere.name} is already in this book.</p>
            {:else if !query.trim()}
              <p class="meta">{fromSeries.length ? 'From this series:' : 'Type a name to find a character or create one.'}</p>
            {/if}
            <ul class="opts" id="{uid}-opts" role="listbox" aria-label="Characters to add">
              {#each options as o, i ('create' in o ? `new:${o.create}` : (o.entry.character?.id ?? o.entry.key))}
                <li role="none">
                  <button
                    type="button"
                    role="option"
                    id="{uid}-opt-{i}"
                    tabindex="-1"
                    aria-selected={i === active}
                    class:active={i === active}
                    class:new={'create' in o}
                    onpointerenter={() => (active = i)}
                    onclick={() => choose(o)}
                  >
                    {#if 'create' in o}
                      <span class="plus" aria-hidden="true"><Icon name="plus" size={16} /></span>
                      <span class="oname">Create “{o.create}”</span>
                    {:else}
                      <CharacterAvatar character={o.entry.character} name={o.entry.name} size={30} />
                      <span class="oname">{o.entry.name}<small>{appearances(o.entry)}</small></span>
                    {/if}
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {:else}
          <button type="button" class="addc" onclick={startAdding}><Icon name="plus" size={14} /> Add a character</button>
        {/if}
      {/if}
    </section>
  {/if}
  {#if places.length}
    <section aria-label="Places">
      <h3>Places</h3>
      <ul class="chars">
        {#each places.slice(0, CHARACTERS_SHOWN) as p (p.id)}
          <li>
            <a href="#/place/{p.id}">
              <PlaceAvatar place={p} size={34} />
              <span class="cname">{p.name}{#if p.kind}<small>{p.kind}</small>{/if}</span>
            </a>
          </li>
        {/each}
      </ul>
      {#if places.length > CHARACTERS_SHOWN}<p class="meta">and {places.length - CHARACTERS_SHOWN} more</p>{/if}
    </section>
  {/if}
{/snippet}

{#snippet timeline()}
  {#if bookTimelines.length}
    <section aria-label="Timeline">
      <h3>Timeline</h3>
      {#if bookEvents.length}
        <ol class="tl">
          {#each bookEvents.slice(0, EVENTS_SHOWN) as { timeline: t, event: e } (`${t.id}:${e.id}`)}
            <li>
              {#if e.fileId === fileId && e.cfi}
                {@const at = e.cfi}
                <button type="button" class="ev" onclick={() => ongo(at)}>
                  {#if e.when}<small class="when">{e.when}</small>{/if}
                  <span>{e.title}</span>
                  {#if e.where}<small>{e.where}</small>{/if}
                </button>
              {:else}
                <div class="ev">
                  {#if e.when}<small class="when">{e.when}</small>{/if}
                  <span>{e.title}</span>
                  {#if e.where}<small>{e.where}</small>{/if}
                </div>
              {/if}
            </li>
          {/each}
        </ol>
        {#if bookEvents.length > EVENTS_SHOWN}<p class="meta">and {bookEvents.length - EVENTS_SHOWN} more</p>{/if}
      {:else}
        <p class="meta">No events in this book yet.</p>
      {/if}
      <button type="button" class="more" onclick={ontimeline}>Open the timeline</button>
    </section>
  {/if}
{/snippet}

{#snippet saved()}
  {#if quotes.length || words.length}
    <section aria-label="Saved from this book">
      <h3>Saved from this book</h3>
      {#each quotes.slice(0, QUOTES_SHOWN) as q (q.id)}
        {#if canGo(q)}
          <button type="button" class="quote" style:border-left-color={highlightSwatch(q.color)} onclick={() => ongo(q.cfi!)}>
            <span class="qt">{q.text.length > 220 ? q.text.slice(0, 220) + '…' : q.text}</span>
            {#if q.location}<small>{q.location}</small>{/if}
          </button>
        {:else}
          <div class="quote" style:border-left-color={highlightSwatch(q.color)}>
            <span class="qt">{q.text.length > 220 ? q.text.slice(0, 220) + '…' : q.text}</span>
            {#if q.location}<small>{q.location}</small>{/if}
          </div>
        {/if}
      {/each}
      {#if quotes.length > QUOTES_SHOWN}
        <button type="button" class="more" onclick={onallquotes}>All {quotes.length} quotes</button>
      {/if}
      {#if words.length}
        <div class="words">
          {#each words.slice(0, WORDS_SHOWN) as w (w.id)}<button type="button" onclick={() => onword(w)}>{w.word}</button>{/each}
          {#if words.length > WORDS_SHOWN}<span class="meta">+{words.length - WORDS_SHOWN} more</span>{/if}
        </div>
      {/if}
    </section>
  {/if}
{/snippet}

{#snippet notes()}
  {#if item.notes}
    <section aria-label="Your notes">
      <h3>Your notes</h3>
      <div class="prose note">{@html renderMarkdown(item.notes)}</div>
    </section>
  {/if}
{/snippet}

<div class="details {part}">
  {#if part === 'all'}
    {@render book()}
    <div class="two">
      <div>{@render progress()}{@render contents()}</div>
      <div>{@render people()}{@render timeline()}{@render saved()}{@render notes()}</div>
    </div>
  {:else if part === 'left'}
    {@render book()}
    {@render progress()}
    {@render notes()}
  {:else}
    {@render contents()}
    {@render people()}
    {@render timeline()}
    {@render saved()}
  {/if}
</div>

<style>
  .details {
    --line: color-mix(in srgb, var(--rfg) 13%, transparent);
    --soft: color-mix(in srgb, var(--rfg) 62%, var(--rbg));
    --hover: color-mix(in srgb, var(--rfg) 7%, var(--rbg));
    height: 100%;
    box-sizing: border-box;
    overflow-y: auto;
    padding: 2.2rem 2.4rem;
    background: color-mix(in srgb, var(--rfg) 3.5%, var(--rbg));
    color: var(--rfg);
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  }

  /* Each side's details stay a readable width, in the middle of the side. */
  .details > :global(*) {
    max-width: 30rem;
    margin-inline: auto;
  }

  .details.all {
    padding: 2.4rem 3rem;
  }

  .details.all > :global(*) {
    max-width: 62rem;
    margin-inline: 0;
  }

  .two {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0 2.6rem;
    margin-top: 1.4rem;
  }

  .left .book + section {
    margin-top: 1.3rem;
  }

  section {
    padding: 1.1rem 0;
    border-top: 1px solid var(--line);
  }

  .right > section:first-child {
    border-top: 0;
    padding-top: 0;
  }

  h3 {
    margin: 0 0 0.6rem;
    font-size: 0.72rem;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--soft);
  }

  .book {
    display: flex;
    gap: 1.1rem;
    align-items: flex-start;
  }

  .book :global(.cover) {
    flex-shrink: 0;
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.18);
  }

  .who {
    min-width: 0;
  }

  h2 {
    margin: 0.1rem 0 0.3rem;
    font-family: var(--font-serif);
    font-size: 1.5rem;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }

  .by {
    margin: 0;
    font-size: 0.95rem;
  }

  .ser {
    margin: 0.3rem 0 0;
    font-size: 0.85rem;
    color: var(--soft);
  }

  .bar {
    height: 6px;
    border-radius: 3px;
    background: var(--line);
    overflow: hidden;
    margin: 0.15rem 0 0.55rem;
  }

  .bar i {
    display: block;
    height: 100%;
    background: var(--rfg);
    opacity: 0.75;
  }

  .big {
    margin: 0 0 0.2rem;
    font-size: 1.02rem;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .meta {
    margin: 0.15rem 0;
    font-size: 0.85rem;
    color: var(--soft);
  }

  .toc {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: min(26rem, 46vh);
    overflow-y: auto;
  }

  .toc button {
    width: 100%;
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.32rem 0.5rem;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 0.9rem;
    text-align: left;
    cursor: pointer;
  }

  .toc button:hover {
    background: var(--hover);
  }

  .toc button.on {
    background: color-mix(in srgb, var(--rfg) 9%, var(--rbg));
    font-weight: 600;
  }

  .entry {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .pct {
    flex-shrink: 0;
    color: var(--soft);
    font-variant-numeric: tabular-nums;
  }

  .chars {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .chars a {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    color: inherit;
    text-decoration: none;
    font-size: 0.9rem;
  }

  .chars a:hover .cname {
    text-decoration: underline;
  }

  .cname {
    min-width: 0;
  }

  /* A character's note (or a place's kind) under the name: its first two lines. */
  .cname small {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    white-space: pre-line;
    overflow-wrap: anywhere;
    color: var(--soft);
    font-size: 0.78rem;
  }

  .crow {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .crow a {
    flex: 1;
    min-width: 0;
  }

  /* Small icon buttons: a character's note, closing the search. */
  .pen {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--soft);
  }

  .pen:hover,
  .pen[aria-expanded='true'] {
    background: var(--hover);
    color: var(--rfg);
  }

  .noteform {
    margin: 0.4rem 0 0.4rem calc(34px + 0.6rem);
  }

  .noteform textarea,
  .finder input {
    display: block;
    width: 100%;
    background: var(--rbg);
    color: var(--rfg);
    border: 1px solid color-mix(in srgb, var(--rfg) 24%, transparent);
    border-radius: 8px;
    font-size: 1rem;
  }

  .noteform textarea {
    min-height: 6.5em;
    line-height: 1.45;
  }

  .noteform textarea:focus,
  .finder input:focus {
    outline: 2px solid color-mix(in srgb, var(--rfg) 45%, transparent);
    outline-offset: -1px;
  }

  .noteform textarea::placeholder,
  .finder input::placeholder {
    color: var(--soft);
    opacity: 0.85;
  }

  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    margin-top: 0.45rem;
  }

  .save {
    padding: 0.35rem 1rem;
    border: 0;
    border-radius: 999px;
    background: var(--rfg);
    color: var(--rbg);
    font-size: 0.85rem;
    font-weight: 600;
  }

  .plain {
    padding: 0.35rem 0.55rem;
    border: 0;
    border-radius: 7px;
    background: none;
    color: inherit;
    font-size: 0.85rem;
  }

  .plain:hover {
    background: var(--hover);
  }

  .remove {
    margin-left: auto;
    color: var(--soft);
  }

  .addc {
    display: flex;
    width: fit-content;
    align-items: center;
    gap: 0.35rem;
    margin-top: 0.75rem;
    padding: 0.35rem 0.85rem;
    border: 1px dashed color-mix(in srgb, var(--rfg) 32%, transparent);
    border-radius: 999px;
    background: none;
    color: var(--soft);
    font-size: 0.85rem;
  }

  .addc:hover {
    background: var(--hover);
    color: var(--rfg);
  }

  .chars + .more {
    margin-top: 0.6rem;
  }

  .more + .addc {
    margin-top: 0;
  }

  .finder {
    margin-top: 0.75rem;
  }

  .find-row {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .finder .meta {
    margin-top: 0.45rem;
  }

  .opts {
    list-style: none;
    margin: 0.35rem 0 0;
    padding: 0;
  }

  .opts button {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    padding: 0.35rem 0.45rem;
    border: 0;
    border-radius: 8px;
    background: none;
    color: inherit;
    font-size: 0.9rem;
    text-align: left;
  }

  .opts button.active {
    background: var(--hover);
  }

  .opts .plus {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    flex-shrink: 0;
  }

  .opts .new {
    font-weight: 600;
  }

  .oname {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .oname small {
    display: block;
    color: var(--soft);
    font-size: 0.75rem;
    font-weight: 400;
  }

  .quote {
    display: block;
    width: 100%;
    margin: 0 0 0.7rem;
    padding: 0 0 0 0.7rem;
    border: 0;
    border-left: 3px solid var(--line);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
  }

  button.quote {
    cursor: pointer;
  }

  button.quote:hover .qt {
    text-decoration: underline;
    text-decoration-color: var(--line);
  }

  .qt {
    display: block;
    font-family: var(--font-serif);
    font-size: 0.95rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .quote small {
    display: block;
    margin-top: 0.2rem;
    color: var(--soft);
    font-size: 0.75rem;
  }

  /* The timeline: events down a line, each with a dot. */
  .tl {
    list-style: none;
    margin: 0 0 0.6rem 0.3rem;
    padding: 0;
    border-left: 2px solid var(--line);
  }

  .ev {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 0.15rem 0 0.6rem 0.8rem;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
  }

  .ev::before {
    content: '';
    position: absolute;
    left: -6px;
    top: 0.45rem;
    width: 10px;
    height: 10px;
    box-sizing: border-box;
    border-radius: 50%;
    border: 2px solid var(--soft);
    background: var(--rbg);
  }

  button.ev {
    cursor: pointer;
  }

  button.ev:hover span {
    text-decoration: underline;
  }

  .ev small {
    color: var(--soft);
    font-size: 0.78rem;
  }

  .ev .when {
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    font-size: 0.7rem;
  }

  .more {
    margin: 0 0 0.8rem;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 0.85rem;
    text-decoration: underline;
    cursor: pointer;
  }

  .words {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }

  .words button {
    padding: 0.2rem 0.65rem;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, #9fe2bf 45%, var(--rbg));
    color: inherit;
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }

  .note {
    font-size: 0.9rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .note :global(a) {
    color: inherit;
  }

  .note :global(blockquote) {
    color: var(--soft);
    border-left-color: var(--line);
  }
</style>
