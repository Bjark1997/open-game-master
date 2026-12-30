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

// Every article above and German's, in any table's language: a name that
// opens with one ("The Baker", "La tenancière", "El Viejo", "Die Alte") is
// read only where the whole name opens the sentence, since its first word
// opens sentences about anyone (review of 4edf344e2: "The guard nods. He
// waits." was read as The Baker's).
export const ANY_ARTICLE = new Set([...Object.values(ARTICLES).flat(), "der", "die", "das", "ein", "eine"]);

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

// The possessives that tell the possessor's gender, in the table languages
// whose possessives agree with the one who owns (German, English; French,
// Spanish, Italian and Portuguese agree with the thing owned, Dutch "zijn" is
// also "to be", Russian takes "свой" for the subject's own). German "sein" is
// also "to be", so it counts only before a noun; English "her" is also the
// object, so it counts only before a word that is not an article or another
// determiner. German "ihr" (you, to her) is left out.
const POSSESSIVES: Record<string, Subjects> = {
  english: { female: ["her", "hers", "herself"], male: ["his", "himself"] },
  german: { female: ["ihre", "ihren", "ihrem", "ihres"], male: ["sein", "seine", "seinen", "seinem", "seiner", "seines"] },
};
const NOT_AFTER_HER = new Set([...ARTICLES.english, "his", "her", "their", "my", "your", "our", "its", "this", "that", "these", "those", "to", "and", "or", "with", "up", "down", "away", "back", "out", "in", "on", "at", "for", "from", "into"]);

// "Female" or "Male" when the narration settled it for `name`, else null.
// `others`: the other names of the cast, which keep a sentence from counting.
export function narratedGender(name: string, narration: NarrationWords, others: readonly string[] = []): "Female" | "Male" | null {
  const told = toldCounts(name, narration, others, false);
  return told ? majority(told, 3, 3) : null;
}

// The gender the narration so far gives an AI party companion whose sheet
// sets none, read once to store it (narrated-gender.ts settleNarratedGenders,
// owner's ask: every companion says man or woman): the strict reading above,
// and beside it the possessives in a sentence that opens with the name and
// names no one else of the cast ("Kael zieht seinen Dolch", the r63 Kael was
// "er" for 54 turns in sentences the strict reading never counts). A clear
// majority settles it: at least two, and twice the other; else null, and the
// caller picks.
export function companionNarratedGender(name: string, narration: NarrationWords, others: readonly string[] = []): "Female" | "Male" | null {
  const told = toldCounts(name, narration, others, true);
  return told ? majority(told, 2, 2) : null;
}

function majority({ she, he }: { she: number; he: number }, least: number, times: number): "Female" | "Male" | null {
  if (she >= least && she >= he * times) {
    return "Female";
  }
  if (he >= least && he >= she * times) {
    return "Male";
  }
  return null;
}

function toldCounts(name: string, narration: NarrationWords, others: readonly string[], possessives: boolean): { she: number; he: number } | null {
  const subjects = SUBJECTS[narration.language];
  const written = name.match(WORD) ?? [];
  const first = written[0] ?? "";
  if (!subjects || !first) {
    return null;
  }
  // The words the sentence must open with: the first name, or the whole
  // name when it opens with an article.
  const opening = ANY_ARTICLE.has(textKey(first)) ? written : [first];
  const firstNameOf = (other: string) => (other.match(WORD) ?? []).find((word) => !ANY_ARTICLE.has(textKey(word))) ?? "";
  const female = new Set(subjects.female);
  const male = new Set(subjects.male);
  const articles = new Set(ARTICLES[narration.language] ?? []);
  const cast = new Set(others.map(firstNameOf).filter((other) => other && !opening.includes(other)));
  // A sentence about the name alone: it opens on the name as written, names
  // no one else, and holds no noun a pronoun could stand for.
  const aboutAlone = (words: readonly string[], keys: readonly string[]) => {
    const rest = words.slice(opening.length);
    if (opening.some((word, at) => words[at] !== word) || rest.some((word) => opening.includes(word) || cast.has(word) || /^\p{Lu}/u.test(word))) {
      return false;
    }
    return articles.size ? !keys.slice(opening.length).some((key) => articles.has(key)) : narration.language === "german" || rest.length <= 1;
  };
  let she = 0;
  let he = 0;
  const owned = possessives ? POSSESSIVES[narration.language] : undefined;
  const ownedFemale = new Set(owned?.female ?? []);
  const ownedMale = new Set(owned?.male ?? []);
  narration.sentences.forEach(({ words, keys }, at) => {
    // The possessives of a sentence that opens on the name and names no one
    // else of the cast.
    if (owned && !opening.some((word, index) => words[index] !== word) && !words.slice(opening.length).some((word) => cast.has(word))) {
      keys.forEach((key, index) => {
        if (index < opening.length) {
          return;
        }
        const after = keys[index + 1];
        if (narration.language === "german" && key === "sein" && !/^\p{Lu}/u.test(words[index + 1] ?? "")) {
          return;
        }
        if (narration.language === "english" && key === "her" && (!after || NOT_AFTER_HER.has(after))) {
          return;
        }
        she += ownedFemale.has(key) ? 1 : 0;
        he += ownedMale.has(key) ? 1 : 0;
      });
    }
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
  return { she, he };
}

// How the sheet's line says a gender the sheet does not set: the narration's,
// to keep; for a companion the ask to keep one once the story shows it. An AI
// party companion never reads this: the server stores theirs when the turn
// opens (narrated-gender.ts settleNarratedGenders), so their line says it
// plainly; the ask to call set_npc for it is retired (r63: the narrator
// ignored it for 60 turns).
export function unsetGenderWords(narrated: "Female" | "Male" | null | undefined, companion: boolean): string {
  if (narrated) {
    return `Gender: not set; the story so far tells them as ${narrated === "Female" ? "female (she/her)" : "male (he/him)"}, keep it`;
  }
  return companion ? "Gender: not set; once the story shows it, keep it" : "";
}
