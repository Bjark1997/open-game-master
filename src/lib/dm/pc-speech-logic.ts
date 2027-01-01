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

import { searchWords, tableLowerCase, textKey } from "../language/text-logic.ts";
import { QUOTE, quotedText } from "./quote-logic.ts";
import { withoutSentences } from "./claims-logic.ts";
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
  // The player-word reader's reading of whether the players' words are the
  // character's own speech (player-word-read.ts), in any language. It only
  // adds speech to what the stems find: never cuts a line the stems kept.
  speaks?: boolean,
): SpokenLine[] {
  const every = new Set(playerWords.flatMap(allWords));
  const lines = playerWords.map((text) => ({
    said: new Set(searchWords(text, stopWords).map((word) => word.slice(0, STEM))),
    spoke: speaks === true || declaresSpeech(text),
  }));
  return spoken.filter((entry) => {
    if (entry.speaker.kind !== "pc" || !players.has(entry.speaker.id)) {
      return false;
    }
    const content = searchWords(entry.line, stopWords);
    if (content.length) {
      // Theirs when a line of the players says it: one shared word is enough
      // where they declared speech; after a deed the line must repeat every
      // content word of it, and be most of what they wrote ("Fackel
      // anzünden" does not make "Ich habe keine Fackel… ich kann eine Kerze
      // anzünden" the player's: play run 39, case 14).
      return !lines.some(({ said, spoke }) => {
        const shared = content.filter((word) => said.has(word.slice(0, STEM))).length;
        return spoke ? shared >= 1 : shared === content.length && shared * 2 > said.size;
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

// A sentence of a kept line with this many content words or more, none of
// them a word the players wrote, is the story's own promise or plan, not
// theirs (play test r54: the player asked the innkeeper where the goblin was
// last seen; the story added "Wir werden sehen, was wir tun können."). One
// content word or none ("Danke.", a name) is a greeting or a vocative and
// stays. A line is never cut whole this way: one sentence always stays.
const INVENTED_WORDS = 2;

// For each line of a player's hero the players' words keep, the sentences of
// it that share no content word with anything they wrote this turn, when
// another sentence of the line stays. Compared by the same stems as above, in
// the table's language, with no word list of its own.
export function inventedSentences(
  kept: readonly SpokenLine[],
  players: ReadonlySet<string>,
  playerWords: readonly string[],
  stopWords: ReadonlySet<string>,
): { entry: SpokenLine; sentences: string[] }[] {
  const said = new Set(playerWords.flatMap((text) => searchWords(text, stopWords).map((word) => word.slice(0, STEM))));
  if (!said.size) {
    return [];
  }
  return kept.flatMap((entry) => {
    if (entry.speaker.kind !== "pc" || !players.has(entry.speaker.id)) {
      return [];
    }
    const sentences = (entry.line.match(/[^.!?…\n]+[.!?…]*/g) ?? []).map((piece) => piece.trim()).filter((piece) => /[\p{L}\p{N}]/u.test(piece));
    const invented = sentences.filter((sentence) => {
      const content = searchWords(sentence, stopWords);
      return content.length >= INVENTED_WORDS && !content.some((word) => said.has(word.slice(0, STEM)));
    });
    return invented.length && invented.length < sentences.length ? [{ entry, sentences: invented }] : [];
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

// An ellipsis that runs on into a lower-case word ("Bjark hält inne … blickt
// zu Kael.") ends no sentence: the sentence before a quote opened on the name
// (r55: the cut found "blickt zu Kael." and lost the hero as the speaker).
const SENTENCE_END = /(?:(?<!\.\.)[.!?]["“”»]?\s+|(?:…|\.\.\.)["“”»]?\s+(?!\p{Ll}))/gu;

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

// Words that open a noun phrase: a sentence or a tag that has one before any
// name speaks of someone the story has not named ("Die Händlerin beugt sich
// vor", "sagt die Wirtin"), whom a "sie" then means.
const ARTICLES = new Set(["der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer", "the", "a", "an"]);
const HERO_POSSESSIVE = new Set(["ihr", "ihre", "ihrem", "ihren", "ihrer", "ihres", "dein", "deine", "deinem", "deinen", "deiner"]);
const bareWord = (word: string) => word.replace(/[^\p{L}\p{M}'’-]/gu, "");

// The word of a tag or lead-in that makes the character the one speaking: a
// name of theirs, "du", or (with `pronoun`) "sie"/"er"; null when none does.
// A noun phrase before it ("sagt der Wirt zu Sera") makes it someone else's.
function tagSubject(segment: string, names: readonly string[], pronoun = false, second = true, lead = false, strangers: readonly string[] = []): string | null {
  const words = segment.replace(/[,:;—–-]/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 4);
  for (const [at, word] of words.entries()) {
    const bare = bareWord(word);
    const low = bare.toLowerCase();
    if (at > 0 && ARTICLES.has(low)) {
      return null;
    }
    if (at > 0 && NOT_SUBJECT.has(words[at - 1].toLowerCase())) {
      continue;
    }
    // Another named character before the hero's name speaks, and the hero is
    // the one told ('"The key is behind the bar," Mara tells Brakk.').
    if (!names.includes(bare) && strangers.includes(bare)) {
      return null;
    }
    if (names.includes(bare) || (second && SECOND_PERSON.has(low) && (at > 0 || lead)) || (pronoun && !lead && at > 0 && THIRD_PERSON.has(low))) {
      return bare;
    }
  }
  return null;
}
// A tag that runs on from a line closing on a comma, as English writes it
// ('"The key is behind the bar," Mara tells Brakk.'), opens on its speaker.
// A capitalized word there that is not the character, a pronoun or an article
// is someone the story has not told the roster of: the character is only the
// one told, so the tag makes no line of theirs. The opener is a modifier, not
// a person, by the tag's own shape: a comma straight after it ('Quietly, Sera
// says'), or a pronoun of the character in the verb's place ('Dann sagt sie'),
// so the tag reads on as the character's own. A named stranger opens it
// whatever follows. No word list of adverbs: the shape is the same in every
// language.
function opensOnSomeoneElse(quoted: string, after: string, names: readonly string[], strangers: readonly string[] = []): boolean {
  const tokens = after.trim().split(/\s+/);
  const first = bareWord(tokens[0] ?? "");
  const low = first.toLowerCase();
  if (!quoted.endsWith(",") || !/^\p{Lu}/u.test(first) || names.includes(first) || SECOND_PERSON.has(low) || THIRD_PERSON.has(low) || ARTICLES.has(low) || HERO_POSSESSIVE.has(low)) {
    return false;
  }
  if (strangers.includes(first)) {
    return true;
  }
  const pointsAtHero = (word: string | undefined) => {
    const bare = bareWord(word ?? "").toLowerCase();
    return SECOND_PERSON.has(bare) || THIRD_PERSON.has(bare);
  };
  return !/[,;:—–]$/.test(tokens[0]) && !pointsAtHero(tokens[2]);
}
const namesSubject = (segment: string, names: readonly string[], pronoun = false, second = true) => tagSubject(segment, names, pronoun, second) !== null;

// Who a "sie" or "er" after the quote points at: the subject of the nearest
// earlier sentence of the paragraph that has one the prose can tell. "hero"
// when it is the character, "other" when it is another of the party, an NPC,
// or a noun phrase the story did not name ("Die Händlerin beugt sich vor"),
// or a sentence that names both; null when no sentence says.
function antecedent(text: string, start: number, names: readonly string[], others: readonly string[]): "hero" | "other" | null {
  const upto = text.slice(0, start);
  const sentences = upto.slice(upto.lastIndexOf("\n\n") + 1).split(/(?<=[.!?…]["“”»]?)\s+/).reverse();
  for (const sentence of sentences) {
    const words = sentence.replace(QUOTE, " ").replace(/[,:;—–-]/g, " ").trim().split(/\s+/).filter(Boolean);
    const first = words.slice(0, 4);
    const named = (list: readonly string[], among: readonly string[]) => among.some((word, at) => list.includes(bareWord(word)) && !NOT_SUBJECT.has((among[at - 1] ?? "").toLowerCase()));
    const hero = named(names, first) || first.some((word) => SECOND_PERSON.has(bareWord(word).toLowerCase()));
    const other = named(others, words);
    if (other && (hero || named(others, first))) {
      return "other";
    }
    if (hero) {
      return "hero";
    }
    if (first.some((word) => ARTICLES.has(bareWord(word).toLowerCase())) && !words.some((word) => HERO_POSSESSIVE.has(bareWord(word).toLowerCase()))) {
      return "other";
    }
  }
  return null;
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
    // A German opening mark doubled by a cut or a slip („ „Aber ...") is one
    // quote: the stray mark goes with the line instead of staying behind or
    // hiding whose line it is.
    const stray = match[0].startsWith("„") ? /„[ \t]*$/.exec(text.slice(0, match.index ?? 0)) : null;
    const start = (match.index ?? 0) - (stray ? stray[0].length : 0);
    const end = (match.index ?? 0) + match[0].length;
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

// How the cut reads the prose around a line. `confirmed`: the claims reader
// named the character as its speaker, so a "sie" with no one else around is
// theirs; unconfirmed (the prose alone), a "sie" is theirs only where the
// nearest earlier subject of the paragraph is the character. `second`: "du"
// is this character (one player hero can be meant). `npcs`: names of the
// story's people who are not the party, whose "sie" this is not.
export type PcCutHow = { confirmed?: boolean; second?: boolean; npcs?: readonly string[] };

const SPLIT_TAG = /\s+(?:und|and|während|while)\s+/u;

export function pcLineCuts(text: string, line: string, names: readonly string[], others: readonly string[] = [], how: PcCutHow = {}): PcCut | null {
  const placed = placeLine(text, line);
  if (!placed) {
    return null;
  }
  const { confirmed = true, second = true, npcs = [] } = how;
  const { start, end, quoted, sentenceStart, before, after, previousSentence, previousStart, ends } = placed;
  const strangers = [...others, ...npcs];
  const tagged = after.trim().length > 0;
  // A pronoun tag names no one when another character of the party is named
  // around the line, nor when the character itself is the one spoken to.
  const near = antecedent(text, start, names, strangers);
  const pronoun = near === "hero" || (confirmed && near === null && !namesOthers(`${previousSentence} ${before} ${after}`, strangers) && !namesOthers(after, names));
  if (wordCount(before) > TAG_WORDS) {
    // A long lead-in that opens on the character ("Sera greift nach ihrem
    // Feuerzeug, „…?“"): the line goes with its tag, the lead-in stays as a
    // sentence of its own.
    const open = tagSubject(before.trim().split(/\s+/)[0], names, false, second, true);
    if (!open || (tagged && !tagSubject(after, names, pronoun, second, false, strangers))) {
      return null;
    }
    const lead = before.replace(/[\s,:;—–-]+$/u, "");
    return { from: sentenceStart, to: end + after.length, pieces: [], literal: /[.!?…]$/.test(lead) ? lead : `${lead}.` };
  }
  if (tagged) {
    if (opensOnSomeoneElse(quoted, after, names, strangers)) {
      return null;
    }
    const who = tagSubject(after, names, pronoun, second, false, strangers);
    if (!who) {
      return null;
    }
    if (wordCount(after) <= TAG_WORDS) {
      return { from: sentenceStart, to: end + after.length, pieces: [quoted, after.trim()] };
    }
    // A tag that tells more than who spoke ("„Schaut mal“, sagt sie und hält
    // das Pergament hoch."): the speech is invented, the gesture is the
    // story. The sentence keeps what the character does, as its own.
    const split = SPLIT_TAG.exec(after);
    const tail = split ? after.slice(split.index + split[0].length).trim() : "";
    const subject = `${who[0].toUpperCase()}${who.slice(1)}`;
    const own = /^\p{Lu}/u.test(tail) || tail.split(/[^\p{L}\p{M}'’-]+/u).some((word) => word.toLowerCase() === who.toLowerCase());
    const told = own ? `${tail[0]?.toUpperCase() ?? ""}${tail.slice(1)}` : `${subject} ${tail}`;
    const lead = before.replace(/[\s,:;—–-]+$/u, "");
    if (!tail || !tagSubject(after.slice(0, split?.index ?? 0), names, pronoun, second, false, strangers)) {
      return { from: sentenceStart, to: end + after.length, pieces: [quoted, after.trim()] };
    }
    const sentence = /[.!?…]$/.test(told) ? told : `${told}.`;
    return { from: sentenceStart, to: end + after.length, pieces: [], literal: lead ? `${/[.!?…]$/.test(lead) ? lead : `${lead}.`} ${sentence}` : sentence };
  }
  if (before.trim()) {
    return tagSubject(before, names, false, second, true, strangers) ? { from: sentenceStart, to: end, pieces: [quoted] } : null;
  }
  const previous = ends.length ? text.slice(previousStart, sentenceStart) : "";
  if (previous.trim() && names.includes(bareWord(previous.trim().split(/\s+/)[0]))) {
    return { from: start, to: end, pieces: [quoted] };
  }
  // No tag and no one before it, a line that opens on the name of one of the
  // party ("„Ogra, ich brauche Hilfe.“"): the character calls to them, and no
  // one named stands before it to be the speaker.
  const address = bareWord(quoted.split(/[\s,!?]/)[0]);
  if (!previous.trim() && others.includes(address) && near !== "other") {
    return { from: start, to: end, pieces: [quoted] };
  }
  return null;
}

type Hero = { id: string; name: string; aliases?: readonly string[] };

const namesOf = (hero: Hero) => [hero.name.trim(), hero.name.trim().split(/\s+/)[0], ...(hero.aliases ?? [])].filter(Boolean);

// The lines of `parts` that the prose gives to a player's hero whatever the
// reader said (play run 39: it named no speaker for 4 of the 22 turns): by
// the hero's name, "du", a "sie" the story's own subject points at, or a
// call to a companion that no one else's name stands before. A line the
// reader gave to anyone stays theirs.
export function heroSpeech(
  parts: readonly string[],
  spoken: readonly SpokenLine[],
  sheets: readonly { id: string; name: string }[],
  heroIds: ReadonlySet<string>,
  seats: ReadonlySet<string>,
  npcs: readonly string[],
): SpokenLine[] {
  const heroes = sheets.filter((sheet) => heroIds.has(sheet.id));
  const one = heroes.length === 1 ? heroes : heroes.filter((hero) => seats.has(hero.id));
  const found: SpokenLine[] = [];
  for (const hero of heroes) {
    const others = sheets.filter((sheet) => sheet.id !== hero.id).flatMap((sheet) => namesOf(sheet));
    for (const part of parts) {
      for (const match of part.matchAll(QUOTE)) {
        const quoted = quotedText(match).replace(/\s+/g, " ");
        if (spoken.some((entry) => entry.line === quoted) || found.some((entry) => entry.line === quoted)) {
          continue;
        }
        const alone = one.length === 1 && one[0].id === hero.id;
        if (pcLineCuts(part, quoted, namesOf(hero), others, { confirmed: false, second: alone, npcs })) {
          found.push({ line: quoted, speaker: { kind: "pc", id: hero.id, name: hero.name } });
        }
      }
    }
  }
  return found;
}

// Every line `parts` gives a player's hero that no player wrote this turn,
// cut with its tag; the parts, as many as went in (one may be left empty),
// and the lines cut. The reader's speaker lines and the prose's own are
// weighed alike (unsaidPlayerLines); a companion the GM plays is never cut.
export function cutHeroLines(
  parts: readonly string[],
  context: {
    spoken: readonly SpokenLine[];
    sheets: readonly { id: string; name: string }[];
    heroes: ReadonlySet<string>;
    seats: ReadonlySet<string>;
    npcs: readonly string[];
    playerWords: readonly string[];
    stopWords: ReadonlySet<string>;
    speaks?: boolean;
  },
): { parts: string[]; cut: SpokenLine[] } {
  const { spoken, sheets, heroes, seats, npcs, playerWords, stopWords, speaks } = context;
  const derived = heroSpeech(parts, spoken, sheets, heroes, seats, npcs);
  const unsaid = unsaidPlayerLines([...spoken, ...derived], heroes, playerWords, stopWords, speaks);
  const cut: SpokenLine[] = [];
  // The lines the players' words keep, less the sentences in them nobody
  // wrote (inventedSentences).
  const trimmed = inventedSentences(
    [...spoken, ...derived].filter((entry) => !unsaid.includes(entry)),
    heroes,
    playerWords,
    stopWords,
  );
  const left = parts.map((part) => {
    let text = part;
    for (const { entry, sentences } of trimmed) {
      const hero = { id: entry.speaker.id, name: entry.speaker.name.trim(), aliases: entry.speaker.aliases };
      const others = sheets.filter((sheet) => sheet.id !== hero.id).flatMap((sheet) => namesOf(sheet));
      const alone = heroes.size === 1 || (seats.size === 1 && seats.has(hero.id));
      const found = pcLineCuts(text, entry.line, namesOf(hero), others, { confirmed: spoken.includes(entry), second: alone, npcs });
      const at = text.indexOf(entry.line);
      if (found && at >= 0) {
        const without = withoutSentences(entry.line, sentences).trim();
        if (without && without !== entry.line) {
          text = `${text.slice(0, at)}${without}${text.slice(at + entry.line.length)}`;
        }
      }
    }
    for (const entry of unsaid) {
      const hero = { id: entry.speaker.id, name: entry.speaker.name.trim(), aliases: entry.speaker.aliases };
      const others = sheets.filter((sheet) => sheet.id !== hero.id).flatMap((sheet) => namesOf(sheet));
      const alone = heroes.size === 1 || (seats.size === 1 && seats.has(hero.id));
      const found = pcLineCuts(text, entry.line, namesOf(hero), others, { confirmed: spoken.includes(entry), second: alone, npcs });
      if (found) {
        cut.push(entry);
        text = `${text.slice(0, found.from)}${found.literal ?? withoutSentences(text.slice(found.from, found.to), found.pieces)}${text.slice(found.to)}`
          .replace(/[ \t]{2,}/g, " ")
          .replace(/[ \t]+\n/g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
      }
    }
    return text;
  });
  return { parts: left, cut };
}

// ---- the hero's deeds the story tells for a player who only talked ----------
//
// A turn whose one reading of the players' lines found no deed in them (they
// talked, asked, suggested or agreed) must show nothing their hero does
// (owner rule 2026-12-29). The claims reader's hero_acts kind sends a telling
// back once; this is the cut after it, read off the sentence alone: its
// grammatical subject is the hero (their name, or the second person of the
// table's language) and it goes on to say anything. No verb list: the shape of
// the opening decides, the same in every language. What stays: a companion's or
// a person's sentence, a scene description, anything with a quotation in it or
// inside one, a question ("Was tust du?"), a vocative ("Bjark, ..."), and an
// offer or a possibility ("Du könntest ...", "You could ...").

// What opens a sentence when the hero is the one told, besides their name: the
// subject pronouns of the second person, singular or the party's "you". Words
// that are also a possessive or a third person ("Sie", "je", "i") are left out.
const SECOND_SUBJECT: Record<string, readonly string[]> = {
  english: ["you"],
  german: ["du", "ihr"],
  french: ["tu", "vous"],
  spanish: ["tú", "usted", "vosotros", "ustedes"],
  italian: ["tu", "voi"],
  portuguese: ["você", "tu", "vocês", "vós"],
  russian: ["ты", "вы"],
  dutch: ["jij", "jullie", "u"],
  danish: ["du"],
  norwegian: ["du"],
  swedish: ["du", "ni"],
  finnish: ["sinä", "te"],
  hungarian: ["te", "ti", "ön"],
  indonesian: ["kamu", "kau", "anda", "kalian"],
  irish: ["tú", "sibh"],
  turkish: ["sen", "siz"],
};

// The third person's subject pronouns: a sentence that opens on one right after
// a cut sentence of the hero's goes on with the same deed ("Bjark reißt eine
// Fackel von der Wand. Er schleudert sie auf die Kisten.").
const THIRD_SUBJECT: Record<string, readonly string[]> = {
  english: ["he", "she"],
  german: ["er", "sie"],
  french: ["il", "elle"],
  spanish: ["él", "ella"],
  italian: ["egli", "lui", "lei"],
  portuguese: ["ele", "ela"],
  russian: ["он", "она"],
  dutch: ["hij", "zij", "ze"],
  danish: ["han", "hun"],
  norwegian: ["han", "hun"],
  swedish: ["han", "hon"],
  finnish: ["hän"],
  hungarian: ["ő"],
  indonesian: ["dia", "ia"],
  irish: ["sé", "sí"],
  turkish: ["o"],
};

// Spanish and Italian drop the pronoun: the second person opens on a clitic and
// a verb in the second person's ending ("Te agachas", "Ti nascondi"), where
// "Te mira" (it looks at you) is someone else's sentence.
const SECOND_CLITIC: Record<string, { clitics: readonly string[]; ending: RegExp }> = {
  spanish: { clitics: ["te", "os"], ending: /(?:s|[ái]s)$/u },
  italian: { clitics: ["ti", "vi"], ending: /(?:i|te)$/u },
};

// The word right after the subject that makes the sentence an offer, a wish or
// a possibility, not a deed: the modals and conditionals of each language, whole
// words only (a prefix would take "wärmt" for "wär").
const OFFER_WORDS: Record<string, readonly string[]> = {
  english: ["can", "could", "may", "might", "shall", "should", "would", "will", "must", "wants", "wishes", "needs"],
  german: ["kann", "kannst", "könnte", "könntest", "könnt", "könntet", "sollte", "solltest", "sollst", "soll", "wollte", "wolltest", "willst", "will", "darf", "darfst", "dürfte", "dürftest", "musst", "muss", "müsste", "müsstest", "würde", "würdest", "würdet", "hätte", "hättest", "wäre", "wärst", "magst", "mag", "möchte", "möchtest", "brauchst", "braucht"],
  french: ["peux", "peut", "pourrais", "pourrait", "pourriez", "doit", "dois", "devrais", "devrait", "veux", "veut", "voudrais", "voudrait", "devez", "pouvez", "voulez"],
  spanish: ["puedes", "puede", "podrías", "podría", "podéis", "podrían", "debes", "debe", "deberías", "debería", "quieres", "quiere", "querrías", "podés", "pueden"],
  italian: ["puoi", "può", "potresti", "potrebbe", "potete", "potreste", "devi", "deve", "dovresti", "dovrebbe", "vuoi", "vuole", "vorresti", "vorrebbe"],
  portuguese: ["podes", "pode", "poderias", "poderia", "podem", "deves", "deve", "deverias", "devia", "queres", "quer"],
  russian: ["можешь", "может", "могли", "мог", "могла", "можете", "должен", "должна", "должны", "хочешь", "хочет", "стоит", "нужно"],
  dutch: ["kan", "kunt", "kon", "zou", "zouden", "moet", "moest", "wil", "wilt", "mag", "mocht", "zal", "zult"],
  danish: ["kan", "kunne", "burde", "skal", "skulle", "vil", "ville", "må", "bør"],
  norwegian: ["kan", "kunne", "burde", "skal", "skulle", "vil", "ville", "må", "bør"],
  swedish: ["kan", "kunde", "borde", "ska", "skulle", "vill", "ville", "måste", "bör"],
  finnish: ["voi", "voisi", "voit", "voisit", "pitäisi", "haluat", "haluaa", "saat", "saa", "voitte"],
  hungarian: ["tudsz", "tudna", "tudnál", "kell", "kellene", "szeretnél", "szeretne", "lehet", "kéne"],
  indonesian: ["bisa", "boleh", "harus", "mau", "dapat", "akan", "bisa-bisa", "sebaiknya"],
  irish: ["féadfaidh", "féadfá", "féadfadh", "caithfidh", "caithfidh tú", "ba"],
  turkish: [],
};

// The verbs, right after the subject, of what the hero perceives: seeing,
// hearing, feeling, smelling, noticing. That is the GM's voice telling the
// scene, never a deed (review of r63: "Ihr hört Schritte hinter der Tür" was
// sent back on a turn of talk). The second person and the third, as the
// sentence tells them. A find is no mere perception ("Du entdeckst eine
// Falltür", "You spot a key"): it is what an undeclared search would yield,
// so the verbs of discovering are not here, and neither is a look at a thing
// that may be an examination ("observas"). Only a sentence of that one verb is
// spared: a second deed joined to it ("You feel along the wall and find a
// lever") or looking around ("Bjark sieht sich im Raum um") is the hero's.
const PERCEIVE_WORDS: Record<string, readonly string[]> = {
  english: ["see", "sees", "saw", "hear", "hears", "heard", "feel", "feels", "felt", "notice", "notices", "noticed", "smell", "smells", "sense", "senses", "taste", "tastes"],
  german: ["siehst", "seht", "sieht", "hörst", "hört", "spürst", "spürt", "fühlst", "fühlt", "riechst", "riecht", "bemerkst", "bemerkt", "merkst", "merkt", "lauschst", "lauscht", "schmeckst", "schmeckt"],
  french: ["vois", "voit", "voyez", "entends", "entend", "entendez", "sens", "sent", "sentez", "remarques", "remarque", "remarquez"],
  spanish: ["ves", "ve", "veis", "ven", "oyes", "oye", "oís", "sientes", "siente", "sentís", "notas", "nota", "notáis", "hueles", "huele", "fijas", "fija", "percibes", "percibe", "escuchas", "escucha"],
  italian: ["vedi", "vede", "vedete", "senti", "sente", "sentite", "noti", "nota", "notate", "avverti", "avverte", "odi", "ode"],
  portuguese: ["vês", "vê", "veem", "ouves", "ouve", "sentes", "sente", "notas", "nota", "reparas", "repara"],
  russian: ["видишь", "видит", "видите", "слышишь", "слышит", "слышите", "чувствуешь", "чувствует", "чувствуете", "замечаешь", "замечает", "замечаете", "ощущаешь", "ощущает", "чуешь", "чует"],
  dutch: ["ziet", "zie", "zien", "hoort", "hoor", "horen", "voelt", "voel", "ruikt", "merkt"],
};

// For a player who only looked (heroDeedSentences { looks: true }): the verbs
// of looking at, examining, counting, discovering and of where the hero stands
// are the look itself, as the perceiving verbs above are. A search, a take, an
// opening or a moving of a thing is not here: that stays the hero's deed.
const LOOK_WORDS: Record<string, readonly string[]> = {
  english: ["look", "looks", "looked", "watch", "watches", "watched", "examine", "examines", "examined", "study", "studies", "studied", "inspect", "inspects", "inspected", "regard", "regards", "count", "counts", "counted", "spot", "spots", "spotted", "discover", "discovers", "discovered", "gaze", "gazes", "gazed", "glance", "glances", "glanced", "stand", "stands", "stood", "is", "are", "was", "were"],
  german: ["schaut", "schaust", "schauen", "blickt", "blickst", "betrachtet", "betrachtest", "untersucht", "untersuchst", "zählt", "zählst", "entdeckt", "entdeckst", "erkundet", "erkundest", "mustert", "musterst", "beobachtet", "beobachtest", "steht", "stehst", "seid", "ist", "bist", "befindet", "befindest"],
  french: ["regarde", "regardes", "regardez", "observe", "observes", "observez", "examine", "examines", "examinez", "compte", "comptes", "comptez", "découvre", "découvres", "découvrez", "est", "es", "êtes", "reste", "restes", "restez"],
  spanish: ["miras", "mira", "miráis", "observas", "observa", "observáis", "examinas", "examina", "examináis", "cuentas", "cuenta", "descubres", "descubre", "estás", "está", "estáis", "encuentras", "encuentra"],
  italian: ["guardi", "guarda", "guardate", "osservi", "osserva", "osservate", "esamini", "esamina", "esaminate", "conti", "conta", "scopri", "scopre", "sei", "è", "siete", "stai", "sta", "trovi", "trova"],
  portuguese: ["olhas", "olha", "observas", "observa", "examinas", "examina", "contas", "conta", "descobres", "descobre", "estás", "está"],
  russian: ["смотришь", "смотрит", "смотрите", "осматриваешь", "осматривает", "осматриваете", "осматриваешься", "осматривается", "осматриваетесь", "рассматриваешь", "рассматривает", "рассматриваете", "стоишь", "стоит", "стоите", "находишься", "находится", "находитесь"],
  dutch: ["kijkt", "kijk", "kijken", "bekijkt", "bekijk", "onderzoekt", "telt", "ontdekt", "staat", "bent", "is", "bevindt"],
};
// "Bjark wirft einen Blick in die Kammer", "takes a look": a verb of giving or
// throwing with a noun of the look after it.
const GLANCE_VERBS: Record<string, readonly string[]> = {
  english: ["take", "takes", "took", "cast", "casts", "give", "gives", "throw", "throws"],
  german: ["wirft", "wirfst", "werft"],
  french: ["jette", "jettes", "jetez"],
  spanish: ["echas", "echa", "lanzas", "lanza"],
  italian: ["getti", "getta", "dai", "dà"],
  russian: ["бросаешь", "бросает", "бросаете"],
};
const GLANCE_NOUNS = new Set(["look", "glance", "peek", "blick", "blicke", "regard", "coup", "vistazo", "mirada", "occhiata", "sguardo", "взгляд"]);
// A standing up ("Bjark steht auf") is a movement, not where he stands.
const STANDS_UP = new Set(["auf", "up", "debout"]);

// What makes a perception the hero's deed after all (third review of r63):
// a joining word followed by a second verb the hero carries on ("You feel
// along the wall and find a lever"), never by a second thing heard or seen
// ("and voices", "dann Stille", "et des voix"), an article or another subject
// ("und Kael zieht"); and a reflexive right after the verb only with a word of
// looking around later on ("Bjark sieht sich im Raum um"), never "Du fühlst
// dich beobachtet" or "Ihr seht euch an".
const JOINS_DEED = /^(?:und|and|et|y|e|и|then|dann|puis|luego|poi|затем)$/iu;
const REFLEXIVE = new Set(["sich", "dich", "euch", "mich", "yourself", "yourselves", "himself", "herself", "toi", "te", "vous", "se", "ti", "vi", "si", "себя"]);
const LOOKS_AROUND = new Set(["um", "around", "about", "autour", "alrededor", "intorno", "attorno", "redor", "вокруг", "rond", "omkring", "runt"]);
// After the joining word: an article, a determiner or a pronoun of someone else
// opens a noun or another subject; a Spanish, Italian or French object
// pronoun is passed over to the verb it goes with ("y lo desarmas").
const NOT_CARRIED = new Set([
  "a", "an", "the", "some", "his", "her", "their", "its", "no", "he", "she", "they", "it", "one", "two", "three",
  "ein", "eine", "einen", "einem", "einer", "der", "die", "das", "den", "dem", "des", "kein", "keine", "sein", "seine", "er", "sie", "es", "man",
  "un", "une", "les", "le", "la", "du", "il", "elle", "ils", "elles", "on", "son", "sa", "ses",
  "el", "los", "las", "una", "uno", "unos", "unas", "su", "sus", "él", "ella", "ellos",
  "gli", "i", "lui", "lei", "loro",
  "o", "os", "as", "um", "uma", "ele", "ela",
  "он", "она", "они", "оно", "его", "её", "их",
  "een", "de", "het", "hij", "zij", "ze",
]);
const OBJECT_CLITIC = new Set(["lo", "los", "le", "les", "me", "te", "se", "nos", "os", "gli", "ne", "ci", "si", "ti", "vi", "li", "l", "y", "en"]);
// Where the language shows its verbs by their ending, the word after the
// joining word must have it: the German verb of du, ihr or a name ends on -t,
// the Russian present and past on their own endings. English "you" never
// takes an -s ("and voices" is a noun).
const CARRIED_ENDING: Record<string, RegExp> = {
  german: /t$/u,
  russian: /(?:[её]шь|ишь|[её]т|ит|[её]те|ите|ют|ут|ят|ат|л|ла|ли|ло)(?:ся|сь)?$/u,
};

// Whether a word of the sentence after its verb joins a second deed the hero
// carries on, read from `from` (the token after the verb).
function joinsDeed(tokens: readonly string[], from: number, language: string, secondPerson: boolean, spare?: ReadonlySet<string>): boolean {
  for (let index = from; index < tokens.length - 1; index++) {
    if (!JOINS_DEED.test(bare(tokens[index]))) {
      continue;
    }
    let next = index + 1;
    // "y lo desarmas": an object pronoun before the verb; a lone article is
    // no pronoun ("y lo" at the sentence's end carries nothing).
    if (language !== "german" && language !== "english" && OBJECT_CLITIC.has(bare(tokens[next]).toLowerCase()) && next < tokens.length - 1) {
      next += 1;
    } else if (NOT_CARRIED.has(bare(tokens[next]).toLowerCase())) {
      continue;
    }
    const word = bare(tokens[next]);
    // A capital is a name or a German noun; the sentence's last word after
    // the joiner is a thing in a list ("footsteps and voices.").
    if (!word || /^\p{Lu}/u.test(word) || next === tokens.length - 1 || NOT_CARRIED.has(word.toLowerCase())) {
      continue;
    }
    const ending = CARRIED_ENDING[language];
    if (ending && !ending.test(word.toLowerCase())) {
      continue;
    }
    // A second look joined to the look ("schaut sich um und sieht zwei Wachen").
    if (spare?.has(word.toLowerCase())) {
      continue;
    }
    if (language === "english" && secondPerson && /[^s]s$/u.test(word.toLowerCase())) {
      continue;
    }
    return true;
  }
  return false;
}

// The verbs of a gesture the hero makes: a nod, a smile, a shrug, a sigh. It is
// still theirs and cut at the turn's end, but asks no retelling of its own.
const GESTURE_WORDS: Record<string, readonly string[]> = {
  english: ["nod", "nods", "nodded", "smile", "smiles", "smiled", "grin", "grins", "shrug", "shrugs", "sigh", "sighs", "frown", "frowns", "wink", "winks"],
  german: ["nickst", "nickt", "lächelst", "lächelt", "grinst", "seufzt", "seufzst", "zuckst", "zuckt", "schüttelst", "schüttelt", "runzelst", "runzelt", "zwinkerst", "zwinkert"],
  french: ["hoches", "hoche", "hochez", "souris", "sourit", "souriez", "soupires", "soupire", "soupirez", "hausses", "hausse", "haussez", "fronces", "fronce"],
  spanish: ["asientes", "asiente", "sonríes", "sonríe", "suspiras", "suspira", "encoges", "encoge", "frunces", "frunce"],
  italian: ["annuisci", "annuisce", "annuite", "sorridi", "sorride", "sorridete", "sospiri", "sospira", "scrolli", "scrolla", "aggrotti", "aggrotta"],
  portuguese: ["acenas", "acena", "sorris", "sorri", "suspiras", "suspira", "encolhes", "encolhe"],
  russian: ["киваешь", "кивает", "киваете", "улыбаешься", "улыбается", "улыбаетесь", "вздыхаешь", "вздыхает", "пожимаешь", "пожимает", "хмуришься", "хмурится"],
  dutch: ["knikt", "glimlacht", "grijnst", "zucht"],
};

const stripOpening = (sentence: string) => sentence.replace(/^[\s*_>#•\-–—]+/u, "");
const bare = (token: string) => token.replace(/[^\p{L}\p{M}'’-]/gu, "");

// The sentences of `parts` that tell a player's hero doing something. What
// they perceive is never one; a gesture is, unless `gestures` is false (the
// send-back, which a nod is not worth a call for).
export function heroDeedSentences(
  parts: readonly string[],
  heroes: readonly { name: string; aliases?: readonly string[] }[],
  language: string,
  { gestures = true, looks = false }: { gestures?: boolean; looks?: boolean } = {},
): string[] {
  const perceives = new Set(PERCEIVE_WORDS[language] ?? []);
  // Only looks: the verbs of looking and of where the hero stands are not deeds either.
  const lookVerbs = new Set(looks ? [...perceives, ...(LOOK_WORDS[language] ?? [])] : []);
  const glances = new Set(looks ? (GLANCE_VERBS[language] ?? []) : []);
  const gestured = new Set(gestures ? [] : (GESTURE_WORDS[language] ?? []));
  const names = new Set(
    heroes.flatMap((hero) => [hero.name.trim().split(/\s+/)[0], ...(hero.aliases ?? [])]).filter(Boolean).map((name) => name.toLowerCase()),
  );
  const fullNames = heroes.map((hero) => hero.name.trim().toLowerCase().split(/\s+/)).filter((words) => words.length > 1);
  const second = new Set((SECOND_SUBJECT[language] ?? SECOND_SUBJECT.english).map((word) => word.toLowerCase()));
  const clitic = SECOND_CLITIC[language];
  const offers = new Set((OFFER_WORDS[language] ?? OFFER_WORDS.english).map((word) => word.toLowerCase()));
  const third = new Set((THIRD_SUBJECT[language] ?? THIRD_SUBJECT.english).map((word) => word.toLowerCase()));
  const found: string[] = [];
  for (const part of parts) {
    const quoted = [...part.matchAll(QUOTE)].map((match) => [match.index ?? 0, (match.index ?? 0) + match[0].length] as const);
    // Where the last cut sentence of this passage ended: a pronoun straight
    // after it is the same hero.
    let cutEnd = -1;
    for (const match of part.matchAll(/[^.!?\n]+(?:[.!?]+|(?=\n)|$)/gu)) {
      const sentence = match[0].trim();
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (!sentence || /\?["“”»«]*$/u.test(sentence) || /[“”"„«»]/u.test(sentence) || quoted.some(([from, to]) => start < to && end > from)) {
        continue;
      }
      const tokens = stripOpening(sentence).split(/\s+/);
      const raw = tokens[0] ?? "";
      const first = bare(raw).toLowerCase();
      if (!first || /[,:;]$/.test(raw.replace(/[*_]+$/u, "")) || tokens.length < 2) {
        continue;
      }
      let at = 1;
      let subject = false;
      if (names.has(first)) {
        subject = true;
        const full = fullNames.find((words) => words[0] === first && words.every((word, index) => bare(tokens[index] ?? "").toLowerCase() === word));
        at = full ? full.length : 1;
      } else if (second.has(first)) {
        // A German "Ihr Schwert" is a possessive: a noun follows, capitalized.
        subject = !(language === "german" && /^\p{Lu}/u.test(bare(tokens[1])));
      } else if (clitic?.clitics.includes(first)) {
        subject = clitic.ending.test(bare(tokens[1]).toLowerCase());
        at = 2;
      } else if (third.has(first) && cutEnd >= 0 && !part.slice(cutEnd, start).trim()) {
        subject = true;
      }
      if (!subject || tokens.length <= at) {
        continue;
      }
      // "Bjark und Kael ..." is still the hero's; "Du könntest ..." is an offer.
      if (tokens.slice(at, at + 2).some((word) => offers.has(bare(word).toLowerCase()))) {
        continue;
      }
      if (/[,:;]$/.test(tokens[at - 1])) {
        continue;
      }
      // The verb right after the subject; a Spanish or Italian clitic's own.
      const verbAt = clitic?.clitics.includes(first) ? 1 : at;
      const verb = bare(tokens[verbAt] ?? "").toLowerCase();
      const after = bare(tokens[verbAt + 1] ?? "").toLowerCase();
      const looksAround = REFLEXIVE.has(after) && tokens.slice(verbAt + 2).some((word) => LOOKS_AROUND.has(bare(word).toLowerCase()));
      const speaker = second.has(first) || clitic?.clitics.includes(first) === true;
      if ((perceives.has(verb) && !joinsDeed(tokens, verbAt + 1, language, speaker) && !looksAround) || gestured.has(verb)) {
        continue;
      }
      if (
        looks &&
        ((lookVerbs.has(verb) && !STANDS_UP.has(after) && !joinsDeed(tokens, verbAt + 1, language, speaker, lookVerbs)) ||
          (glances.has(verb) && tokens.slice(verbAt + 1, verbAt + 4).some((word) => GLANCE_NOUNS.has(bare(word).toLowerCase()))))
      ) {
        continue;
      }
      found.push(sentence);
      cutEnd = end;
    }
  }
  return found;
}

// ---- the hero's own second try, after a deed the player declared -------------
//
// A player's declared deed is told with what comes of it, and the hero does
// nothing more on their own (owner rule, goal 0). What the narrator added in
// r65c: after the result, a second go ("Bjark versucht es erneut, aber der
// Stein gibt nicht nach") or an escalation of a failed deed ("Bjark versucht,
// sie mit seinen Händen aufzubrechen"): new tries no player wrote. Read off the
// shape, like the deeds of a turn of talk, one hero and one passage at a time
// (a roll's result opens the next passage): a sentence the hero is the subject
// of whose verb, right after the subject, is a try, and
//  - that says "again", after a sentence that already told the hero (a deed of
//    theirs, or their genitive: "Bjarks Griff"): a second go, sent back and
//    cut;
//  - or, only with `escalation` (the send-back, never the cut), that follows
//    the hero's first deed (a try of its own is the declared one) with a
//    sentence of someone or something else between, the result, and has no
//    word stem in common with what the player said.
// Sentences that follow straight on belong to the one deed; gestures, offers,
// quotations and what others do count for nothing. Better to miss one than to
// cut what the story may tell: callers leave a running fight alone and never
// cut a telling to nothing. A repeat or a try the player's own words ask for
// stays.

const attemptEntries: Record<string, readonly string[]> = {
  english: ["try", "tries", "tried", "attempt", "attempts", "attempted"],
  german: ["versuche", "versuchst", "versucht", "versuchte", "versuchten", "probiere", "probierst", "probiert"],
  french: ["essaie", "essaies", "essaye", "essayes", "essayez"],
  spanish: ["intenta", "intentas", "intentáis", "intento"],
  italian: [],
  portuguese: ["experimenta"],
  russian: ["пытается", "пытаешься", "пытаетесь", "пробует", "пробуешь", "пытаюсь", "пробую"],
  dutch: ["probeert", "probeer", "poogt", "tracht", "probeerde"],
};

// Verbs that are also nouns or other verbs ("la tente", "la prova", "trata la
// herida" is "treats"): a try only with its preposition right after.
const attemptWithPreposition: Record<string, Readonly<Record<string, readonly string[]>>> = {
  french: { tente: ["de", "d'"], tentes: ["de"], tentez: ["de"] },
  spanish: { trata: ["de"], tratas: ["de"] },
  italian: { prova: ["a", "di", "ad"], provi: ["a", "di"], provate: ["a", "di"], tenta: ["di", "a"], tenti: ["di", "a"] },
  portuguese: { tenta: ["de", "a"], tentas: ["de", "a"], tentam: ["de", "a"] },
};

// Only the adverbs that always say "once more": a "wieder" or "ancora" may
// mean "back" or "still".
const REPEAT_PHRASES: Record<string, readonly string[]> = {
  english: ["again", "once more", "another time", "a second time"],
  german: ["erneut", "noch einmal", "noch mal", "nochmal", "ein weiteres mal", "ein zweites mal", "abermals"],
  french: ["de nouveau", "encore une fois", "à nouveau", "une seconde fois"],
  spanish: ["de nuevo", "otra vez", "una vez más", "nuevamente"],
  italian: ["di nuovo", "ancora una volta", "nuovamente", "una seconda volta"],
  portuguese: ["de novo", "novamente", "outra vez", "mais uma vez"],
  russian: ["снова", "опять", "ещё раз", "еще раз"],
  dutch: ["opnieuw", "nog eens", "nogmaals", "weer eens"],
};

// What a player's words may say to ask for it, in any language: stems that
// begin a word, and whole short words ("bis er nachgibt", "until it moves").
const REPEAT_STEMS = [
  "nochmal", "wiederhol", "wieder", "erneut", "zweit", "weiter", "immer", "abermals",
  "again", "keep", "repeat", "retry", "another", "second", "continu",
  "encore", "nouveau", "répèt", "répét", "jusqu", "toujours",
  "otra", "nuevo", "repit", "hasta", "sigo",
  "ancora", "nuovo", "ripet", "finché", "continuo",
  "outra", "novo", "repet", "continuo",
  "снова", "опять", "ещё", "еще", "повтор", "пока",
  "weer", "opnieuw", "herhaal", "nogmaals",
];
const REPEAT_WORDS = new Set(["bis", "until", "till", "noch", "more", "nog", "tot", "hasta", "até"]);

const hasPhrase = (text: string, phrases: readonly string[], language: string) => {
  const low = ` ${tableLowerCase(text, language).replace(/[^\p{L}\p{M}'’\s-]/gu, " ").replace(/\s+/g, " ")} `;
  return phrases.some((phrase) => low.includes(` ${phrase} `));
};

const SENTENCE = /[^.!?\n]+(?:[.!?]+|(?=\n)|$)/gu;

export function heroRetrySentences(
  parts: readonly string[],
  heroes: readonly { name: string; aliases?: readonly string[] }[],
  language: string,
  playerWords: readonly string[],
  { escalation = false }: { escalation?: boolean } = {},
): string[] {
  const attempts = new Set(attemptEntries[language] ?? attemptEntries.english);
  const prepositional = attemptWithPreposition[language] ?? {};
  const repeats = REPEAT_PHRASES[language] ?? REPEAT_PHRASES.english;
  const asked = playerWords.join(" ");
  // What the player wrote may be in any language (English is allowed at every
  // table): a wish to repeat or go on, read generously, never from one case.
  const askedWords = tableLowerCase(asked, language).split(/[^\p{L}\p{M}'’-]+/u).filter(Boolean);
  const askedRepeat =
    hasPhrase(asked, [...Object.values(REPEAT_PHRASES).flat(), "noch ein", "noch einen", "one more", "once more", "mais um", "una más", "encore un"], language) ||
    askedWords.some((word) => REPEAT_STEMS.some((stem) => word.startsWith(stem)) || REPEAT_WORDS.has(word));
  const everyAttempt = new Set([...Object.values(attemptEntries).flat(), ...Object.keys(Object.assign({}, ...Object.values(attemptWithPreposition)))]);
  const askedTry = askedWords.some((word) => attempts.has(word) || everyAttempt.has(word));
  const found = new Set<string>();
  const stems = (text: string) => tableLowerCase(text, language).split(/[^\p{L}\p{M}]+/u).filter((word) => word.length >= 4 && !attempts.has(word));
  const asking = stems(asked);
  const sharesStem = (sentence: string) => stems(sentence).some((word) => asking.some((other) => word.slice(0, 4) === other.slice(0, 4)));
  // The words of a sentence that make it a try: the verb right after the
  // subject (an object pronoun in between is passed over).
  const isTry = (sentence: string): boolean => {
    const tokens = stripOpening(sentence).split(/\s+/);
    let at = 1;
    // A full name ("Bjark Eisenfaust versucht ...") is one subject.
    for (const hero of heroes) {
      const words = tableLowerCase(hero.name.trim(), language).split(/\s+/);
      if (words.length > 1 && words.every((word, index) => tableLowerCase(bare(tokens[index] ?? ""), language) === word)) {
        at = Math.max(at, words.length);
      }
    }
    const from = at;
    while (at < tokens.length - 1 && at < from + 2 && (OBJECT_CLITIC.has(tableLowerCase(bare(tokens[at]), language)) || REFLEXIVE.has(tableLowerCase(bare(tokens[at]), language)))) {
      at += 1;
    }
    const verb = tableLowerCase(bare(tokens[at] ?? ""), language);
    if (attempts.has(verb)) {
      return true;
    }
    const needs = prepositional[verb];
    return Boolean(needs && needs.includes(tableLowerCase(bare(tokens[at + 1] ?? ""), language).replace(/^d'.*/u, "d'")));
  };
  for (const hero of heroes) {
    const first = tableLowerCase(hero.name.trim().split(/\s+/)[0] ?? "", language);
    // A genitive ("Bjarks Griff") tells the hero's deed; a bare name ("Kael
    // nickt Bjark zu") does not.
    const named = (text: string) =>
      !/[“”"„«»]/u.test(text) && tableLowerCase(text, language).split(/[^\p{L}\p{M}'’-]+/u).some((word) => word.startsWith(first) && word.length > first.length && word.length <= first.length + 2);
    for (const part of parts) {
      const all = heroDeedSentences([part], [hero], language);
      const deeds = heroDeedSentences([part], [hero], language, { gestures: false });
      let allAt = 0;
      let deedAt = 0;
      const rows = [...part.matchAll(SENTENCE)].map((match) => {
        const text = match[0].trim();
        const isHero = text !== "" && text === all[allAt];
        if (isHero) {
          allAt += 1;
        }
        const deed = isHero && text === deeds[deedAt];
        if (deed) {
          deedAt += 1;
        }
        return { text, hero: isHero, deed };
      });
      // The first deed of the hero in this passage, and whether it is a try.
      const firstDeed = rows.findIndex((row) => row.deed);
      rows.forEach((row, at) => {
        if (!row.deed || !isTry(row.text)) {
          return;
        }
        if (hasPhrase(row.text, repeats, language)) {
          const told = rows.slice(0, at).some((earlier) => earlier.deed || (!earlier.hero && named(earlier.text)));
          if (told && !askedRepeat) {
            found.add(row.text);
          }
          return;
        }
        // An escalation with no "again" is only ever sent back, never cut: a
        // try the player's own words do not carry (no word stem of the deed
        // they declared in it, the way "knacken" follows "knacke").
        if (!escalation || askedTry || firstDeed < 0 || firstDeed >= at || isTry(rows[firstDeed].text)) {
          return;
        }
        if (rows.slice(firstDeed + 1, at).some((between) => !between.hero) && !sharesStem(row.text)) {
          found.add(row.text);
        }
      });
    }
  }
  return [...found];
}
