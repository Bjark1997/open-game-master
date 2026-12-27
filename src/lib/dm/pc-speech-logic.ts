// The lines a narration put in a player character's mouth that the players
// never gave it (play-test 2026-12-19, Qwen3.6-35B). The prompt forbids
// inventing a player character's words (prompt-rules.ts), and a small model
// does it all the same: the player offered help and asked three questions,
// and the story answered for her, "Wir nehmen den Auftrag an." The claims
// reader already says who speaks each quoted line (claims-logic.ts speaker),
// so this costs no model call.
//
// A line is the player's when it shares a word with what the players wrote
// this turn where they declared speech, and repeats most of what they wrote
// where they declared a deed (play run 39, 2026-12-26): the player's own quote told back, or what they declared put
// into speech ("Sera fragt den Wirt nach Arbeit" told as "Habt Ihr Arbeit?").
// Words are compared by their first five letters, so "fragt" and "frage"
// are one, and stop words never count. A companion the GM plays is the GM's
// to voice. Pure, for the test suite.
//
// The reader's speaker is not enough to cut on: in play (r13, 2026-12-19)
// it gave six lines of the AI companion to the player's character, each
// after a sentence that named her ("Er blickt zu Sera." „Soll ich die Tür
// aufbrechen?“), and the companion's answers were lost. A line is cut only
// where the prose itself makes it the character's (pcLineCuts).
//
// Cutting takes a line out of the story the table reads, so every doubt
// keeps the line. A line of short words alone ("Ja.", "No.") is held to the
// player's every word, not to the words a search compares, which it has none
// of; words written in English at a table of another language are compared
// with nothing; and a line whose tag carries more of the story than who
// spoke ("..., ruft Sera und lässt ihren Streitkolben niedersausen.") stays
// with it, since the sentence cannot lose the line and keep the blow.

import { searchWords, textKey } from "../language/text-logic.ts";
import { QUOTE, quotedText } from "./quote-logic.ts";
import type { SpokenLine } from "./speech.ts";

const STEM = 5;

const allWords = (text: string) => textKey(text).split(" ").filter(Boolean);

// Words that mark a player's line as one that declares talking ("fragt den
// Wirt", "sage ihm", "I ask"), as their first letters in textKey form. Where
// a player declared speech, the story putting it into words shares a word or
// two with it; where they declared a deed ("Ich zähle mein Gold", "Fackel
// anzünden"), a quoted line of the character is the story's own invention and
// must repeat most of what they wrote to be theirs (play run 39, 2026-12-26:
// 22 of 208 turns gave the hero an unwritten line after such a deed).
const SPEECH_STEMS = ["sag", "sprech", "spric", "red", "frag", "antwort", "ruf", "schrei", "fluster", "brull", "bitt", "erzahl", "berichte", "begruss", "gruss", "verhand", "uberred", "uberzeug", "einschucht", "lug", "schwor", "versprech", "droh", "warn", "fluch", "sing", "nenn", "erklar", "befehl", "say", "said", "tell", "ask", "speak", "talk", "call", "shout", "whisper", "answer", "reply", "greet", "persuad", "negotiat", "intimidat", "swear", "promis", "threat", "bargain", "haggle", "plead", "command", "demand", "yell", "announce", "explain", "dic", "parl", "chied", "rispond", "grid", "repond", "habl", "pregunt", "respond", "grit", "zeg", "vraag", "antwoord", "roep", "svar", "ropa", "mow", "pyt", "odpow", "rzek"];

