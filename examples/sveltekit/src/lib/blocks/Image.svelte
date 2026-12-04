<script lang="ts">
  import type { MediaObject } from 'genga';

  let { image, caption }: { image: MediaObject | null; caption: string } = $props();
  const srcset = $derived(image?.sizes.map((size) => `${size.url} ${size.width}w`).join(', ') || undefined);
</script>

{#if image}
  <figure class="block image">
    <img
      src={image.url}
      {srcset}
      sizes={srcset ? '(min-width: 48rem) 48rem, 100vw' : undefined}
      alt={image.alt}
      width={image.width ?? undefined}
      height={image.height ?? undefined}
      loading="lazy"
    />
    {#if caption}<figcaption>{caption}</figcaption>{/if}
  </figure>
{/if}
