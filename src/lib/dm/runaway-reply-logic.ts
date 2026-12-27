import type { TableLanguage } from "@/lib/schemas/game-settings-options";
import { stopWordsFor } from "@/lib/language/language";
import { writtenInEnglish } from "@/lib/dm/pc-speech-logic";
import { createStreamingArtifactFilter, REASONING_TAG } from "@/lib/story-prompt";

// A reply that is no narration, told while it still streams. When
// llama-server's reasoning budget runs out the model is made to end its
// thought, and about once in 200 turns Qwen3.6-35B went on thinking in the
// story itself: English talk of what it should do next, at a German table,
// to the reply cap (430 seconds for one line of a player's).
//
// Read off what the table would see, so reasoning a server left in the reply
// and a call written as text are neither. Two signs, and no list of phrases:
//
// - the wrong language: the newest stretch is English at a table of another
//   language, by the two languages' own stop words, as the players' words
//   are read (pc-speech-logic.ts writtenInEnglish);
// - the length: well past any narration a table can ask for. The one sign an
//   English table has.
//
// A third sign, in any language: the thought carried on in the reply as
// planning. Run 39 ("Ich kaufe das Seil.", 159 seconds): German text that
// thought about the call, a "</think>" inside it, and then "Ich werde purchase
// aufrufen. * ..." until the 5,120-token cap, 90 seconds. It is told by what
// narration never holds:
//
// - a reasoning tag in the reply after the narration began, or a closer
//   with no opener before it (the template swallowed the opener, and the
//   thought reached the table). A tag at the very start is the server's own
//   reasoning, which the stream filter hides, and is left alone;
// - a tool of this call named in backticks, once; or in quotes twice; a
//   name with an underscore bare twice; and, away from an English table
//   (whose stories say "rest" and "purchase"), a bare one three times.
//   The names come from the call's own tool list.
//
// Counted in characters, about four a token in English and three and a half
// in German: the stream says nothing of tokens.

// About 300 tokens: long enough that a letter read aloud or a foreign
// speaker's line is not the whole of it.
const LANGUAGE_WINDOW_CHARS = 1_200;
// The language is read again each time this much more has arrived.
const LANGUAGE_STEP_CHARS = 200;
// About 1,000 words. The fullest style asks for up to 300
// (narration-style-logic.ts), some 2,200 characters of German.
export const RUNAWAY_CHARS = 6_000;

export type RunawaySign = "language" | "length" | "planning";

// Narration before a reasoning tag that makes the tag a sign: more than the
// whitespace a template leaves ahead of its own.
const NARRATION_BEFORE_TAG_CHARS = 12;
// Tool names shorter than this are common words.
const LEAST_TOOL_NAME_CHARS = 4;
const QUOTES = "\"'\u201e\u201c\u201d\u2018\u2019\u201a\u00ab\u00bb\u2039\u203a";

// The names of a call's tools, from the list as it is sent.
export function toolNamesOf(tools: readonly unknown[] | undefined): string[] {
  const names: string[] = [];
  for (const tool of tools ?? []) {
    const entry = tool as { name?: unknown; function?: { name?: unknown } } | null;
    const name = typeof entry?.function?.name === "string" ? entry.function.name : entry?.name;
    if (typeof name === "string" && name.length >= LEAST_TOOL_NAME_CHARS && /^\w+$/.test(name)) {
      names.push(name);
    }
  }
  return names;
}

function toolMentions(names: readonly string[], english: boolean) {
  if (!names.length) {
    return () => false;
  }
  const alternation = [...names].sort((a, b) => b.length - a.length).join("|");
  const ticked = new RegExp(`\`(?:${alternation})(?!\\w)`);
  const quoted = new RegExp(`[${QUOTES}](?:${alternation})[${QUOTES}]`, "g");
  const bare = new RegExp(`(?<![\\w\`${QUOTES}])(${alternation})(?!\\w)`, "g");
  return (text: string) => {
    if (ticked.test(text)) {
      return true;
    }
    let spoken = (text.match(quoted) ?? []).length;
    let plain = 0;
    for (const [, name] of text.matchAll(bare)) {
      if (name!.includes("_")) {
        spoken += 1;
      } else {
        plain += 1;
      }
    }
    return spoken >= 2 || (!english && plain >= 3);
  };
}

export function createRunawayGuard(language: TableLanguage, toolNames: readonly string[] = []): { push(delta: string): RunawaySign | null } {
  const filter = createStreamingArtifactFilter();
  const namesTool = toolMentions(toolNames, language === "english");
  let newest = "";
  let length = 0;
  let narrated = "";
  let readAt = LANGUAGE_WINDOW_CHARS;
  let raw = "";
  let opened = false;
  return {
    push(delta) {
      const visible = filter.push(delta);
      // A tag can arrive in two pieces: the last of the text before is read again.
      const before = raw.slice(-24);
      raw = (raw + delta).slice(-RUNAWAY_CHARS);
      for (const tag of (before + delta).matchAll(new RegExp(REASONING_TAG, "gi"))) {
        if (tag.index + tag[0].length <= before.length) {
          continue;
        }
        const closes = tag[1] === "/";
        const told = narrated.trim().length >= NARRATION_BEFORE_TAG_CHARS;
        if (told && (closes ? !opened : true)) {
          return "planning";
        }
        opened ||= !closes;
      }
      length += visible.length;
      newest = (newest + visible).slice(-LANGUAGE_WINDOW_CHARS);
      narrated = (narrated + visible).slice(-RUNAWAY_CHARS - LANGUAGE_STEP_CHARS);
      if (visible && namesTool(narrated)) {
        return "planning";
      }
      if (length >= readAt) {
        readAt = length + LANGUAGE_STEP_CHARS;
        if (writtenInEnglish([newest], stopWordsFor(language), stopWordsFor("english"))) {
          return "language";
        }
      }
      return length > RUNAWAY_CHARS ? "length" : null;
    },
  };
}
