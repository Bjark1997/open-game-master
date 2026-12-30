// The lines a player reads when a DM turn ends with no narration are the
// table's language (owner rule 2026-12-27: fixes work at all 16 tables),
// through the interface catalog with English as the key (docs/translation.md):
// a machine translation with the SRD glossary for French, Spanish, German,
// Chinese, Turkish and Russian, English for every other table. The English
// stays what it always was.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { removeTempDir } from "./lib/remove-temp-dir.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "odm-empty-turn-lang-"));
process.env.SQLITE_DB_PATH = path.join(dir, "test.sqlite");
process.env.DB_ENCRYPTION_KEY = randomBytes(32).toString("hex");
register("./lib/register-alias.mjs", import.meta.url);

for (const code of ["fr", "es", "de", "zh", "tr", "ru"]) {
  await import(`../src/lib/i18n/${code}-catalog.ts`);
}
const { EMPTY_TURN_LINE, RESOLVED_TURN_LINE, TABLE_CHANGED_LINE, TALKED_AGAIN_LINE, TALKED_TURN_LINE, WAITING_TURN_LINE, emptyTurnLine, waitingSpeaker } = await import("../src/lib/dm/empty-turn.ts");
const { translate } = await import("../src/lib/i18n/translate.ts");
const { localeOfTableLanguage } = await import("../src/lib/i18n/locale.ts");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

const call = (id, name) => ({ role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: "{}" } }] });
const result = (id, body) => ({ role: "tool", tool_call_id: id, content: JSON.stringify(body) });
const tableT = (language) => (key, vars) => translate(localeOfTableLanguage(language), key, vars);
const mage = (text) => ({ text, spells: ["Fire Bolt", "Shield"], levelOf: (spell) => (spell === "Fire Bolt" ? 0 : 1) });

const resolved = [call("a", "buy_item"), result("a", { ok: true })];
const changed = [call("a", "modify_gold"), result("a", { ok: true })];

for (const language of ["french", "spanish", "german", "russian", "turkish"]) {
  test(`${language}: the three rescue lines and the loose-action hints are the table's language`, () => {
    const t = tableT(language);
    assert.notEqual(emptyTurnLine([], null, false, t), EMPTY_TURN_LINE);
    assert.notEqual(emptyTurnLine(resolved, null, false, t), RESOLVED_TURN_LINE);
    assert.notEqual(emptyTurnLine(changed, null, true, t), TABLE_CHANGED_LINE);
    const loose = emptyTurnLine([], mage("usa algo"), false, t);
    assert.doesNotMatch(loose, /The GM had no answer/);
    const spell = emptyTurnLine([], mage("cast Fire Bolt"), false, t);
    assert.doesNotMatch(spell, /Try again with the spell/);
    assert.match(spell, /Fire Bolt/);
    const slot = emptyTurnLine([], mage("cast Shield please"), false, t);
    assert.match(slot, /Shield/);
    assert.match(slot, /1/);
  });
}

test("a table with no catalog (Italian, Danish, English) reads the English, unchanged", () => {
  for (const language of ["italian", "danish", "english", "portuguese"]) {
    const t = tableT(language);
    assert.equal(emptyTurnLine([], null, false, t), EMPTY_TURN_LINE, language);
    assert.equal(emptyTurnLine(resolved, null, false, t), RESOLVED_TURN_LINE, language);
    assert.equal(emptyTurnLine(changed, null, true, t), TABLE_CHANGED_LINE, language);
    assert.equal(emptyTurnLine([], mage("cast Fire Bolt"), false, t), emptyTurnLine([], mage("cast Fire Bolt")));
  }
});

test("a refusal's reason stays the engine's own words and is carried whole", () => {
  const refused = [call("a", "pc_attack"), result("a", { error: "Avery has no attacks left. Stop.", refused: "rules" })];
  const line = emptyTurnLine(refused, null, false, tableT("german"));
  assert.match(line, /Avery has no attacks left\./);
  assert.doesNotMatch(line, /The GM could not resolve/);
  assert.equal(emptyTurnLine(refused), "The GM could not resolve that: Avery has no attacks left. You can also play it from the cards in your hand.");
});

