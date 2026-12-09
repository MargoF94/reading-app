<script lang="ts">
  import { mainImage } from '../../lib/characters';
  import type { Place } from '../../lib/types';
  import Icon from '../Icon.svelte';
  import ItemPicture from '../images/ItemPicture.svelte';

  // A place's picture (its main one), or a map pin on a colour of its own. Square-cornered, so
  // places look different from characters' round pictures.
  let { place, size = 40 }: { place: Place | undefined; size?: number } = $props();

  const img = $derived(mainImage(place));
  const hue = $derived([...(place?.name ?? '')].reduce((h, ch) => (h * 31 + ch.codePointAt(0)!) % 360, 101));
</script>

<span class="avatar" class:pin={!img} style:width="{size}px" style:height="{size}px" style:--h={hue} aria-hidden="true">
  {#if img}<ItemPicture url={img.url} frame={img.icon} />{:else}<Icon name="place" size={Math.round(size * 0.55)} />{/if}
</span>

<style>
  .avatar {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 22%;
    overflow: hidden;
    box-shadow: 0 0 0 1px var(--border);
    background: var(--surface-2);
  }

  .pin {
    background: hsl(var(--h) 22% 40%);
    color: #f1f2f3;
  }

  .avatar :global(img:not(.framed)) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
