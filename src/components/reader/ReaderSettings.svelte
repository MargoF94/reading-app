<script lang="ts">
  import { DEFAULT_PREFS, isJapanese, PREF_LIMITS, THEME_COLORS, type ReaderPrefs } from '../../lib/reader';
  import Icon from '../Icon.svelte';

  // Text size, colours, font, line spacing, side margins and layout. Changes show at once.
  // A PDF's pages are as the PDF has them: it gets zoom, colours and the wide-screen layouts.
  let {
    prefs,
    pdf = false,
    zoom = 1,
    onzoom,
    wide = false,
    lang,
    customFontName = undefined,
    onfontfile,
    onfontremove,
    onchange,
    onclose,
  }: {
    prefs: ReaderPrefs;
    pdf?: boolean;
    zoom?: number;
    onzoom?: (zoom: number) => void;
    /** A wide screen: offers the layouts with the book's details beside it. */
    wide?: boolean;
    lang?: string;
    customFontName?: string;
    onfontfile: (f: File) => void;
    onfontremove: () => void;
    onchange: (p: ReaderPrefs) => void;
    onclose: () => void;
  } = $props();

  let fontInput: HTMLInputElement | undefined = $state();

  const set = <K extends keyof ReaderPrefs>(key: K, value: ReaderPrefs[K]) => onchange({ ...prefs, [key]: value });
  const num = (e: Event) => Number((e.currentTarget as HTMLInputElement).value);

  /** One notch down or up, for the icons at the ends of a slider. */
  function step(key: keyof typeof PREF_LIMITS, dir: -1 | 1) {
    const { min, max, step: notch } = PREF_LIMITS[key];
    const v = Math.round(prefs[key] / notch + dir) * notch;
    set(key, Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  }
  const atMin = (key: keyof typeof PREF_LIMITS) => prefs[key] <= PREF_LIMITS[key].min;
  const atMax = (key: keyof typeof PREF_LIMITS) => prefs[key] >= PREF_LIMITS[key].max;

  // A PDF's zoom: 100% fits the page to the width (up to a comfortable size).
  const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5];
  const zoomStep = (dir: -1 | 1) => {
    const next = dir > 0 ? ZOOMS.find((z) => z > zoom + 0.01) : [...ZOOMS].reverse().find((z) => z < zoom - 0.01);
    if (next) onzoom?.(next);
  };

  const THEMES = [
    ['white', 'White'],
    ['light', 'Ivory'],
    ['sepia', 'Sepia'],
    ['dark', 'Dark'],
  ] as const;
  const FONTS = [
    ['literata', 'Literata'],
    ['serif', 'Serif'],
    ['sans', 'Sans'],
    ['book', 'Book’s own'],
  ] as const;
  const LAYOUTS = [
    ['pages', 'Pages'],
    ['scroll', 'Scroll'],
  ] as const;
  const WIDES = [
    ['columns', 'Two columns'],
    ['details-right', 'Details on the right'],
    ['details-sides', 'Details on both sides'],
  ] as const;
  const WRITING = [
    ['book', 'As the book'],
    ['vertical', 'Vertical'],
    ['horizontal', 'Horizontal'],
  ] as const;
</script>

