<script setup lang="ts">
import type { MediaObject } from 'genga';

// The compiler of Vue reads only literal prop types: these are the fields of `heroFields`.
defineProps<{ title: string; text: string; image: MediaObject | null; ctaLabel: string; ctaUrl: string }>();
</script>

<template>
  <section class="block hero">
    <div>
      <h2>{{ title }}</h2>
      <p v-if="text">{{ text }}</p>
      <a v-if="ctaLabel && ctaUrl" class="button" :href="ctaUrl">{{ ctaLabel }}</a>
    </div>
    <img
      v-if="image"
      :src="image.url"
      :alt="image.alt"
      :width="image.width ?? undefined"
      :height="image.height ?? undefined"
    />
  </section>
</template>
