<script setup lang="ts">
import { blocks } from '~/blocks';
import type { PostData } from '~/types';

const route = useRoute();
const { doc, preview } = await useGengaPage<PostData>('posts', String(route.params.slug));
useHead({
  title: () => doc.value?.data.title,
  meta: [{ name: 'description', content: () => doc.value?.data.excerpt || undefined }],
});
</script>

<template>
  <article v-if="doc" class="stack">
    <header>
      <time v-if="doc.data.publishedDate" :datetime="doc.data.publishedDate">{{ doc.data.publishedDate }}</time>
      <h1>{{ doc.data.title }}</h1>
      <p v-if="doc.data.excerpt" class="lead">{{ doc.data.excerpt }}</p>
    </header>
    <img
      v-if="doc.data.cover"
      class="cover"
      :src="doc.data.cover.url"
      :alt="doc.data.cover.alt"
      :width="doc.data.cover.width ?? undefined"
      :height="doc.data.cover.height ?? undefined"
    />
    <GengaBlocks :blocks="doc.data.body" :registry="blocks" :preview="preview" />
    <p v-if="doc.data.tags.length" class="tags">{{ doc.data.tags.join(' · ') }}</p>
  </article>
</template>
