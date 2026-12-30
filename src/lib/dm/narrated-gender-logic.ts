// The gender the narration has given someone whose sheet or record sets none
// (r63 bench: the AI companion Kael, added with gender "Unknown", was "er"
// and "sie" in one run and in one turn, "Kael … ihre gelben Augen … Er …").
// The narrator is told it, so it keeps what it told first; a companion's and
// an NPC's is stored once read (narrated-gender.ts), so it never flips.
//
// Read conservatively, because a wrong gender kept is worse than none (review
// of 5d4a8ab88: "Kael nimmt den Ring … Er ist schwer" is the ring, "Kael nickt
// den Wachen zu. Sie heben ihre Speere" the guards, "Kael prend l'épée. Elle
// est lourde" the sword). Only the subject pronoun that opens a sentence
// counts (er/sie, he/she, il/elle, он/она ...), never a possessive or an
// object form, and only right after a sentence whose subject is the name (its
// first word, written as the name is) and that holds nothing else the pronoun
// could mean: no other name, no noun (a German capital, an article in the
// languages that have one) and, in a language with neither, at most two
// words. Quoted speech is left out (a formal "Sie"), and so is a German "sie"
// before a plural verb. At least three such pronouns, and three times the
// other, settle it. Pure.
import { textKey } from "@/lib/language/text-logic";

type Subjects = { female: readonly string[]; male: readonly string[] };

const SUBJECTS: Record<string, Subjects> = {
  english: { female: ["she"], male: ["he"] },
  german: { female: ["sie"], male: ["er"] },
  french: { female: ["elle"], male: ["il"] },
  spanish: { female: ["ella"], male: ["él"] },
  italian: { female: ["lei", "ella"], male: ["lui", "egli"] },
  portuguese: { female: ["ela"], male: ["ele"] },
  russian: { female: ["она"], male: ["он"] },
  dutch: { female: ["zij"], male: ["hij"] },
};

// The articles and determiners that open a noun a pronoun could stand for.
const ARTICLES: Record<string, readonly string[]> = {
  english: ["the", "a", "an", "some"],
  french: ["le", "la", "les", "l", "un", "une", "des", "du", "au", "aux"],
  spanish: ["el", "la", "los", "las", "un", "una", "unos", "unas", "al", "del"],
  italian: ["il", "lo", "la", "i", "gli", "le", "l", "un", "uno", "una", "al", "allo", "alla", "del", "della"],
  portuguese: ["o", "a", "os", "as", "um", "uma", "ao", "à", "do", "da", "no", "na"],
  dutch: ["de", "het", "een"],
};

const QUOTED = /["“”„«»‹›][^"“”„«»‹›]*["“”„«»‹›]?/gu;
const SENTENCES = /[^.!?…\n]+[.!?…]*/gu;
const WORD = /\p{L}[\p{L}\p{M}]*/gu;

// The narration split once into sentences of words, as written and keyed,
// for every name asked about.
export type NarrationWords = { language: string; sentences: { words: string[]; keys: string[] }[] };

export function narrationWords(texts: readonly string[], language: string): NarrationWords {
  const sentences: { words: string[]; keys: string[] }[] = [];
  for (const text of texts) {
    for (const sentence of text.replace(QUOTED, " ").match(SENTENCES) ?? []) {
      const words = sentence.match(WORD) ?? [];
      if (words.length) {
        sentences.push({ words, keys: words.map((word) => textKey(word)) });
      }
    }
  }
  return { language, sentences };
}

// "Female" or "Male" when the narration settled it for `name`, else null.
// `others`: the other names of the cast, which keep a sentence from counting.
export function narratedGender(name: string, narration: NarrationWords, others: readonly string[] = []): "Female" | "Male" | null {
  const subjects = SUBJECTS[narration.language];
  const first = name.trim().split(/\s+/)[0] ?? "";
  if (!subjects || !first) {
    return null;
  }
  const female = new Set(subjects.female);
  const male = new Set(subjects.male);
  const articles = new Set(ARTICLES[narration.language] ?? []);
  const cast = new Set(others.map((other) => other.trim().split(/\s+/)[0] ?? "").filter((other) => other && other !== first));
  // A sentence about the name alone: it opens on the name as written, names
  // no one else, and holds no noun a pronoun could stand for.
  const aboutAlone = (words: readonly string[], keys: readonly string[]) => {
    const rest = words.slice(1);
    if (words[0] !== first || rest.some((word) => word === first || cast.has(word) || /^\p{Lu}/u.test(word))) {
      return false;
    }
    return articles.size ? !keys.slice(1).some((key) => articles.has(key)) : narration.language === "german" || words.length <= 2;
  };
  let she = 0;
  let he = 0;
  narration.sentences.forEach(({ words, keys }, at) => {
    const next = narration.sentences[at + 1];
    if (!next || !aboutAlone(words, keys)) {
      return;
    }
    const opener = next.keys[0];
    // German "sie" before a plural verb ("Sie heben") is they.
    if (narration.language === "german" && opener === "sie" && /en$/u.test(next.keys[1] ?? "")) {
      return;
    }
    she += female.has(opener) ? 1 : 0;
    he += male.has(opener) ? 1 : 0;
  });
  if (she >= 3 && she >= he * 3) {
    return "Female";
  }
  if (he >= 3 && he >= she * 3) {
    return "Male";
  }
  return null;
}

// How the sheet's line says a gender the sheet does not set: the narration's,
// to keep, or for a companion with none yet the ask to settle one and keep it.
export function unsetGenderWords(narrated: "Female" | "Male" | null | undefined, companion: boolean): string {
  if (narrated) {
    return `Gender: not set; the story so far tells them as ${narrated === "Female" ? "female (she/her)" : "male (he/him)"}, keep it`;
  }
  return companion ? "Gender: not set; once the story shows it, keep it" : "";
}
