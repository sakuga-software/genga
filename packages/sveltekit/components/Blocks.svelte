<script>
  /**
   * Renders a list of blocks, in order, each in its own error boundary. In a preview, the editor
   * can select each block, and the blocks follow each change of the editor.
   * @type {import('./index').BlocksProps}
   */
  let { blocks, registry, preview = false, class: className } = $props();
</script>

{#if blocks?.length}
  <div class={className}>
    {#each blocks as block, index (block._id)}
      {@const BlockComponent = registry[block._type]}
      {#if BlockComponent || preview}
        <div
          data-genga-block-type={block._type}
          data-genga-block={preview ? index : undefined}
          data-genga-block-id={preview ? block._id : undefined}
        >
          {#if BlockComponent}
            <svelte:boundary onerror={(error) => console.error(`[genga] The block "${block._type}" failed to render.`, error)}>
              <BlockComponent {...block} />
              {#snippet failed()}
                {#if preview}
                  <div role="alert" data-genga-block-error="">The block “{block._type}” cannot render. Check its fields.</div>
                {/if}
              {/snippet}
            </svelte:boundary>
          {:else}
            <p data-genga-block-missing="">No component for the block “{block._type}”.</p>
          {/if}
        </div>
      {/if}
    {/each}
  </div>
{/if}
