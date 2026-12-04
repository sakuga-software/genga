<script lang="ts">
  import { RichText } from '@genga-cms/sveltekit/components';
  import type { RichTextDoc } from 'genga';

  let { content }: { content: RichTextDoc | null } = $props();
</script>

<RichText value={content} class="block prose" />
