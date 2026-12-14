import type { ComponentType } from 'react';
import type { AccessOverrides } from './access';
import type { BlockSchemas } from './fields/schema';
import type { Field, FieldValues, Fields } from './fields/types';

export type BlockDefinition<S extends Fields = Fields> = {
  type: string;
  label: string;
  description?: string;
  fields: S;
  /** The React component of the site. A headless config has none: the block is a schema only. */
  component?: ComponentType<FieldValues<S> & { _id: string; _type: string }>;
};

export function defineBlock<const S extends Fields>(block: BlockDefinition<S>): BlockDefinition<S> {
  return block;
}

export type PreviewUrlInput = { id: string; slug: string; collection: string; path: string };

export type CollectionConfig = {
  label: string;
  labelSingular: string;
  fields: Fields;
  /** The field that names a document in lists. */
  titleField: string;
  /** Public URL of a published document. Genga uses it for previews, redirects and sitemaps. */
  path: (slug: string) => string;
  /**
   * The page that shows the draft in the editor. Default: `path(slug)` on the site origin.
   * A URL on another origin needs this origin in the preview origins and a preview secret.
   * `false` hides the preview.
   */
  previewUrl?: ((doc: PreviewUrlInput) => string) | false;
  /** Field used to sort the public lists, newest first. Default: the publication date. */
  sortField?: string;
  access?: AccessOverrides;
};

/**
 * A single document without a slug or a URL, for the settings of the site: navigation, footer,
 * contact details. It has a draft, versions and a publish, like a document of a collection.
 */
export type GlobalConfig = {
  label: string;
  fields: Fields;
  access?: AccessOverrides;
};

export type GengaConfig = {
  collections: Record<string, CollectionConfig>;
  /** The globals of the site, by name. A name follows the slug rules: `site-settings`. */
  globals?: Record<string, GlobalConfig>;
  // oxlint-disable-next-line typescript/no-explicit-any -- each block has its own props type.
  blocks: BlockDefinition<any>[];
  media?: { maxUploadBytes?: number };
};

/**
 * @deprecated The server no longer reads this list: it refuses a slug whose path is under the admin,
 * media, public API, MCP or `/.well-known` path. Leaves at 1.0.
 */
export const RESERVED_SLUGS = new Set(['admin', 'media', 'api']);

const GLOBAL_PREFIX = 'global:';
const GLOBAL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The internal collection of a global in `genga_documents`. Its only document has the slug `name`. */
export function globalCollection(name: string): string {
  return `${GLOBAL_PREFIX}${name}`;
}

/** The name of the global of an internal collection, or null for a collection of the config. */
export function globalNameOf(collection: string): string | null {
  return collection.startsWith(GLOBAL_PREFIX) ? collection.slice(GLOBAL_PREFIX.length) : null;
}

/** The collections of the config, without the internal collections of the globals. */
export function contentCollections(config: GengaConfig): [string, CollectionConfig][] {
  return Object.entries(config.collections).filter(([name]) => globalNameOf(name) === null);
}

function checkGlobals(config: GengaConfig) {
  for (const name of Object.keys(config.collections)) {
    if (globalNameOf(name) !== null) {
      throw new Error(`Genga: the collection name "${name}" cannot start with "${GLOBAL_PREFIX}".`);
    }
  }
  for (const [name, global] of Object.entries(config.globals ?? {})) {
    if (!GLOBAL_NAME_PATTERN.test(name)) {
      throw new Error(`Genga: the global name "${name}" must use lower-case letters, digits and hyphens.`);
    }
    if (RESERVED_SLUGS.has(name)) throw new Error(`Genga: the global name "${name}" is reserved.`);
    if (Object.values(global.fields).some((field) => field.type === 'slug')) {
      throw new Error(`Genga: the global "${name}" cannot have a slug field.`);
    }
  }
}

/**
 * The config that the server uses: each global becomes the internal collection
 * `global:<name>`, so the documents service gives it a draft, versions and a publish. The
 * lists, the sitemap and the public collections skip these collections.
 */
