import { defineBlockComponents } from '@genga-cms/astro';
import config from '../../genga.config.mjs';
import Hero from './Hero.astro';
import Image from './Image.astro';
import Quote from './Quote.astro';
import RichText from './RichText.astro';

export const blocks = defineBlockComponents(config, {
  hero: Hero,
  'rich-text': RichText,
  image: Image,
  quote: Quote,
});
