import type { FieldValues } from 'genga';
import type { pageFields, postFields } from '../../genga.config.mjs';

export type PageData = FieldValues<typeof pageFields>;
export type PostData = FieldValues<typeof postFields>;
