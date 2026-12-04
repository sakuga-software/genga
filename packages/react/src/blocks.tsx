import type { BlockData, BlockDefinition, FieldValues, GengaConfig } from 'genga';
import { Component, type ComponentType, type ErrorInfo, type ReactNode } from 'react';

/** The props of the component of a block: its field values, `_id` and `_type`. */
export type BlockProps<B extends Pick<BlockDefinition, 'fields'>> = FieldValues<B['fields']> & {
  _id: string;
  _type: string;
};

// oxlint-disable-next-line typescript/no-explicit-any -- each block has its own props type.
export type BlockRegistry = Readonly<Record<string, ComponentType<any>>>;

/**
 * Maps the block types of the config to React components. A key that is not a block type of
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

type BoundaryProps = { type: string; preview: boolean; children: ReactNode };

type BoundaryState = { failed: boolean; children: ReactNode };

/** Keeps the page up when one block fails. In a preview it shows a notice in place of the block. */
class BlockBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false, children: this.props.children };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  /** In a preview, the boundary renders new children again after a failure. The editor sends new field values at each change. */
  static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
    if (props.children === state.children) return null;
    if (state.failed && !props.preview) return null;
    return { failed: false, children: props.children };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[genga] The block "${this.props.type}" failed to render.`, error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (!this.props.preview) return null;
    return (
      <div role="alert" data-genga-block-error="">
        The block “{this.props.type}” cannot render. Check its fields.
      </div>
    );
  }
}

export type BlocksProps = {
  blocks: readonly BlockData[] | null | undefined;
  registry: BlockRegistry;
  /** True in a preview: the editor can select each block with a click. */
  preview?: boolean;
  className?: string;
};

/**
 * Renders a list of blocks, in order, each in its own error boundary. In a preview, give it the
 * blocks of `usePreviewData`: they follow each change of the editor.
 */
export function Blocks({ blocks, registry, preview = false, className }: BlocksProps) {
  if (!blocks?.length) return null;
  return (
    <div className={className}>
      {blocks.map((block, index) => {
        const BlockComponent = Object.hasOwn(registry, block._type) ? registry[block._type] : undefined;
        if (!BlockComponent && !preview) return null;
        return (
          <div
            key={block._id}
            data-genga-block-type={block._type}
            data-genga-block={preview ? index : undefined}
            data-genga-block-id={preview ? block._id : undefined}
          >
            <BlockBoundary type={block._type} preview={preview}>
              {BlockComponent ? (
                <BlockComponent {...block} />
              ) : (
                <p data-genga-block-missing="">No component for the block “{block._type}”.</p>
              )}
            </BlockBoundary>
          </div>
        );
      })}
    </div>
  );
}