export function withGlobals(config: GengaConfig): GengaConfig {
  checkGlobals(config);
  const globals = Object.entries(config.globals ?? {});
  if (!globals.length) return config;
  const collections = { ...config.collections };
  for (const [name, global] of globals) {
    collections[globalCollection(name)] = {
      label: global.label,
      labelSingular: global.label,
      fields: global.fields,
      titleField: '',
      path: () => '',
      previewUrl: false,
      access: global.access,
    };
  }
  return { ...config, collections };
}

export function defineConfig(config: GengaConfig): GengaConfig {
  checkGlobals(config);
  for (const [name, collection] of Object.entries(config.collections)) {
    const slugFields = Object.values(collection.fields).filter((field) => field.type === 'slug');
    if (slugFields.length !== 1 || collection.fields.slug?.type !== 'slug') {
      throw new Error(`Genga: the collection "${name}" needs exactly one slug field, named "slug".`);
    }
    if (!collection.fields[collection.titleField]) {
      throw new Error(`Genga: the collection "${name}" has no field "${collection.titleField}".`);
    }
  }
  const types = new Set<string>();
  for (const block of config.blocks) {
    if (types.has(block.type)) throw new Error(`Genga: the block type "${block.type}" is defined twice.`);
    types.add(block.type);
  }
  const checkRelations = (fields: Fields, where: string) => {
    for (const [name, field] of Object.entries(fields)) {
      if (field.type === 'relation' && globalNameOf(field.to) !== null) {
        throw new Error(`Genga: the relation field "${name}" of ${where} cannot point to a global.`);
      }
      if (field.type === 'relation' && !Object.hasOwn(config.collections, field.to)) {
        throw new Error(
          `Genga: the relation field "${name}" of ${where} points to an unknown collection "${field.to}".`,
        );
      }
      const { maxItems } = field.type === 'relation' ? field : { maxItems: undefined };
      if (maxItems !== undefined && !(Number.isInteger(maxItems) && maxItems > 0)) {
        throw new Error(`Genga: the relation field "${name}" of ${where} needs a maxItems of 1 or more.`);
      }
      if (field.type === 'group' || field.type === 'array') checkRelations(field.fields, where);
    }
  };
  for (const [name, collection] of Object.entries(config.collections)) {
    checkRelations(collection.fields, `the collection "${name}"`);
  }
  for (const [name, global] of Object.entries(config.globals ?? {})) {
    checkRelations(global.fields, `the global "${name}"`);
  }
  for (const block of config.blocks) checkRelations(block.fields as Fields, `the block "${block.type}"`);
  return config;
}

export function blockSchemas(config: GengaConfig): BlockSchemas {
  return Object.fromEntries(config.blocks.map((block) => [block.type, { fields: block.fields as Fields }]));
}

/** The config without React components and functions. The admin receives it from a loader. */
export type SerializedSchema = {
  /** With the internal collections of the globals (`global: true`), so the editor can show them. */
  collections: Record<
    string,
    {
      name: string;
      label: string;
      labelSingular: string;
      titleField: string;
      fields: Record<string, Field>;
      global?: true;
    }
  >;
  blocks: Record<string, { type: string; label: string; description?: string; fields: Record<string, Field> }>;
};

export function serializeSchema(config: GengaConfig): SerializedSchema {
  return {
    collections: Object.fromEntries(
      Object.entries(config.collections).map(([name, collection]) => [
        name,
        {
          name,
          label: collection.label,
          labelSingular: collection.labelSingular,
          titleField: collection.titleField,
          fields: collection.fields,
          ...(globalNameOf(name) !== null && { global: true as const }),
        },
      ]),
    ),
    blocks: Object.fromEntries(
      config.blocks.map((block) => [
        block.type,
        { type: block.type, label: block.label, description: block.description, fields: block.fields as Fields },
      ]),
    ),
  };
}

export function blockSchemasFromSerialized(schema: SerializedSchema): BlockSchemas {
  return Object.fromEntries(Object.values(schema.blocks).map((block) => [block.type, { fields: block.fields }]));
}
