<script lang="ts">
  let { quote, author }: { quote: string; author: string } = $props();
</script>

<figure class="block quote">
  <blockquote>
    <p>{quote}</p>
  </blockquote>
  {#if author}<figcaption>{author}</figcaption>{/if}
</figure>
