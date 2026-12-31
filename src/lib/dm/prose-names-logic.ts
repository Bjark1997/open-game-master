// What the table reads of an id the model copied into its story (play runs
// r65c and q4b, 2026-12-30: GAME STATE prints raw ids, and the server writes
// "Name (id)" in its own refusals, which a model copies). Dependency-free, so
// scripts/test-enforce-prose-names.mjs can import it.

const ID_SOURCE = "(?<!roll:)\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b";
const GONE = "\uE002";

// A bracket that holds an id: "(id)", "(ID: id)", "(Kämpfer, id)", "[id]".
// The id goes with its label and one comma, whether the campaign knows it or
// not (the name stands beside it already); a bracket left with nothing goes
// whole, with the space before it.
const BRACKET = /([ \t]*)([(\[])([^()\[\]\n]*)([)\]])/g;
const LABELLED_ID = new RegExp(`^(?:[Ii][Dd][ \\t]*[:=][ \\t]*)?${ID_SOURCE}$`, "i");

function inBrackets(text: string): string {
  return text.replace(BRACKET, (whole, lead: string, open: string, inner: string, close: string) => {
    const pieces = inner.split(",").map((piece) => piece.trim());
    if (!pieces.some((piece) => LABELLED_ID.test(piece))) {
      return whole;
    }
    const kept = pieces.filter((piece) => piece && !LABELLED_ID.test(piece));
    return kept.length ? `${lead}${open}${kept.join(", ")}${close}` : "";
  });
}

// A raw id in the story ("a75118bc-f44c-4e8b-b49d-8918ec595639 schlägt zu")
// reads as the figure's name when `nameOfId` knows it (the campaign's sheets,
// NPCs and the fight's combatants). An id nobody holds is cut with what it
// leaves empty beside it (emphasis marks, quotation marks) and its space;
// nothing else in the text is touched. The server's own "[roll:<id>]" marker
// is never altered.
export function withoutBareIds(text: string, nameOfId: (id: string) => string | null): string {
  if (!new RegExp(ID_SOURCE, "i").test(text)) {
    return text;
  }
  return inBrackets(text)
    .replace(new RegExp(ID_SOURCE, "gi"), (id) => nameOfId(id) ?? GONE)
    .replace(/(\*\*|__|\*|_)[ \t]*\uE002[ \t]*\1/g, GONE)
    .replace(/„[ \t]*\uE002[ \t]*“|“[ \t]*\uE002[ \t]*”|"[ \t]*\uE002[ \t]*"|«[ \t\u00a0\u202f]*\uE002[ \t\u00a0\u202f]*»/g, GONE)
    .replace(/(^|\n)\uE002[ \t]+/g, "$1")
    .replace(/[ \t]*\uE002/g, "");
}
