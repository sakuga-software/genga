import type { RichTextDoc } from 'genga';
import type { PublicDocument } from 'genga/remote';
import type { Component } from 'svelte';

export type BlocksProps = {
  blocks: readonly ({ _id: string; _type: string } & Record<string, unknown>)[] | null | undefined;
  // oxlint-disable-next-line typescript/no-explicit-any -- each block has its own props type.
  registry: Readonly<Record<string, Component<any>>>;
  /** True in a preview. */
  preview?: boolean;
  class?: string;
};

export type RichTextProps = { value: RichTextDoc | null | undefined; class?: string };

/** Renders a list of blocks, in order, each in its own error boundary. */
export const Blocks: Component<BlocksProps>;

/** Renders a rich text field with the allowlist renderer of Genga. */
export const RichText: Component<RichTextProps>;

/**
 * The document of a page, live in a preview: `current` follows each change of the editor.
 * Call it in the script of a page component.
 */
export function gengaPreview<T>(
  doc: () => PublicDocument<T>,
  preview: () => boolean,
  adminOrigin: () => string | null,
): { readonly current: PublicDocument<T> };
