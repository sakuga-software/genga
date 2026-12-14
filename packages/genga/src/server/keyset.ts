import { text } from '../i18n/messages';
import { isUuid } from '../uuid';
import { badRequest } from './errors';

/** A sort value. A list with more than one sort key gives an array of them. */
export type KeysetValue = string | number | boolean | null | KeysetValue[];

/**
 * The position of the last row of a page: its sort value, then its id. The next page starts
 * after it. Unlike an offset, a row that moves or is added between two pages makes no other
 * row show twice or not at all.
 */
export type KeysetPosition<TValue extends KeysetValue = KeysetValue> = { value: TValue; id: string };

export type KeysetPage<TItem> = { items: TItem[]; nextCursor: string | null };

/** A timestamp as `keysetTimestamp` writes it in SQL: UTC, with the microseconds of Postgres. */
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

/** The SQL expression of a timestamp column for a cursor. A JS `Date` would lose the microseconds. */
export const keysetTimestamp = (column: string): string =>
  `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

export function isKeysetTimestamp(value: unknown): value is string {
  return typeof value === 'string' && TIMESTAMP.test(value);
}

export function encodeKeyset(position: KeysetPosition): string {
  return Buffer.from(JSON.stringify([position.value, position.id])).toString('base64url');
}

function invalidCursor() {
  return badRequest(text('invalidCursor'));
}

function parseCursor(cursor: string): unknown {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }
}

/** Reads a cursor of `encodeKeyset`. No cursor gives null. A cursor that is not valid gives a 400. */
export function decodeKeyset<TValue extends KeysetValue>(
  cursor: string | null | undefined,
  isValue: (value: unknown) => value is TValue,
): KeysetPosition<TValue> | null {
  if (!cursor) return null;
  const parsed = parseCursor(cursor);
  if (!Array.isArray(parsed) || parsed.length !== 2) throw invalidCursor();
  const [value, id]: unknown[] = parsed;
  if (!isValue(value) || typeof id !== 'string' || !isUuid(id)) throw invalidCursor();
  return { value, id };
}

/** Reads a page size. No value gives `fallback`. A value that is not an integer from 1 to `max` gives a 400. */
export function pageLimit(value: string | number | null | undefined, fallback: number, max: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  const limit = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > max) throw badRequest(text('invalidLimit', { max }));
  return limit;
}

/** Cuts the `limit + 1` rows of a query to a page, with the cursor of the next page if there is one. */
export function toKeysetPage<TRow extends { id: string }, TItem>(
  rows: TRow[],
  limit: number,
  positionOf: (row: TRow) => KeysetPosition,
  toItem: (row: TRow) => TItem,
): KeysetPage<TItem> {
  const pageRows = rows.slice(0, limit);
  const last = pageRows.at(-1);
  const nextCursor = rows.length > limit && last ? encodeKeyset(positionOf(last)) : null;
  return { items: pageRows.map(toItem), nextCursor };
}
