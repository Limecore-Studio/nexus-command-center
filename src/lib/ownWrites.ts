// NCC#525: postgres_changes also reaches the device that made the write, and an
// event carries no device id, so each own edit ran a full sync. The push notes
// every row it sends; one event per send for that row is its echo.

const WINDOW_MS = 30_000;
const sent = new Map<string, { count: number; until: number }>();

export function noteOwnWrite(rowId: string): void {
  const now = Date.now();
  if (sent.size > 500) for (const [id, e] of sent) if (e.until <= now) sent.delete(id);
  const entry = sent.get(rowId);
  sent.set(rowId, { count: (entry && entry.until > now ? entry.count : 0) + 1, until: now + WINDOW_MS });
}

/** The send failed: nothing will echo. */
export function forgetOwnWrite(rowId: string): void {
  const entry = sent.get(rowId);
  if (entry && --entry.count <= 0) sent.delete(rowId);
}

/** Whether a change event is this device's own write coming back. Anything
 *  unsure says no, which only costs a sync. */
export function isOwnEcho(event: unknown): boolean {
  const e = event as { new?: { id?: unknown }; old?: { id?: unknown } } | null | undefined;
  const id = e?.new?.id ?? e?.old?.id;
  if (typeof id !== 'string') return false;
  const entry = sent.get(id);
  if (!entry || entry.until <= Date.now()) return false;
  forgetOwnWrite(id);
  return true;
}
