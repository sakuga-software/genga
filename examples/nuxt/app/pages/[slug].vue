<script setup lang="ts">
import { blocks } from '~/blocks';
import type { PageData } from '~/types';

const route = useRoute();
const { doc, preview } = await useGengaPage<PageData>('pages', String(route.params.slug));
useHead({
  title: () => doc.value?.data.title,
  meta: [{ name: 'description', content: () => doc.value?.data.description || undefined }],
});
</script>

<template>
  <article v-if="doc" class="stack">
    <h1>{{ doc.data.title }}</h1>
    <GengaBlocks :blocks="doc.data.body" :registry="blocks" :preview="preview" />
  </article>
</template>
