// The request body, separate from index.ts so it can be tested in Node.

/** The body's JSON object, or null for anything else: not JSON, `null`, an
 *  array or a bare value (NCC#473). */
export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
