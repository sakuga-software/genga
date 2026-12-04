<script lang="ts">
  import '#lib/site.css';

  let { children } = $props();
</script>

<svelte:head><title>Genga example</title></svelte:head>

<div class="site">
  <header class="site-header">
    <a href="/" class="site-name">Genga example</a>
    <nav aria-label="Main">
      <a href="/">Home</a>
      <a href="/admin" data-sveltekit-reload>Admin</a>
    </nav>
  </header>
  <main id="content">
    {@render children()}
  </main>
</div>
