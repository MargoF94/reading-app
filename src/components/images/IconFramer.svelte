<script lang="ts">
  import { coverSrc } from '../../lib/covers';
  import { clampFrame, cleanFrame, MAX_ZOOM, minZoom, moveFrame, placement, startFrame, tidyFrame, zoomFrame } from '../../lib/iconFrame';
  import type { IconFrame, ItemImage } from '../../lib/types';
  import Icon from '../Icon.svelte';
  import ItemPicture from './ItemPicture.svelte';

  // Choosing the part of a picture its icon shows: drag the picture, and zoom in or out (pinch,
  // the slider, the mouse wheel or the keys). The circle (or rounded square) is the icon.
  let {
    image,
    shape = 'round',
    title,
    onsave,
    onclose,
  }: {
    image: ItemImage;
    shape?: 'round' | 'rounded';
    /** Whose icon it is. */
    title: string;
    onsave: (frame: IconFrame) => void | Promise<void>;
    onclose: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  const start = image;
  let src = $state<string | null>(null);
  let failed = $state(false);
  let frame = $state<IconFrame | null>(null);
  let saving = $state(false);
  let stage: HTMLDivElement | undefined = $state();
  let box: HTMLDivElement | undefined = $state(); // the icon's square on the stage

  $effect(() => {
    let live = true;
    coverSrc(start.url).then((s) => {
      if (!live) return;
      if (s) src = s;
      else failed = true;
    });
    return () => (live = false);
  });

  // Once the picture is in: how it was framed before (if it was), or centred.
  function loaded(e: Event) {
    const img = e.currentTarget as HTMLImageElement;
    if (frame || !img.naturalWidth || !img.naturalHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    const saved = cleanFrame(start.icon);
    frame = saved ? clampFrame({ ...saved, ratio }) : startFrame(ratio);
  }

  const place = $derived(frame && placement(frame));
  const zoomMin = $derived(frame ? Math.log(minZoom(frame.ratio)) : 0);
  const zoomMax = Math.log(MAX_ZOOM);

  /** The icon's side on screen, in px. */
  const side = () => box?.getBoundingClientRect().width || 1;
  /** A point on screen, measured from the icon's centre, in icon sides. */
  function fromCentre(x: number, y: number) {
    const r = box!.getBoundingClientRect();
    return { x: (x - (r.left + r.width / 2)) / r.width, y: (y - (r.top + r.height / 2)) / r.height };
  }

  // One finger (or the mouse) drags; two fingers pinch to zoom, around the point between them.
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { dist: number; frame: IconFrame; at: { x: number; y: number } } | null = null;
  function twoFingers() {
    const [a, b] = [...pointers.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }
  function down(e: PointerEvent) {
    if (!frame) return;
    try {
      stage?.setPointerCapture(e.pointerId); // keep following it outside the picture
    } catch {
      /* a pointer that can't be followed: its moves over the picture still count */
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const t = twoFingers();
      pinch = { dist: t.dist, frame, at: fromCentre(t.mid.x, t.mid.y) };
    }
  }
  function move(e: PointerEvent) {
    const was = pointers.get(e.pointerId);
    if (!was || !frame) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, now);
    if (pointers.size === 1) {
      const s = side();
      frame = moveFrame(frame, (now.x - was.x) / s, (now.y - was.y) / s);
    } else if (pinch && pointers.size === 2) {
      const t = twoFingers();
      const at = fromCentre(t.mid.x, t.mid.y);
      const zoomed = zoomFrame(pinch.frame, pinch.frame.zoom * (t.dist / pinch.dist), pinch.at.x, pinch.at.y);
      frame = moveFrame(zoomed, at.x - pinch.at.x, at.y - pinch.at.y);
    }
  }
  function up(e: PointerEvent) {
    pointers.delete(e.pointerId);
    pinch = null;
  }

  // The mouse wheel (or a trackpad's pinch) zooms around the pointer.
  $effect(() => {
    const el = stage;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!frame) return;
      e.preventDefault();
      const at = fromCentre(e.clientX, e.clientY);
      frame = zoomFrame(frame, frame.zoom * Math.exp(-e.deltaY * 0.0015), at.x, at.y);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  const zoomBy = (k: number) => frame && (frame = zoomFrame(frame, frame.zoom * k));

  // Keys, on the picture: arrows move it (Shift: further), + and − zoom.
  function key(e: KeyboardEvent) {
    if (!frame) return;
    const step = e.shiftKey ? 0.1 : 0.02;
    const by: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (by[e.key]) frame = moveFrame(frame, ...by[e.key]);
    else if (e.key === '+' || e.key === '=') zoomBy(1.15);
    else if (e.key === '-') zoomBy(1 / 1.15);
    else return;
    e.preventDefault();
  }

  function windowKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onclose();
    }
  }

  async function save() {
    if (!frame || saving) return;
    saving = true;
    try {
      await onsave(tidyFrame(frame));
      onclose();
    } finally {
      saving = false;
    }
  }
</script>

<svelte:window onkeydown={windowKey} />

<div class="framer" role="dialog" aria-modal="true" aria-label="Icon for {title}">
  <div class="bar">
    <button type="button" class="btn ghost" onclick={onclose}>Cancel</button>
    <strong class="title">Icon for {title}</strong>
    <button type="button" class="btn primary" disabled={!frame || saving} onclick={save}>{saving ? 'Saving…' : 'Save'}</button>
  </div>

  <div class="body">
    <!-- A widget of its own: it handles dragging, pinching and the arrow keys itself. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="stage"
      bind:this={stage}
      role="application"
      aria-label="The picture: drag it to move it; pinch, or use the slider, to zoom. Arrow keys move it, + and − zoom."
      tabindex="0"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      onkeydown={key}
    >
      <div class="box" bind:this={box}>
        {#if src}
          <img
            {src}
            alt=""
            draggable="false"
            class:ready={!!place}
            style:width={place ? `${place.width}%` : undefined}
            style:height={place ? `${place.height}%` : undefined}
            style:left={place ? `${place.left}%` : undefined}
            style:top={place ? `${place.top}%` : undefined}
            referrerpolicy="no-referrer"
            onload={loaded}
            onerror={() => (failed = true)}
          />
        {/if}
      </div>
      <div class="mask {shape}" aria-hidden="true"></div>
    </div>
    {#if failed}<p class="small">Couldn’t load this picture.</p>{/if}

    <div class="zoom">
      <button type="button" class="btn ghost icon" aria-label="Zoom out" disabled={!frame} onclick={() => zoomBy(1 / 1.25)}><Icon name="minus" size={20} /></button>
      <input
        type="range"
        aria-label="Zoom"
        min={zoomMin}
        max={zoomMax}
        step="0.01"
        value={frame ? Math.log(frame.zoom) : 0}
        disabled={!frame}
        oninput={(e) => frame && (frame = zoomFrame(frame, Math.exp(Number(e.currentTarget.value))))}
      />
      <button type="button" class="btn ghost icon" aria-label="Zoom in" disabled={!frame} onclick={() => zoomBy(1.25)}><Icon name="plus" size={20} /></button>
    </div>
    <p class="hint small">Drag the picture to move it. Pinch, or use the slider, to zoom in or out.</p>

    <div class="previews" aria-label="How the icon looks">
      {#each [96, 48, 28] as n (n)}
        <span class="pv {shape}" style:width="{n}px" style:height="{n}px">{#if frame}<ItemPicture url={start.url} {frame} />{/if}</span>
      {/each}
      <button type="button" class="btn ghost small" disabled={!frame} onclick={() => frame && (frame = startFrame(frame.ratio))}>Reset</button>
    </div>
  </div>
</div>

<style>
  .framer {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: flex;
    flex-direction: column;
    background: #0c0e10;
    color: #eef0f2;
    padding: var(--sat) 0 env(safe-area-inset-bottom);
  }

  .framer :global(.btn.ghost) {
    color: #eef0f2;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
  }

  .title {
    flex: 1;
    min-width: 0;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.9rem;
    padding: 0.5rem 1rem 1.25rem;
    overflow-y: auto;
  }

  /* The picture, with everything outside the icon dimmed. */
  .stage {
    position: relative;
    flex-shrink: 0;
    width: min(88vw, 50vh, 440px);
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 12px;
    background: #000;
    touch-action: none;
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
  }

  .stage:active {
    cursor: grabbing;
  }

  .stage:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }

  .box,
  .mask {
    position: absolute;
    inset: 11%;
  }

  .box img {
    position: absolute;
    max-width: none;
    pointer-events: none;
    -webkit-user-drag: none;
  }

  .box img:not(.ready) {
    visibility: hidden;
  }

  .mask {
    box-sizing: border-box;
    pointer-events: none;
    border: 2px solid rgb(255 255 255 / 0.9);
    box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.6);
  }

  .round {
    border-radius: 50%;
  }

  .rounded {
    border-radius: 22%;
  }

  .zoom {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    width: min(88vw, 440px);
  }

  .zoom input {
    flex: 1;
  }

  .hint {
    margin: -0.4rem 0 0;
    opacity: 0.75;
    text-align: center;
  }

  .previews {
    display: flex;
    align-items: center;
    gap: 0.9rem;
  }

  .pv {
    position: relative;
    display: inline-block;
    overflow: hidden;
    flex-shrink: 0;
    background: #22262a;
    box-shadow: 0 0 0 1px rgb(255 255 255 / 0.15);
  }
</style>