<div class="sheet" role="dialog" aria-label="Reading settings">
  <div class="row head">
    <h2>Reading settings</h2>
    <button type="button" class="btn ghost icon" aria-label="Close settings" onclick={onclose}><Icon name="close" /></button>
  </div>

  {#if pdf}
    <div class="slider">
      <label class="lab" for="rs-zoom">Zoom <span class="val">{Math.round(zoom * 100)}%</span></label>
      <div class="track">
        <button type="button" class="step" aria-label="Zoom out" disabled={zoom <= ZOOMS[0]} onclick={() => zoomStep(-1)}><Icon name="minus" size={18} /></button>
        <input
          id="rs-zoom"
          type="range"
          min="50"
          max="500"
          step="5"
          value={Math.round(zoom * 100)}
          oninput={(e) => onzoom?.(num(e) / 100)}
        />
        <button type="button" class="step" aria-label="Zoom in" disabled={zoom >= ZOOMS.at(-1)!} onclick={() => zoomStep(1)}><Icon name="plus" size={18} /></button>
      </div>
      <p class="small muted pdf-note">Or pinch the page. The pages’ own text and pictures stay as the PDF has them.</p>
    </div>
  {:else}
  <div class="grid">
    <div class="slider">
      <label class="lab" for="rs-size">Text size <span class="val">{prefs.fontSize}%</span></label>
      <div class="track">
        <button type="button" class="step a small-a" aria-label="Smaller text" disabled={atMin('fontSize')} onclick={() => step('fontSize', -1)}>A</button>
        <input id="rs-size" type="range" {...PREF_LIMITS.fontSize} value={prefs.fontSize} oninput={(e) => set('fontSize', num(e))} />
        <button type="button" class="step a big-a" aria-label="Bigger text" disabled={atMax('fontSize')} onclick={() => step('fontSize', 1)}>A</button>
      </div>
    </div>

    <div class="slider">
      <label class="lab" for="rs-spacing">Line spacing <span class="val">{prefs.lineHeight.toFixed(1)}</span></label>
      <div class="track">
        <button type="button" class="step" aria-label="Less line spacing" disabled={atMin('lineHeight')} onclick={() => step('lineHeight', -1)}>
          <svg class="sp" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14M5 12h14M5 16h14" /></svg>
        </button>
        <input
          id="rs-spacing"
          type="range"
          {...PREF_LIMITS.lineHeight}
          value={prefs.lineHeight}
          oninput={(e) => set('lineHeight', Math.round(num(e) * 10) / 10)}
        />
        <button type="button" class="step" aria-label="More line spacing" disabled={atMax('lineHeight')} onclick={() => step('lineHeight', 1)}>
          <svg class="sp" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14M5 12h14M5 19h14" /></svg>
        </button>
      </div>
    </div>

    <div class="slider">
      <label class="lab" for="rs-margin">Side margins <span class="val">{prefs.margin ? `${prefs.margin}%` : 'None'}</span></label>
      <div class="track">
        <button type="button" class="step" aria-label="Smaller side margins" disabled={atMin('margin')} onclick={() => step('margin', -1)}>
          <svg class="sp" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v16M21 4v16M6 8h12M6 12h12M6 16h12" /></svg>
        </button>
        <input id="rs-margin" type="range" {...PREF_LIMITS.margin} value={prefs.margin} oninput={(e) => set('margin', num(e))} />
        <button type="button" class="step" aria-label="Bigger side margins" disabled={atMax('margin')} onclick={() => step('margin', 1)}>
          <svg class="sp" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v16M21 4v16M9 8h6M9 12h6M9 16h6" /></svg>
        </button>
      </div>
    </div>
  </div>
  {/if}

  <div class="lab">{pdf ? 'Around the pages' : 'Theme'}</div>
  <div class="themes" role="radiogroup" aria-label="Theme">
    {#each THEMES as [t, label] (t)}
      <button
        type="button"
        role="radio"
        aria-checked={prefs.theme === t}
        class:on={prefs.theme === t}
        style:background={THEME_COLORS[t].bg}
        style:color={THEME_COLORS[t].fg}
        onclick={() => set('theme', t)}><span class="aa">Aa</span>{label}</button
      >
    {/each}
  </div>

  {#if !pdf}
  <div class="lab">Font</div>
  <div class="seg fonts" role="radiogroup" aria-label="Font">
    {#each FONTS as [f, label] (f)}
      <button
        type="button"
        role="radio"
        aria-checked={prefs.font === f}
        class:on={prefs.font === f}
        style:font-family={f === 'literata' ? "'Literata', serif" : f === 'sans' ? 'system-ui, sans-serif' : f === 'serif' ? 'var(--font-serif)' : undefined}
        onclick={() => set('font', f)}>{label}</button
      >
    {/each}
    {#if customFontName}
      <button type="button" role="radio" aria-checked={prefs.font === 'custom'} class:on={prefs.font === 'custom'} onclick={() => set('font', 'custom')}>
        Your font
      </button>
    {/if}
  </div>
  <p class="small muted font-note">
    Literata is a free font close to Kindle’s Bookerly.
    {#if customFontName}
      Your font: {customFontName} ·
      <button type="button" class="linkish" onclick={() => fontInput?.click()}>Change</button> ·
      <button type="button" class="linkish" onclick={onfontremove}>Remove</button>
    {:else}
      <button type="button" class="linkish" onclick={() => fontInput?.click()}>Use your own font file…</button>
    {/if}
  </p>
  <input
    bind:this={fontInput}
    type="file"
    accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
    hidden
    onchange={(e) => {
      const f = e.currentTarget.files?.[0];
      e.currentTarget.value = '';
      if (f) onfontfile(f);
    }}
  />

  <div class="lab">Layout</div>
  <div class="seg" role="radiogroup" aria-label="Layout">
    {#each LAYOUTS as [l, label] (l)}
      <button type="button" role="radio" aria-checked={prefs.layout === l} class:on={prefs.layout === l} onclick={() => set('layout', l)}>{label}</button>
    {/each}
  </div>
  {/if}

  {#if wide}
    <div class="lab">On wide screens</div>
    <div class="wides" role="radiogroup" aria-label="Layout on wide screens">
      {#each WIDES as [w, label] (w)}
        <button type="button" role="radio" aria-checked={prefs.wide === w} class:on={prefs.wide === w} onclick={() => set('wide', w)}>
          <!-- A little picture of the layout: text as lines, details as shaded panels. -->
          <svg viewBox="0 0 48 30" aria-hidden="true">
            <rect class="screen" x="0.5" y="0.5" width="47" height="29" rx="3" />
            {#if w === 'columns'}
              {#each [6, 26] as x (x)}{#each [7, 11, 15, 19, 23] as y (y)}<path class="text" d="M{x} {y}h16" />{/each}{/each}
            {:else if w === 'details-right'}
              {#each [7, 11, 15, 19, 23] as y (y)}<path class="text" d="M5 {y}h13" />{/each}
              <rect class="panel" x="22" y="1" width="25" height="28" />
            {:else}
              <rect class="panel" x="1" y="1" width="13" height="28" />
              {#each [7, 11, 15, 19, 23] as y (y)}<path class="text" d="M17.5 {y}h13" />{/each}
              <rect class="panel" x="34" y="1" width="13" height="28" />
            {/if}
          </svg>
          <span>{label}</span>
        </button>
      {/each}
    </div>
  {/if}

  {#if !pdf && isJapanese(lang)}
    <div class="lab">Japanese text</div>
    <div class="seg" role="radiogroup" aria-label="Japanese text direction">
      {#each WRITING as [w, label] (w)}
        <button type="button" role="radio" aria-checked={prefs.writing === w} class:on={prefs.writing === w} onclick={() => set('writing', w)}>{label}</button>
      {/each}
    </div>
  {/if}

  <div class="row foot">
    <span class="small muted">Remembered on this device for all books.</span>
    <button type="button" class="btn ghost small" onclick={() => onchange({ ...DEFAULT_PREFS })}>Reset</button>
  </div>
</div>

<style>
  .pdf-note {
    margin: 0.3rem 0 0;
  }

  .sheet {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 3;
    max-height: 72%;
    overflow-y: auto;
    background: var(--surface);
    color: var(--text);
    border-radius: 16px 16px 0 0;
    padding: 0.9rem 1.1rem calc(1.1rem + env(safe-area-inset-bottom));
    box-shadow: 0 -6px 24px rgb(0 0 0 / 0.2);
  }

  @media (min-width: 700px) {
    .sheet {
      left: auto;
      right: 1rem;
      bottom: 1rem;
      width: 380px;
      max-height: calc(100% - 2rem);
      border-radius: 14px;
    }
  }

  .head {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-family: var(--font-serif);
    font-size: 1.2rem;
  }

  .grid {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .lab {
    display: flex;
    justify-content: space-between;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--text-2);
    margin: 0.75rem 0 0.35rem;
  }

  .val {
    font-weight: 600;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  .track {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .track input {
    flex: 1;
    accent-color: var(--accent);
    min-width: 0;
  }

  /* The icons at both ends of a slider: a tap moves it one notch. */
  .step {
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: 2.4rem;
    height: 2.4rem;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: none;
    color: var(--text);
  }

  .step:active:not(:disabled) {
    background: var(--surface-2);
  }

  .step:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .a {
    font-family: var(--font-serif);
    line-height: 1;
  }

  .small-a {
    font-size: 0.85rem;
  }

  .big-a {
    font-size: 1.45rem;
  }

  .sp {
    width: 1.3rem;
    height: 1.3rem;
    flex-shrink: 0;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  .themes {
    display: flex;
    gap: 0.6rem;
  }

  .themes button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.1rem;
    padding: 0.5rem 0;
    border: 1px solid var(--border);
    border-radius: 10px;
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }

  .themes .aa {
    font-family: var(--font-serif);
    font-size: 1.2rem;
  }

  .themes button.on {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .seg {
    display: flex;
    background: var(--surface-2);
    border-radius: var(--radius-sm);
    padding: 2px;
  }

  .seg button {
    flex: 1;
    border: none;
    background: none;
    font: inherit;
    font-size: 0.88rem;
    padding: 0.45em 0.3em;
    border-radius: 5px;
    color: var(--text-2);
    cursor: pointer;
  }

  .seg button.on {
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    box-shadow: var(--shadow);
  }

  .fonts {
    flex-wrap: wrap;
  }

  .wides {
    display: flex;
    gap: 0.5rem;
  }

  .wides button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    padding: 0.55rem 0.3rem 0.45rem;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: none;
    color: var(--text-2);
    font: inherit;
    font-size: 0.78rem;
    line-height: 1.2;
    text-align: center;
    cursor: pointer;
  }

  .wides button.on {
    color: var(--text);
    font-weight: 600;
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .wides svg {
    width: 48px;
    height: 30px;
  }

  .wides .screen {
    fill: none;
    stroke: currentColor;
    stroke-opacity: 0.45;
  }

  .wides .text {
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
  }

  .wides .panel {
    fill: currentColor;
    fill-opacity: 0.16;
  }

  .font-note {
    margin: 0.4rem 0 0;
  }

  .linkish {
    border: none;
    background: none;
    padding: 0;
    font: inherit;
    color: var(--accent);
    text-decoration: underline;
    cursor: pointer;
  }

  .foot {
    justify-content: space-between;
    margin-top: 0.9rem;
    gap: 0.5rem;
  }
</style>