// A colon after the words introduces what the character says ("Dico: andiamo").
const declaresSpeech = (text: string) => /["“„»«:]/.test(text) || allWords(text).some((word) => SPEECH_STEMS.some((stem) => word.startsWith(stem)));

export function unsaidPlayerLines(
  spoken: readonly SpokenLine[],
  players: ReadonlySet<string>,
  playerWords: readonly string[],
  stopWords: ReadonlySet<string>,
): SpokenLine[] {
  const every = new Set(playerWords.flatMap(allWords));
  const lines = playerWords.map((text) => ({
    said: new Set(searchWords(text, stopWords).map((word) => word.slice(0, STEM))),
    spoke: declaresSpeech(text),
  }));
  return spoken.filter((entry) => {
    if (entry.speaker.kind !== "pc" || !players.has(entry.speaker.id)) {
      return false;
    }
    const content = searchWords(entry.line, stopWords);
    if (content.length) {
      // Theirs when a line of the players says it: one shared word is enough
      // where they declared speech; after a deed the line must repeat the
      // majority of its content words, and be most of what they wrote.
      return !lines.some(({ said, spoke }) => {
        const shared = content.filter((word) => said.has(word.slice(0, STEM))).length;
        return spoke ? shared >= 1 : shared * 2 >= content.length && shared * 2 > said.size;
      });
    }
    // Only short words and stop words ("Ja.", "No.", "Ok, go."): none is
    // compared above, so the line matched nothing, the player's own "Ja."
    // included, and was cut as invented. It is theirs when they wrote every
    // word of it.
    const line = allWords(entry.line);
    return line.length > 0 && !line.every((word) => every.has(word));
  });
}

// Whether the players wrote in English at a table of another language: two
// or more words only English's stop list holds, and more than twice those
// only the table's does (a word the two languages share, as "will" is,
// stands in one list alone). A player may write English at any table
// (turn-end-words-logic.ts), the story then tells their line in the table's
// language, and no word of the two is the same: 'Sera says: "I will stay
// with the wounded."' told as "Ich bleibe bei den Verwundeten" was cut as a
// line no player wrote.
export function writtenInEnglish(playerWords: readonly string[], tableStops: ReadonlySet<string>, englishStops: ReadonlySet<string>): boolean {
  const written = playerWords.flatMap(allWords);
  const english = written.filter((word) => englishStops.has(word) && !tableStops.has(word)).length;
  const table = written.filter((word) => tableStops.has(word) && !englishStops.has(word)).length;
  return english >= 2 && english > table * 2;
}

// Words before a name that make it no speaker ("blickt zu Sera", "looks at
// Sera"): prepositions of the table languages.
const NOT_SUBJECT = new Set(["zu", "an", "auf", "mit", "bei", "für", "von", "nach", "über", "um", "to", "at", "toward", "towards", "with", "for", "from", "on", "à", "a", "de", "vers", "avec", "pour", "con", "para", "hacia", "per", "da", "verso", "till", "med", "för", "op", "naar", "met", "voor", "na", "do", "dla"]);

const SENTENCE_END = /[.!?…]["“”»]?\s+/g;

// The most words a tag or a lead-in holds while it only says who speaks
// ("fragt sich Sera leise", "Sera says with a tired smile"). A longer one
// tells more of the story, and is cut with nothing.
const TAG_WORDS = 6;
const wordCount = (segment: string) => segment.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

// The words of a tag that make the one addressed or the one pointed at the
// speaker: "sagst du", "ruft ihr", "sagt sie", "murmelt er", "she says".
// "du" is the player's own character wherever the table is told in the second
// person; "sie" and "er" are theirs when no other name stands in
// the lines around (play run 39: „Ich habe 14 Goldstücke“, sagst du., „Wir
// haben genug“, murmelt sie.).
const SECOND_PERSON = new Set(["du", "you"]);
const THIRD_PERSON = new Set(["sie", "er", "she", "he"]);

function namesSubject(segment: string, names: readonly string[], pronoun = false): boolean {
  const words = segment.replace(/[,:;—–-]/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 4);
  if (words.some((word, at) => names.includes(word.replace(/[^\p{L}\p{M}'’-]/gu, "")) && !NOT_SUBJECT.has((words[at - 1] ?? "").toLowerCase()))) {
    return true;
  }
  return words.some((word, at) => {
    const bare = word.replace(/[^\p{L}\p{M}'’-]/gu, "").toLowerCase();
    return at > 0 && !NOT_SUBJECT.has(words[at - 1].toLowerCase()) && (SECOND_PERSON.has(bare) || (pronoun && THIRD_PERSON.has(bare)));
  });
}

// Whether one of `others` (the party's other characters) is named in `text`:
// a "sie" or "er" there may be theirs, so it names no one.
function namesOthers(text: string, others: readonly string[]): boolean {
  const words = new Set(text.split(/[^\p{L}\p{M}'’-]+/u));
  return others.some((name) => words.has(name));
}

// A cut: the span [from, to) of the passage, the sentences of it that carry
// the line and its tag (claims-logic.ts withoutSentences), or `literal` put
// in its place when the span's other words are the story and stay.
export type PcCut = { from: number; to: number; pieces: string[]; literal?: string };

// What to cut for a quoted `line` the reader gave the character called
// `names`, or null when the prose does not make the line theirs: its own tag
// names them as the one speaking ("„…“, fragt Sera leise." / "Sera sagt:
// „…“" / '"…," Sera says.'), or, with no tag, the sentence just before it
// opens on their name ("Sera nickt. „…“"). A tag after the line goes with
// it, so no ", fragt sich Sera leise." is left standing.
//
// `pieces` are cut from text[from, to) alone (claims-logic.ts
// withoutSentences): the span of the line, its lead-in and its tag. Cut from
// the whole passage, a tag's words took the first sentence that held them,
// so an earlier „Ich bleibe hier“, sagt Sera. the player did write went in
// place of the tag, which stayed behind on its own.
type Placed = { start: number; end: number; quoted: string; sentenceStart: number; before: string; rest: string; after: string; previousSentence: string; previousStart: number; ends: RegExpMatchArray[] };

// Where `line` stands in `text` and the words around it: its sentence's lead-in,
// the tag that runs on after it, and the sentence before.
function placeLine(text: string, line: string): Placed | null {
  const want = line.replace(/\s+/g, " ").trim();
  for (const match of text.matchAll(QUOTE)) {
    const quoted = quotedText(match).replace(/\s+/g, " ");
    if (!want || !(quoted.includes(want) || want.includes(quoted))) {
      continue;
    }
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const ends = [...text.slice(0, start).matchAll(SENTENCE_END)];
    const sentenceStart = ends.length ? (ends[ends.length - 1].index ?? 0) + ends[ends.length - 1][0].length : 0;
    const rest = text.slice(end);
    // A line that closes on a comma runs on into its tag whatever letter the
    // tag opens on, as English writes it ('"We accept," Sera says.').
    const tag = quoted.endsWith(",") ? /^[ \t]*[^.!?\n]+[.!?]?/u : /^[ \t]*(?:[,:]|[\p{Ll}])[^.!?\n]*[.!?]?/u;
    const previousStart = ends.length > 1 ? (ends[ends.length - 2].index ?? 0) + ends[ends.length - 2][0].length : 0;
    return { start, end, quoted, sentenceStart, before: text.slice(sentenceStart, start), rest, after: tag.exec(rest)?.[0] ?? "", previousSentence: ends.length ? text.slice(previousStart, sentenceStart) : "", previousStart, ends };
  }
  return null;
}

// The quoted lines a passage tags with the second person ("„…“, sagst du",
// "du rufst: „…“"): the player's own character speaks them wherever the story
// is told to "you". The claims reader lists only the people a passage names
// (claims-logic.ts namedSpeakers), and a story told in the second person never
// names the hero, so it gave no speaker for them and the guard never saw the
// line (play run 39: „Ich habe 14 Goldstücke“, sagst du zu Greta.).
export function secondPersonLines(text: string): string[] {
  return [...text.matchAll(QUOTE)].flatMap((match) => {
    const quoted = quotedText(match).replace(/\s+/g, " ");
    const placed = placeLine(text, quoted);
    return placed && placed.after.trim() && wordCount(placed.after) <= TAG_WORDS && namesSubject(placed.after, [], false) ? [quoted] : [];
  });
}

// The second-person lines of `parts` as lines of the player's character, for
// the guard: whose they are only when one hero can be meant, the party's only
// player character or the only one whose player wrote this turn. A line the
// reader already gave someone stays theirs.
export function secondPersonSpeech(
  parts: readonly string[],
  spoken: readonly SpokenLine[],
  heroes: readonly { id: string; name: string }[],
  seats: ReadonlySet<string>,
): SpokenLine[] {
  const writing = heroes.filter((hero) => seats.has(hero.id));
  const [hero, ...others] = heroes.length === 1 ? heroes : writing;
  if (!hero || others.length) {
    return [];
  }
  return [...new Set(parts.flatMap(secondPersonLines))]
    .filter((line) => !spoken.some((entry) => entry.line === line))
    .map((line) => ({ line, speaker: { kind: "pc" as const, id: hero.id, name: hero.name } }));
}

export function pcLineCuts(text: string, line: string, names: readonly string[], others: readonly string[] = []): PcCut | null {
  const placed = placeLine(text, line);
  if (!placed) {
    return null;
  }
  const { start, end, quoted, sentenceStart, before, rest, after, previousSentence, previousStart, ends } = placed;
  {
    if (wordCount(after) > TAG_WORDS) {
      return null;
    }
    // A pronoun tag names no one when another character of the party is named
    // around the line, nor when the character itself is the one spoken to.
    const pronoun = !namesOthers(`${previousSentence} ${before} ${after}`, others) && !namesOthers(after, names);
    if (wordCount(before) > TAG_WORDS) {
      // A long lead-in that opens on the character ("Sera greift nach ihrem
      // Feuerzeug, „…?“"): the line alone goes, the lead-in stays as a
      // sentence of its own, with no tag of it left behind.
      if (after.trim() || !names.includes(before.trim().split(/\s+/)[0].replace(/[^\p{L}\p{M}'’-]/gu, ""))) {
        return null;
      }
      const lead = before.replace(/[\s,:;—–-]+$/u, "");
      return { from: sentenceStart, to: end, pieces: [], literal: /[.!?…]$/.test(lead) ? lead : `${lead}.` };
    }
    if (after.trim()) {
      return namesSubject(after, names, pronoun) ? { from: sentenceStart, to: end + after.length, pieces: [quoted, after.trim()] } : null;
    }
    if (before.trim()) {
      return namesSubject(before, names) ? { from: sentenceStart, to: end, pieces: [quoted] } : null;
    }
    const previous = ends.length ? text.slice(previousStart, sentenceStart) : "";
    return previous.trim() && names.includes(previous.trim().split(/\s+/)[0].replace(/[^\p{L}\p{M}'’-]/gu, "")) ? { from: start, to: end, pieces: [quoted] } : null;
  }
}
