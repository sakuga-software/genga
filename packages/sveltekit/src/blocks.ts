import type { BlockDefinition, FieldValues, GengaConfig } from 'genga';
import type { Component } from 'svelte';

/** The props of the component of a block: its field values, `_id` and `_type`. */
export type BlockProps<B extends Pick<BlockDefinition, 'fields'>> = FieldValues<B['fields']> & {
  _id: string;
  _type: string;
};

// oxlint-disable-next-line typescript/no-explicit-any -- each block has its own props type.
export type BlockRegistry = Readonly<Record<string, Component<any>>>;

/**
 * Maps the block types of the config to Svelte components. A key that is not a block type of
 * the config throws, so a typo does not hide a block. A block type without a component
 * renders nothing on the site and a notice in a preview.
 */
export function defineBlockComponents<const R extends BlockRegistry>(
  config: Pick<GengaConfig, 'blocks'>,
  components: R,
): R {
  const types = new Set(config.blocks.map((block) => block.type));
  const unknown = Object.keys(components).filter((type) => !types.has(type));
  if (unknown.length) {
    throw new Error(`Genga: ${unknown.map((type) => `"${type}"`).join(', ')} is not a block type of the config.`);
  }
  return Object.freeze({ ...components });
}