// Bench r64, turn 4: a German table read "The party waits on your word.
// What do you decide?", the one line of this file no catalog carried. Every
// line this file hands the table's `t` is held to every catalog: the
// constants it passes and the sentences it writes in place.
test("every line empty-turn.ts gives the table is in every catalog", () => {
  const source = fs.readFileSync(new URL("../src/lib/dm/empty-turn.ts", import.meta.url), "utf8");
  const constants = new Map([...source.matchAll(/const (\w+) =\s*("(?:[^"\\]|\\.)*")/g)].map((found) => [found[1], JSON.parse(found[2])]));
  const keys = [
    ...[...source.matchAll(/\bt\((\w+)[,)]/g)].map((found) => {
      assert.ok(constants.has(found[1]), `t(${found[1]}) names no sentence in the file`);
      return constants.get(found[1]);
    }),
    ...[...source.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((found) => found[1]),
    ...[...source.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)].map((found) => JSON.parse(`"${found[1]}"`)),
  ];
  assert.ok(keys.length >= 9, `only ${keys.length} lines found`);
  assert.ok(keys.includes(TALKED_TURN_LINE) && keys.includes(WAITING_TURN_LINE) && keys.includes(TALKED_AGAIN_LINE));
  for (const code of ["fr", "es", "de", "zh", "tr", "ru"]) {
    for (const key of new Set(keys)) {
      assert.notEqual(translate(code, key), key, `${code} has no line for "${key}"`);
    }
  }
});

test("German: the talked turn's line, and who waits on the answer, read German", () => {
  const t = tableT("german");
  assert.equal(emptyTurnLine([], null, false, t, true), "Die Gruppe wartet auf dein Wort. Wie entscheidest du dich?");
  assert.equal(emptyTurnLine([], null, false, t, true, "Kael"), "Kael sieht dich an und wartet auf deine Antwort.");
  assert.equal(emptyTurnLine([], null, false, tableT("italian"), true, "Kael"), "Kael looks at you and waits for your answer.", "no catalog: the English");
  // Dice or changes on the table still say so first.
  assert.notEqual(emptyTurnLine(changed, null, true, t, true, "Kael"), "Kael sieht dich an und wartet auf deine Antwort.");
});

// Review of e633dd29c: the person the reply named last, by the first word
// of their name, was taken for the one who waits. Now the speaker of the
// reply's last quoted line, by the line's tag.
const people = (...names) => names.map((name) => (typeof name === "string" ? { name } : name));
test("who waits: the speaker of the dropped reply's last quoted line, by its tag", () => {
  const told = "Kael betrachtet den Ring.\n\n\"Vorsichtig\", warnt Kael.\n\nEr sieht dich an. \"Entscheide, Handwerker.\"";
  assert.equal(waitingSpeaker(told, people("Mira Stahl", "Kael")), "Kael", "a nameless tag: the one person the narration names");
  // The tag before the line, not whoever is named after it.
  assert.equal(waitingSpeaker('Kael fragt: "Was meinst du?" Hinter ihm grunzt Gorrak.', people("Kael", "Gorrak")), "Kael");
  // A genitive is the name: Kaels, Kael's, Kael’s.
  assert.equal(waitingSpeaker('Kael nickt. Mira lacht leise. Kaels Blick ruht auf dir: "Und?"', people("Kael", "Mira")), "Kael");
  assert.equal(waitingSpeaker('Mira laughs. Kael’s gaze rests on you: "Well?"', people("Kael", "Mira")), "Kael");
  assert.equal(waitingSpeaker('Mira laughs. Kael\'s gaze rests on you: "Well?"', people("Kael", "Mira")), "Kael");
  // The tag after the line, carrying on in lower case.
  assert.equal(waitingSpeaker('Mira lehnt am Tor. "Und jetzt?", fragt Kael.', people("Kael", "Mira")), "Kael");
  assert.equal(waitingSpeaker('Mira lehnt am Tor. "Und jetzt?" Kael grinst.', people("Kael", "Mira")), "Mira", "a new sentence after the line is no tag: the sentence before is");
  // An article or a title is no name; the rest of a longer name is.
  assert.equal(waitingSpeaker('Der Wind heult. "Wer da?"', people("Der alte Hauptmann")), "");
  assert.equal(waitingSpeaker('The door creaks. "Who goes there?"', people("The Baker")), "");
  assert.equal(waitingSpeaker('Frieda wischt den Tresen ab. "Noch einen?"', people("Wirtin Frieda")), "Wirtin Frieda");
  assert.equal(waitingSpeaker('Der alte Hauptmann hebt die Hand. "Halt!"', people("Der alte Hauptmann", "Kael")), "Der alte Hauptmann");
  assert.equal(waitingSpeaker('Die Wirtin seufzt. "Noch einen?"', people({ name: "Frieda", aliases: ["die Wirtin", "Die Wirtin"] })), "Frieda", "an alias");
  // Two named in the tag: the one it opens on.
  assert.equal(waitingSpeaker('Kael sieht Mira an: "Und?"', people("Kael", "Mira")), "Kael");
  assert.equal(waitingSpeaker('Hinter Mira tritt Kael vor: "Und?"', people("Kael", "Mira")), "", "no sure speaker");
  // Nothing quoted, or nobody sure: no name.
  assert.equal(waitingSpeaker("Kael nickt. Mira Stahl lacht.", people("Kael", "Mira Stahl")), "", "no line, nobody waits by name");
  assert.equal(waitingSpeaker('Die Kaelte kriecht in die Knochen. "Brr."', people("Kael")), "", "a word that holds the name is not the name");
  assert.equal(waitingSpeaker('Kael nickt. "Gut."', people("K.el")), "", "a name is read literally, never as a pattern");
  assert.equal(waitingSpeaker('Kael nickt. "Gut."', []), "");
  // Review of 4692411c7: a tag that opens on someone else, or names anyone
  // else at the table, never falls back to the one person the reply names.
  const table = ["Kael", "Bjark", "Mira"];
  assert.equal(waitingSpeaker('Kael nickt. "Gut." Ein Wächter tritt vor und ruft: "Halt! Wer da?"', people("Kael"), table), "");
  assert.equal(waitingSpeaker('Kael lehnt sich zurück. "Und?" Bjark sagt: "Ich gehe vor."', people("Kael"), table), "");
  assert.equal(waitingSpeaker('Kael lehnt sich zurück. "Und?" Bjark sagt: "Ich gehe vor."', people("Kael")), "", "a capitalized subject that is no pronoun");
  assert.equal(waitingSpeaker('Kael sieht dich lange an.\n\nEr nickt. "Entscheide."', people("Kael"), table), "Kael", "a pronoun's tag still falls back");
  assert.equal(waitingSpeaker('Kael sieht dich lange an.\n\nShe nods. "Decide."', people("Kael"), table), "Kael");
});

test("the same waiting line is never read twice in a row", () => {
  const t = tableT("german");
  const waiting = t(WAITING_TURN_LINE, { name: "Kael" });
  const talked = t(TALKED_TURN_LINE);
  const again = t(TALKED_AGAIN_LINE);
  assert.equal(new Set([waiting, talked, again]).size, 3);
  assert.equal(emptyTurnLine([], null, false, t, true, "Kael", waiting), talked);
  assert.equal(emptyTurnLine([], null, false, t, true, "Kael", t(WAITING_TURN_LINE, { name: "Mira" })), talked, "a waiting line of anyone");
  // Round the three, the next after the one read last (review of 4692411c7).
  assert.equal(emptyTurnLine([], null, false, t, true, "Kael", talked), again);
  assert.equal(emptyTurnLine([], null, false, t, true, "Kael", again), waiting);
  assert.equal(emptyTurnLine([], null, false, t, true, "", talked), again);
  assert.equal(emptyTurnLine([], null, false, t, true, "", again), talked, "no name: past the waiting line");
  assert.equal(emptyTurnLine([], null, false, t, true, "Kael", `[roll:abc]\n\n${waiting}`), talked, "a roll card above it");
  assert.equal(emptyTurnLine([], null, false, t, true, "Kael", "Der Regen fällt."), waiting, "after a story, the line as it was");
  assert.equal(emptyTurnLine([], null, false, tableT("english"), true, "", TALKED_TURN_LINE), TALKED_AGAIN_LINE);
});

console.log(`empty-turn-languages: ${passed} tests passed`);
removeTempDir(dir);
