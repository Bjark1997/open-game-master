// What the table reads of an id the model copied into its story (play runs
// r65c and q4b, 2026-12-30: GAME STATE prints raw ids, a model can write one
// into a sentence). Dependency-free, so scripts/test-enforce-prose-names.mjs
// can import it.

const BARE_ID = /(?<!roll:)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

// A raw id in the story ("a75118bc-f44c-4e8b-b49d-8918ec595639 schlägt zu")
// reads as the figure's name when `nameOfId` knows it (the campaign's sheets,
// NPCs and the fight's combatants). An id nobody holds is cut, with the
// brackets it sat in and the space it leaves, so no raw id reaches the table.
// The server's own "[roll:<id>]" marker is never touched.
export function withoutBareIds(text: string, nameOfId: (id: string) => string | null): string {
  if (!BARE_ID.test(text)) {
    return text;
  }
  BARE_ID.lastIndex = 0;
  return text
    .replace(BARE_ID, (id) => nameOfId(id) ?? "\uE002")
    .replace(/[ \t]*[(\[][ \t]*\uE002[ \t]*[)\]]/g, "")
    .replace(/[ \t]*\uE002/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.;:!?])/g, "$1");
}
