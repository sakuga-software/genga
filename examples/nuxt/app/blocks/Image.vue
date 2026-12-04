<script setup lang="ts">
import type { MediaObject } from 'genga';

const props = defineProps<{ image: MediaObject | null; caption: string }>();
const srcset = computed(() => props.image?.sizes.map((size) => `${size.url} ${size.width}w`).join(', ') || undefined);
</script>

<template>
  <figure v-if="image" class="block image">
    <img
      :src="image.url"
      :srcset="srcset"
      :sizes="srcset ? '(min-width: 48rem) 48rem, 100vw' : undefined"
      :alt="image.alt"
      :width="image.width ?? undefined"
      :height="image.height ?? undefined"
      loading="lazy"
    />
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>
