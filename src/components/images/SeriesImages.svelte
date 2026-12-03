<script lang="ts">
  import { library } from '../../lib/store.svelte';
  import type { ItemImage, Series } from '../../lib/types';
  import PictureGallery from './PictureGallery.svelte';

  // Pictures kept with a whole series: maps, family trees, character references…
  let { series }: { series: Series } = $props();

  const current = () => library.data.series.find((s) => s.id === series.id) ?? series;

  async function save(images: ItemImage[]) {
    await library.put('series', [{ ...current(), images }]);
  }
</script>

<PictureGallery
  images={series.images ?? []}
  ownerId="series-{series.id}"
  title={series.name}
  empty="Keep pictures with this series, such as maps, family trees or character references. Upload them from your device or add a link."
  latest={() => current().images ?? []}
  onsave={save}
/>
