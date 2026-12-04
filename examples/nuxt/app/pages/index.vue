<script setup lang="ts">
import type { PublicDocument } from 'genga/remote';
import type { PageData, PostData } from '~/types';

type Home = { pages: PublicDocument<PageData>[]; posts: PublicDocument<PostData>[] };
const { data } = await useFetch<Home>('/api/home');
const pages = computed(() => data.value?.pages ?? []);
const posts = computed(() => data.value?.posts ?? []);
</script>

<template>
  <div class="stack">
    <h1>Genga example</h1>
    <p v-if="!pages.length && !posts.length" class="note">
      Nothing is published yet. Open the admin to write a page or a post.
    </p>
    <section v-if="pages.length" aria-labelledby="pages-heading">
      <h2 id="pages-heading">Pages</h2>
      <ul>
        <li v-for="page in pages" :key="page.id">
          <NuxtLink :to="page.path">{{ page.data.title }}</NuxtLink>
        </li>
      </ul>
    </section>
    <section v-if="posts.length" aria-labelledby="posts-heading">
      <h2 id="posts-heading">Blog</h2>
      <ul class="posts">
        <li v-for="post in posts" :key="post.id">
          <NuxtLink :to="post.path">{{ post.data.title }}</NuxtLink>
          <p v-if="post.data.excerpt">{{ post.data.excerpt }}</p>
        </li>
      </ul>
    </section>
  </div>
</template>
