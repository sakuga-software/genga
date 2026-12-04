<script setup lang="ts">
defineProps<{ quote: string; author: string }>();
</script>

<template>
  <figure class="block quote">
    <blockquote>
      <p>{{ quote }}</p>
    </blockquote>
    <figcaption v-if="author">{{ author }}</figcaption>
  </figure>
</template>
