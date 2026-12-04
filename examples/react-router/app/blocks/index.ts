import { defineBlockComponents } from '@genga-cms/react';
import { gengaConfig } from '../genga.config';
import { Hero } from './hero';
import { Image } from './image';
import { Quote } from './quote';
import { RichTextSection } from './rich-text';

export const blocks = defineBlockComponents(gengaConfig, {
  hero: Hero,
  'rich-text': RichTextSection,
  image: Image,
  quote: Quote,
});
