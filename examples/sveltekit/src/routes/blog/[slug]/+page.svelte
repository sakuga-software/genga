<script lang="ts">
  import { Blocks, gengaPreview } from '@genga-cms/sveltekit/components';
  import { blocks } from '#lib/blocks/index.ts';

  let { data } = $props();
  const page = gengaPreview(
    () => data.doc,
    () => data.preview,
    () => data.adminOrigin,
  );
  const post = $derived(page.current.data);
</script>

<svelte:head>
  <title>{post.title}</title>
  {#if post.excerpt}<meta name="description" content={post.excerpt} />{/if}
  {#if data.preview}<meta name="robots" content="noindex" />{/if}
</svelte:head>

<article class="stack">
  <header>
    {#if post.publishedDate}<time datetime={post.publishedDate}>{post.publishedDate}</time>{/if}
    <h1>{post.title}</h1>
    {#if post.excerpt}<p class="lead">{post.excerpt}</p>{/if}
  </header>
  {#if post.cover}
    <img
      class="cover"
      src={post.cover.url}
      alt={post.cover.alt}
      width={post.cover.width ?? undefined}
      height={post.cover.height ?? undefined}
    />
  {/if}
  <Blocks blocks={post.body} registry={blocks} preview={data.preview} />
  {#if post.tags.length}<p class="tags">{post.tags.join(' · ')}</p>{/if}
</article>
