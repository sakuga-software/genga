<script lang="ts">
  let { data } = $props();
</script>

<div class="stack">
  <h1>Genga example</h1>
  {#if !data.pages.length && !data.posts.length}
    <p class="note">Nothing is published yet. Open the admin to write a page or a post.</p>
  {/if}
  {#if data.pages.length}
    <section aria-labelledby="pages-heading">
      <h2 id="pages-heading">Pages</h2>
      <ul>
        {#each data.pages as page (page.id)}
          <li><a href={page.path}>{page.data.title}</a></li>
        {/each}
      </ul>
    </section>
  {/if}
  {#if data.posts.length}
    <section aria-labelledby="posts-heading">
      <h2 id="posts-heading">Blog</h2>
      <ul class="posts">
        {#each data.posts as post (post.id)}
          <li>
            <a href={post.path}>{post.data.title}</a>
            {#if post.data.excerpt}<p>{post.data.excerpt}</p>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>
