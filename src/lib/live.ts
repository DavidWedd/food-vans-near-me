/** Helpers for "I'm here" pins. A vendor can have more than one pin at once on Premium. */

/** Most pins a vendor can have on the map at the same time. */
export const MAX_LIVE_PINS = 5;

type LiveRow = { expires_at: string; started_at?: string | null };

/**
 * The pins from a database row that haven't expired yet, newest first.
 * Accepts the related rows as an array, a single object (older one-pin data) or null.
 */
export function activePins<T extends LiveRow>(rows: T | T[] | null | undefined): T[] {
  const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
  const now = Date.now();
  return list
    .filter((r) => new Date(r.expires_at).getTime() > now)
    .sort((a, b) => String(b.started_at ?? '').localeCompare(String(a.started_at ?? '')));
}
