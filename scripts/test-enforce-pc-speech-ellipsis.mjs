// An invented line for the hero after a deed the player wrote with no speech
// (r55 record: "Wir gehen in die alte Kirche." -> 'Bjark hält inne … blickt zu
// Kael. „ „Aber nicht ohne uns vorzubereiten. Ich zünde eine Fackel an, ...')
// stayed in the story. Two things hid the hero as its speaker: the ellipsis
// ended the "sentence" before the quote, so the nearest sentence no longer
// opened on the hero's name, and a doubled opening mark left in front of the
// quote stood in the lead-in. Held in every table language's quote style.
import assert from "node:assert/strict";
import { stopWordsFor } from "../src/lib/language/language.ts";
import * as logic from "../src/lib/dm/pc-speech-logic.ts";

const HERO = { id: "c-bjark", name: "Bjark" };
const sheets = [HERO, { id: "c-kael", name: "Kael" }];

function run(language, player, text, quote) {
  const spoken = [{ line: quote, speaker: { kind: "pc", id: HERO.id, name: "Bjark" } }];
  return logic.cutHeroLines([text], { spoken, sheets, heroes: new Set([HERO.id]), seats: new Set([HERO.id]), npcs: [], playerWords: [player], stopWords: stopWordsFor(language) });
}

const CASES = [
  ["german", "Wir gehen in die alte Kirche.", "Bjark hält inne … blickt zu Kael. „ „Aber nicht ohne uns vorzubereiten. Ich zünde eine Fackel an, damit wir sehen, was uns erwartet.\" Kael nickt.", "Aber nicht ohne uns vorzubereiten. Ich zünde eine Fackel an, damit wir sehen, was uns erwartet."],
  ["german", "Wir gehen in die alte Kirche.", "Bjark hält inne ... blickt zu Kael. „Aber nicht ohne uns vorzubereiten. Ich zünde eine Fackel an, damit wir sehen, was uns erwartet.“ Kael nickt.", "Aber nicht ohne uns vorzubereiten. Ich zünde eine Fackel an, damit wir sehen, was uns erwartet."],
  ["french", "On entre dans la vieille église.", "Bjark s'arrête … regarde Kael. « Pas sans nous préparer. J'allume une torche pour voir ce qui nous attend. » Kael hoche la tête.", "Pas sans nous préparer. J'allume une torche pour voir ce qui nous attend."],
  ["spanish", "Entramos en la vieja iglesia.", "Bjark se detiene … mira a Kael. «No sin prepararnos. Enciendo una antorcha para ver qué nos espera.» Kael asiente.", "No sin prepararnos. Enciendo una antorcha para ver qué nos espera."],
  ["italian", "Entriamo nella vecchia chiesa.", "Bjark si ferma … guarda Kael. «Non senza prepararci. Accendo una torcia per vedere cosa ci aspetta.» Kael annuisce.", "Non senza prepararci. Accendo una torcia per vedere cosa ci aspetta."],
  ["russian", "Мы идем в старую церковь.", "Bjark замирает … смотрит на Kael. «Но не без подготовки. Я зажгу факел, чтобы увидеть, что нас ждет.» Kael кивает.", "Но не без подготовки. Я зажгу факел, чтобы увидеть, что нас ждет."],
  ["english", "We go into the old church.", "Bjark pauses … looks at Kael. “Not without preparing. I light a torch so we can see what waits for us.” Kael nods.", "Not without preparing. I light a torch so we can see what waits for us."],
];

for (const [language, player, text, quote] of CASES) {
  const out = run(language, player, text, quote);
  assert.equal(out.cut.length, 1, `${language}: the invented hero line was kept: ${out.parts[0]}`);
  assert.doesNotMatch(out.parts[0], /Fackel|torch|torche|antorcha|torcia|факел/, `${language}: ${out.parts[0]}`);
  // No quote mark of any style is left alone behind the cut.
  assert.doesNotMatch(out.parts[0], /[„“”«»"]/, `${language}: a stray quote mark stands: ${out.parts[0]}`);
  assert.match(out.parts[0], /Kael/, `${language}: the story around it stands: ${out.parts[0]}`);
}

// A line the player did say is still theirs after an ellipsis.
const kept = run("german", "Ich sage zu Kael: Aber nicht ohne uns vorzubereiten.", CASES[0][2], CASES[0][3]);
assert.equal(kept.cut.length, 0, kept.parts[0]);

// The sentence an ellipsis runs through is one sentence: the stray opener goes with the line.
assert.equal(logic.pcLineCuts("Bjark hält inne … blickt zu Kael. „ „Los jetzt.\"", "Los jetzt.", ["Bjark"], ["Kael"])?.from, "Bjark hält inne … blickt zu Kael. ".length);
console.log("pc-speech-ellipsis: ok");
const { tableNarrationParts } = await import("../src/lib/dm/narration-tidy-logic.ts");
assert.deepEqual(tableNarrationParts(["Kael sagt: „ „Los jetzt.“"], ["Bjark"], "german"), ["Kael sagt: „Los jetzt.“"]);
assert.deepEqual(tableNarrationParts(["Kael sagt: «Los.» «Jetzt.»"], ["Bjark"], "german"), ["Kael sagt: «Los.» «Jetzt.»"]);
