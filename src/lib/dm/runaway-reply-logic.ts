import type { TableLanguage } from "@/lib/schemas/game-settings-options";
import { stopWordsFor } from "@/lib/language/language";
import { writtenInEnglish } from "@/lib/dm/pc-speech-logic";
import { createStreamingArtifactFilter } from "@/lib/story-prompt";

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

export type RunawaySign = "language" | "length";

export function createRunawayGuard(language: TableLanguage): { push(delta: string): RunawaySign | null } {
  const filter = createStreamingArtifactFilter();
  let newest = "";
  let length = 0;
  let readAt = LANGUAGE_WINDOW_CHARS;
  return {
    push(delta) {
      const visible = filter.push(delta);
      length += visible.length;
      newest = (newest + visible).slice(-LANGUAGE_WINDOW_CHARS);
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
