import { richTextToHtml, type RichTextDoc } from 'genga';
import { defineComponent, h, onErrorCaptured, ref, watch, type Component, type PropType } from 'vue';

type Block = { _id: string; _type: string } & Record<string, unknown>;

function declaresProp(component: Component, name: string): boolean {
  const props = (component as { props?: unknown }).props;
  if (Array.isArray(props)) return props.includes(name);
  return typeof props === 'object' && props !== null && name in props;
}

/**
 * The props of a block component: its field values, and `_id` and `_type` when the component
 * declares them. Vue renders an undeclared prop as an attribute of the root element.
 */
function blockProps(component: Component, { _id, _type, ...fields }: Block): Record<string, unknown> {
  return {
    ...fields,
    ...(declaresProp(component, '_id') ? { _id } : {}),
    ...(declaresProp(component, '_type') ? { _type } : {}),
  };
}

/** Keeps the page up when one block fails. In a preview it shows a notice in place of the block. */
const GengaBlockBoundary = defineComponent({
  name: 'GengaBlockBoundary',
  props: { type: { type: String, required: true }, preview: Boolean, block: { type: Object, required: true } },
  setup(props, { slots }) {
    const failed = ref(false);
    // The editor sends new field values at each change: a preview renders the block again.
    watch(
      () => props.block,
      () => {
        if (props.preview) failed.value = false;
      },
    );
    onErrorCaptured((error) => {
      console.error(`[genga] The block "${props.type}" failed to render.`, error);
      failed.value = true;
      return false;
    });
    return () => {
      if (!failed.value) return slots.default?.();
      if (!props.preview) return null;
      return h(
        'div',
        { role: 'alert', 'data-genga-block-error': '' },
        `The block “${props.type}” cannot render. Check its fields.`,
      );
    };
  },
});

/**
 * Renders a list of blocks, in order, each in its own error boundary. In a preview, the
 * editor can select each block, and the blocks follow each change of the editor.
 */
export const GengaBlocks = defineComponent({
  name: 'GengaBlocks',
  props: {
    blocks: { type: Array as PropType<readonly Block[] | null | undefined>, default: undefined },
    registry: { type: Object as PropType<Readonly<Record<string, Component>>>, required: true },
    /** True in a preview. */
    preview: Boolean,
  },
  setup(props) {
    return () => {
      if (!props.blocks?.length) return null;
      return h(
        'div',
        props.blocks.map((block, index) => {
          const BlockComponent = props.registry[block._type];
          if (!BlockComponent && !props.preview) return null;
          const content = BlockComponent
            ? h(BlockComponent, blockProps(BlockComponent, block))
            : h('p', { 'data-genga-block-missing': '' }, `No component for the block “${block._type}”.`);
          return h(
            'div',
            {
              key: block._id,
              'data-genga-block-type': block._type,
              'data-genga-block': props.preview ? index : undefined,
              'data-genga-block-id': props.preview ? block._id : undefined,
            },
            [h(GengaBlockBoundary, { type: block._type, preview: props.preview, block }, () => content)],
          );
        }),
      );
    };
  },
});

/**
 * Renders a rich text field. It builds the HTML from the TipTap JSON with the allowlist
 * renderer of Genga, and ignores the `html` that came with it.
 */
export const GengaRichText = defineComponent({
  name: 'GengaRichText',
  props: { value: { type: Object as PropType<RichTextDoc | null | undefined>, default: undefined } },
  setup(props) {
    return () => {
      const html = richTextToHtml(props.value);
      return html ? h('div', { innerHTML: html }) : null;
    };
  },
});

export default GengaBlocks;
