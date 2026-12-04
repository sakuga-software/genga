<script>
  import { richTextToHtml } from 'genga';

  /**
   * Renders a rich text field. It builds the HTML from the TipTap JSON with the allowlist
   * renderer of Genga, and ignores the `html` that came with it.
   * @type {import('./index').RichTextProps}
   */
  let { value, class: className } = $props();
  const html = $derived(richTextToHtml(value));
</script>

{#if html}
  <div class={className}>{@html html}</div>
{/if}
