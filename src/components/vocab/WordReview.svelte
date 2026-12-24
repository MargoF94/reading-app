<script lang="ts">
  import { LANGUAGE_NAME } from '../../lib/constants';
  import { pronounce } from '../../lib/dictionary';
  import { answer, dueWords, intervalLabel, nextInterval, reviewWords, type Grade } from '../../lib/review';
  import { router } from '../../lib/router.svelte';
  import { library } from '../../lib/store.svelte';
  import { formatDate, plural, today } from '../../lib/util';
  import Icon from '../Icon.svelte';
  import WordEntry from './WordEntry.svelte';

  // Word review: one card at a time. Think of what the word means, show the meaning, then say
  // how it went. Words you didn't remember come round again before the end.
  const day = today();
  let lang = $state('');
  const inLang = (l: string) => library.vocabulary.filter((w) => !l || w.language === l);
  // Everything due; one review takes the ones to go over again and up to 20 new words.
  const due = $derived(dueWords(library.vocabulary, day));
  const languages = $derived([...new Set(due.map((w) => w.language ?? ''))].filter(Boolean));
  const chosen = $derived(reviewWords(inLang(lang), day));
  const fresh = $derived(chosen.filter((w) => !w.review).length);
  /** New words left for the next review. */
  const moreNew = $derived(dueWords(inLang(lang), day).filter((w) => !w.review).length - fresh);
  const next = $derived(reviewWords(library.vocabulary, day).length);
  // When the next words come back, if none are due now.
  const nextDue = $derived(
    library.vocabulary
      .map((w) => w.review?.due)
      .filter((d): d is string => !!d && d > day)
      .sort()[0],
  );

  // The session: word ids in the order they come up.
  let queue = $state<string[] | null>(null);
  let shown = $state(false);
  let finished = $state(0);
  let firstTime = $state(0);
  let missed = $state<string[]>([]);
  let busy = $state(false);

  const current = $derived(queue?.length ? library.vocabulary.find((w) => w.id === queue![0]) : undefined);
  const left = $derived(queue ? new Set(queue).size : 0);
  const item = $derived(current ? library.item(current.itemId) : undefined);
  const GRADES: [Grade, string][] = [
    ['again', 'Again'],
    ['good', 'Good'],
    ['easy', 'Easy'],
  ];

  // A word deleted meanwhile is skipped.
  $effect(() => {
    if (queue?.length && !current) queue = queue.slice(1);
  });

  function start() {
    queue = chosen.map((w) => w.id);
    shown = false;
    finished = 0;
    firstTime = 0;
    missed = [];
  }

  async function grade(g: Grade) {
    const w = current;
    if (!w || !queue || busy) return;
    busy = true;
    try {
      await library.saveWord({ ...w, review: answer(w.review, g, day) });
      if (g === 'again') {
        if (!missed.includes(w.id)) missed = [...missed, w.id];
        queue = [...queue.slice(1), w.id];
      } else {
        if (!missed.includes(w.id)) firstTime++;
        finished++;
        queue = queue.slice(1);
      }
      shown = false;
    } finally {
      busy = false;
    }
  }

  function onkey(e: KeyboardEvent) {
    if (!current || (e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
    if (!shown && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      shown = true;
    } else if (shown && ['1', '2', '3'].includes(e.key)) {
      e.preventDefault();
      void grade(GRADES[Number(e.key) - 1][0]);
    }
  }
</script>

<svelte:window onkeydown={onkey} />

<div class="review">
  <div class="row top">
    <button type="button" class="btn ghost small" onclick={() => router.go('/words')}>
      <Icon name="back" size={18} /> {queue && left ? 'Done for now' : 'Words'}
    </button>
    {#if queue && left}<span class="small muted count">{finished + 1} of {finished + left}</span>{/if}
  </div>

  {#if !queue}
    <!-- Before starting: how many are due, and in which language. -->
    <div class="card intro">
      <h1 class="view-title">Word review</h1>
      {#if library.vocabulary.length === 0}
        <p class="muted">No words yet. Save words from your books and fics (in the reader, or a book’s Words section), then come back to review them.</p>
      {:else if due.length === 0}
        <p class="big">All caught up</p>
        <p class="muted">
          {nextDue ? `The next words come back ${intervalLabel(Math.round((Date.parse(nextDue) - Date.parse(day)) / 86_400_000))} (${formatDate(nextDue)}).` : 'Nothing to review.'}
        </p>
      {:else}
        <p class="big">{plural(chosen.length, 'word')} to review</p>
        <p class="muted small">
          {fresh ? `${fresh} new` : ''}{fresh && chosen.length - fresh ? ' · ' : ''}{chosen.length - fresh ? `${chosen.length - fresh} to go over again` : ''}
        </p>
        {#if moreNew > 0}<p class="muted small">{plural(moreNew, 'more new word')} next time</p>{/if}
        {#if languages.length > 1}
          <div class="chips langs" role="group" aria-label="Language">
            <button type="button" class="chip" class:on={!lang} aria-pressed={!lang} onclick={() => (lang = '')}>All</button>
            {#each languages as l (l)}
              <button type="button" class="chip" class:on={lang === l} aria-pressed={lang === l} onclick={() => (lang = l)}>
                {LANGUAGE_NAME[l] ?? l} · {reviewWords(inLang(l), day).length}
              </button>
            {/each}
          </div>
        {/if}
        <button type="button" class="btn primary start" onclick={start}>Start</button>
        <p class="small muted how">
          Think of what each word means, then show the meaning and say how it went. Words you remember come back
          after longer and longer gaps; ones you forget come back today.
        </p>
      {/if}
    </div>
  {:else if current}
    <div class="card word-card" aria-live="polite">
      {#if !shown}
        <div class="front" lang={current.language}>
          <span class="small muted">{current.language ? (LANGUAGE_NAME[current.language] ?? current.language) : ''}</span>
          <strong class="word">{current.word}</strong>
          {#if item}<span class="small muted">from {item.title}</span>{/if}
          <button type="button" class="btn ghost small say" onclick={() => pronounce(current.word, current.language, current.pronunciations?.find((p) => p.audio)?.audio)}>
            <Icon name="speaker" size={16} /> Hear it
          </button>
        </div>
        <button type="button" class="btn primary reveal" onclick={() => (shown = true)}>Show meaning</button>
      {:else}
        <div class="back">
          <WordEntry word={current}>
            {#snippet extra()}
              {#if item}<p class="small muted from">from {item.title}</p>{/if}
            {/snippet}
          </WordEntry>
        </div>
        <div class="grades" role="group" aria-label="How did it go?">
          {#each GRADES as [g, label], i (g)}
            <button type="button" class="btn grade {g}" disabled={busy} onclick={() => grade(g)}>
              <strong>{label}</strong>
              <span class="small">{intervalLabel(nextInterval(current.review, g))}</span>
              <kbd aria-hidden="true">{i + 1}</kbd>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <!-- The end of the session. -->
    <div class="card intro">
      <h1>Done!</h1>
      <p class="big">{plural(finished, 'word')} reviewed</p>
      <p class="muted">
        {firstTime === finished ? 'You remembered every one the first time.' : `${firstTime} remembered the first time; ${plural(missed.length, 'word')} took another go.`}
      </p>
      {#if next}
        <button type="button" class="btn start" onclick={() => ((lang = ''), (queue = null))}>Review {plural(next, 'more word')}</button>
      {/if}
      <a class="btn primary start" href="#/words">Back to Words</a>
    </div>
  {/if}
</div>

<style>
  .review {
    max-width: 560px;
    margin: 0 auto;
  }

  .top {
    justify-content: space-between;
    margin-bottom: 0.6rem;
  }

  .count {
    font-variant-numeric: tabular-nums;
  }

  .intro {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.5rem;
    padding: 1.6rem 1.2rem;
  }

  .intro h1 {
    margin: 0;
  }

  .big {
    margin: 0.4rem 0 0;
    font-family: var(--font-serif);
    font-size: 1.5rem;
  }

  .intro p {
    margin: 0;
  }

  .langs {
    justify-content: center;
    margin-top: 0.4rem;
  }

  .chip {
    cursor: pointer;
    font: inherit;
    font-size: 0.85rem;
    border: 1px solid transparent;
  }

  .chip.on {
    background: var(--accent);
    color: var(--surface);
    border-color: var(--accent);
  }

  .start {
    min-width: 12rem;
    justify-content: center;
    margin-top: 0.6rem;
  }

  .how {
    max-width: 26rem;
    margin-top: 0.6rem !important;
  }

  .word-card {
    min-height: 330px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 1rem;
    padding: 1.4rem 1.2rem 1.1rem;
  }

  .front {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    text-align: center;
  }

  .front .word {
    font-family: var(--font-serif);
    font-size: clamp(2rem, 9vw, 3rem);
    line-height: 1.15;
    overflow-wrap: anywhere;
  }

  .say {
    margin-top: 0.3rem;
  }

  .reveal {
    justify-content: center;
    min-height: 48px;
  }

  .back {
    flex: 1;
  }

  .back :global(.word) {
    font-size: 1.6rem;
  }

  .from {
    margin: 0.3rem 0 0;
  }

  .grades {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .grade {
    position: relative;
    flex-direction: column;
    gap: 0.1rem;
    min-height: 58px;
    padding: 0.4rem 0.3rem;
    justify-content: center;
  }

  .grade .small {
    color: var(--text-2);
  }

  .grade.again strong {
    color: var(--danger);
  }

  .grade.good {
    border-color: var(--accent);
  }

  kbd {
    display: none;
  }

  @media (hover: hover) and (min-width: 700px) {
    kbd {
      display: block;
      position: absolute;
      top: 4px;
      right: 6px;
      font: 0.7rem system-ui, sans-serif;
      color: var(--text-2);
      opacity: 0.7;
    }
  }
</style>
