// The gender the narration has given someone whose sheet or record sets none
// (r63 bench: the AI companion Kael, added with gender "Unknown", was "er"
// and "sie" in one run and in one turn, "Kael … ihre gelben Augen … Er …").
// The narrator is told it on the sheet's line and in the advice prompt, so it
// keeps what it told first. Read from the narration alone, the same way at
// every table: the third-person pronouns of the table's language after the
// name, in the sentence that names them and the next one that names no one
// else of the cast. Pure.
import { textKey } from "@/lib/language/text-logic";

type Pronouns = { female: readonly string[]; male: readonly string[]; weakFemale?: readonly string[] };

// The pronouns and possessives that tell she from he, as whole words. A word
// that also means "they" (German "sie", Dutch "zij") counts half; one that
// also means "you all" or is also a verb (German "ihr" and "sein", Dutch
// "zijn" and "ze") not at all.
const PRONOUNS: Record<string, Pronouns> = {
  english: { female: ["she", "her", "hers", "herself"], male: ["he", "him", "his", "himself"] },
  german: { female: ["ihre", "ihren", "ihrem", "ihrer", "ihres"], male: ["er", "ihn", "ihm", "seine", "seinen", "seinem", "seiner", "seines"], weakFemale: ["sie"] },
  french: { female: ["elle"], male: ["il"] },
  spanish: { female: ["ella"], male: ["él"] },
  italian: { female: ["lei", "ella"], male: ["lui", "egli"] },
  portuguese: { female: ["ela", "dela", "nela"], male: ["ele", "dele", "nele"] },
  russian: { female: ["она", "её", "ее", "ей", "неё", "нее", "ней"], male: ["он", "его", "ему", "него", "нему", "ним", "нём"] },
  dutch: { female: ["haar"], male: ["hij", "hem"], weakFemale: ["zij"] },
};

const SENTENCES = /[^.!?…\n]+[.!?…]*/gu;

// "Female" or "Male" when the narration's pronouns for `name` lean one way
// clearly (at least two, and twice the other), else null. Read after the name
// in the sentence that names them, up to another of the cast (`others`), and
// in the next sentence when it names no one of the cast.
export function narratedGender(name: string, texts: readonly string[], language: string, others: readonly string[] = []): "Female" | "Male" | null {
  const pronouns = PRONOUNS[language];
  const first = textKey(name.trim().split(/\s+/)[0] ?? "");
  if (!pronouns || !first) {
    return null;
  }
  const female = new Set(pronouns.female);
  const male = new Set(pronouns.male);
  const weak = new Set(pronouns.weakFemale ?? []);
  const cast = new Set(others.map((other) => textKey(other.trim().split(/\s+/)[0] ?? "")).filter((other) => other && other !== first));
  let she = 0;
  let he = 0;
  const tally = (words: readonly string[]) => {
    for (const word of words) {
      she += female.has(word) ? 1 : weak.has(word) ? 0.5 : 0;
      he += male.has(word) ? 1 : 0;
    }
  };
  for (const text of texts) {
    const sentences = (text.match(SENTENCES) ?? []).map((sentence) => textKey(sentence).split(" ").filter(Boolean));
    sentences.forEach((words, at) => {
      const from = words.indexOf(first);
      if (from < 0) {
        return;
      }
      const rest = words.slice(from + 1);
      const until = rest.findIndex((word) => cast.has(word) || word === first);
      tally(until < 0 ? rest : rest.slice(0, until));
      const next = sentences[at + 1];
      if (next && !next.some((word) => word === first || cast.has(word))) {
        tally(next);
      }
    });
  }
  if (she >= 2 && she >= he * 2) {
    return "Female";
  }
  if (he >= 2 && he >= she * 2) {
    return "Male";
  }
  return null;
}

// How the sheet's line and the advice prompt say a gender the sheet does not
// set: the narration's, to keep, or for a companion with none yet the ask to
// settle one and keep it.
export function unsetGenderWords(narrated: "Female" | "Male" | null | undefined, companion: boolean): string {
  if (narrated) {
    return `Gender: not set; the story so far tells them as ${narrated === "Female" ? "female (she/her)" : "male (he/him)"}, keep it`;
  }
  return companion ? "Gender: not set; once the story shows it, keep it" : "";
}
