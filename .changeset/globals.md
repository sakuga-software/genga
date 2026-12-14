---
'genga': minor
'@genga-cms/next': minor
'@genga-cms/sveltekit': minor
'@genga-cms/nuxt': minor
---

pr: 88

Add globals: single documents without a slug or a URL, for the settings of a site. Declare them in `globals` of the config, edit them under **Site** in the admin, and read them with `getGlobal(name)` in both modes or with `GET /api/v1/globals/{name}`. A publish gives a `global.published` event with the tag `genga:g:<name>`; `globalTagsFor(name)` gives the tags of the read. Events now have a `global` field, `null` for document and media events.
