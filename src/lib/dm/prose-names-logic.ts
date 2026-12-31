// What a table in a language other than English reads of the GM's prose, once
// the model has copied the engine's own words into it (play runs r65c and
// q4b, 2026-12-30: "Witch Hunter bin ich", "Bjarks Second Wind", and the ids
// GAME STATE prints). Dependency-free, so scripts/test-prose-names.mjs can
// import it; the callers hand in the table's own name lookups
// (src/lib/content/names.ts contentName, the catalog's translate), so no word
// list is kept here.

const BARE_ID = /(?<!roll:)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

// A raw id in the story ("a75118bc-f44c-4e8b-b49d-8918ec595639 schlägt zu")
// reads as the figure's name, by the ids the campaign knows (its sheets, its
// fight's combatants), or goes when nobody holds it. The brackets it sat in
// and the space it leaves go too. The server's own "[roll:<id>]" markers are
// placed after this tidy and never pass through it.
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

// A run of capitalised English words, one to three: how the engine writes a
// class, an item or a rule ("Witch Hunter", "Second Wind", "Longsword").
const ENGLISH_NAME = /(?<![\p{L}\p{N}'’-])[A-Z][a-z]+(?:[ ](?:of|the|and|[A-Z][a-z]+)){0,3}(?![\p{L}\p{N}'’-])/gu;

// The names of the game an English-speaking model copied into a table's prose
// in the engine's English, in the table's own words: `translated` returns the
// table's word for a phrase, or the phrase as it was when it has none. From
// each word of a run the longest phrase is tried first and shortened from the
// right, so "Bjarks Second Wind" finds its last two words and "Witch Hunter
// bin ich" its first two, not the "Witch". A name the table's own people,
// places and foes carry (`kept`) is never touched.
export function withoutEnglishGameNames(text: string, translated: (phrase: string) => string, kept: ReadonlySet<string>): string {
  return text.replace(ENGLISH_NAME, (run) => {
    const words = run.split(" ");
    const out: string[] = [];
    let at = 0;
    while (at < words.length) {
      let step = 1;
      let word = words[at] ?? "";
      for (let length = words.length - at; length >= 1; length -= 1) {
        const phrase = words.slice(at, at + length).join(" ");
        if (kept.has(phrase)) {
          word = phrase;
          step = length;
          break;
        }
        const local = translated(phrase);
        if (local !== phrase) {
          word = local;
          step = length;
          break;
        }
      }
      out.push(word);
      at += step;
    }
    return out.join(" ");
  });
}
