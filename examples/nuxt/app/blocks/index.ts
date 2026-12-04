import config from '../../genga.config.mjs';
import Hero from './Hero.vue';
import Image from './Image.vue';
import Quote from './Quote.vue';
import RichText from './RichText.vue';

export const blocks = defineBlockComponents(config, {
  hero: Hero,
  'rich-text': RichText,
  image: Image,
  quote: Quote,
});
