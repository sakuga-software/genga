<script lang="ts">
  import type { MediaObject } from 'genga';

  let {
    title,
    text,
    image,
    ctaLabel,
    ctaUrl,
  }: { title: string; text: string; image: MediaObject | null; ctaLabel: string; ctaUrl: string } = $props();
</script>

<section class="block hero">
  <div>
    <h2>{title}</h2>
    {#if text}<p>{text}</p>{/if}
    {#if ctaLabel && ctaUrl}<a class="button" href={ctaUrl}>{ctaLabel}</a>{/if}
  </div>
  {#if image}
    <img src={image.url} alt={image.alt} width={image.width ?? undefined} height={image.height ?? undefined} />
  {/if}
</section>
