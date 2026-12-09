<script lang="ts">
  import { mainImage } from '../../lib/characters';
  import type { Series } from '../../lib/types';
  import Icon from '../Icon.svelte';
  import ItemPicture from './ItemPicture.svelte';

  // A series' icon: its main picture, framed as chosen, or books on a colour of its own.
  // Rounded square, like places.
  let { series, size = 40 }: { series: Series | undefined; size?: number } = $props();

  const img = $derived(mainImage(series));
  const hue = $derived([...(series?.name ?? '')].reduce((h, ch) => (h * 31 + ch.codePointAt(0)!) % 360, 211));
</script>

<span class="avatar" class:plain={!img} style:width="{size}px" style:height="{size}px" style:--h={hue} aria-hidden="true">
  {#if img}<ItemPicture url={img.url} frame={img.icon} />{:else}<Icon name="library" size={Math.round(size * 0.5)} />{/if}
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

  .plain {
    background: hsl(var(--h) 18% 40%);
    color: #f1f2f3;
  }

  .avatar :global(img:not(.framed)) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
