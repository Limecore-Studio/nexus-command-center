// v2 (NCC#450, #130): a task's own tags. Free text, kept as the user typed it
// (no translation, no case change), so "Thesis" stays "Thesis". They sit
// beside the fixed `category` list rather than replacing it: older builds
// still read `category`, and the tags are an extra column on the server.

export const MAX_TAGS = 8;
export const MAX_TAG_LENGTH = 24;

/** "thesis, #errands ,Thesis" → ["thesis", "errands"]. A leading # is dropped,
 *  blanks and repeats (ignoring case) are skipped, the rest is capped. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,;\n]/)) {
    // By code point, as Postgres counts, so an emoji is never halved (NCC#482).
    const tag = Array.from(raw.trim().replace(/^#+\s*/, '')).slice(0, MAX_TAG_LENGTH).join('').trim();
    if (!tag) continue;
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

export function formatTags(tags: readonly string[] | null | undefined): string {
  return (tags ?? []).join(', ');
}

/** Whether a task carries a tag (ignoring case). */
export function hasTag(tags: readonly string[] | null | undefined, tag: string): boolean {
  const key = tag.toLocaleLowerCase();
  return (tags ?? []).some((t) => t.toLocaleLowerCase() === key);
}
