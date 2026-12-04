<script setup lang="ts">
import type { RichTextDoc } from 'genga';

defineProps<{ content: RichTextDoc | null }>();
</script>

<template>
  <GengaRichText :value="content" class="block prose" />
</template>
