import { defineBlockComponents } from '@genga-cms/sveltekit';
import config from '../../../genga.config.mjs';
import Hero from './Hero.svelte';
import Image from './Image.svelte';
import Quote from './Quote.svelte';
import RichText from './RichText.svelte';

export const blocks = defineBlockComponents(config, {
  hero: Hero,
  'rich-text': RichText,
  image: Image,
  quote: Quote,
});
