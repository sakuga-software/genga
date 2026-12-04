<script lang="ts">
  import { Blocks, gengaPreview } from '@genga-cms/sveltekit/components';
  import { blocks } from '#lib/blocks/index.ts';

  let { data } = $props();
  const page = gengaPreview(
    () => data.doc,
    () => data.preview,
    () => data.adminOrigin,
  );
</script>

<svelte:head>
  <title>{page.current.data.title}</title>
  {#if page.current.data.description}<meta name="description" content={page.current.data.description} />{/if}
  {#if data.preview}<meta name="robots" content="noindex" />{/if}
</svelte:head>

<article class="stack">
  <h1>{page.current.data.title}</h1>
  <Blocks blocks={page.current.data.body} registry={blocks} preview={data.preview} />
</article>
