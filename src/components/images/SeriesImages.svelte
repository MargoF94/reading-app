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

  async function setMain(imageId: string) {
    await library.put('series', [{ ...current(), mainImageId: imageId }]);
  }
</script>

<PictureGallery
  images={series.images ?? []}
  ownerId="series-{series.id}"
  title={series.name}
  empty="Keep pictures with this series, such as maps, family trees or character references. Upload them from your device or add a link. The main picture is the series’ icon."
  latest={() => current().images ?? []}
  onsave={save}
  mainId={series.mainImageId}
  onsetmain={setMain}
  iconShape="rounded"
/>
