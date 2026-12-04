<template>
  <div class="site">
    <header class="site-header">
      <NuxtLink to="/" class="site-name">Genga example</NuxtLink>
      <nav aria-label="Main">
        <NuxtLink to="/">Home</NuxtLink>
        <a href="/admin">Admin</a>
      </nav>
    </header>
    <main id="content">
      <NuxtPage />
    </main>
  </div>
</template>
