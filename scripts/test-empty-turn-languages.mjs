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
const { EMPTY_TURN_LINE, RESOLVED_TURN_LINE, TABLE_CHANGED_LINE, TALKED_TURN_LINE, WAITING_TURN_LINE, emptyTurnLine, waitingSpeaker } = await import("../src/lib/dm/empty-turn.ts");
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
  assert.ok(keys.includes(TALKED_TURN_LINE) && keys.includes(WAITING_TURN_LINE));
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

test("who waits: the person the GM plays whom the dropped reply names last, by first name as written", () => {
  const told =
    "Kael betrachtet den Ring. Mira nickt.\n\n\"Vorsichtig\", warnt Kael.\n\nEr sieht dich an. \"Entscheide, Handwerker.\"";
  assert.equal(waitingSpeaker(told, ["Mira Stahl", "Kael"]), "Kael");
  assert.equal(waitingSpeaker("Kael nickt. Mira Stahl lacht.", ["Kael", "Mira Stahl"]), "Mira Stahl");
  assert.equal(waitingSpeaker("Die Kaelte kriecht in die Knochen.", ["Kael"]), "", "a word that holds the name is not the name");
  assert.equal(waitingSpeaker("Das Tor bleibt zu.", ["Kael"]), "");
  assert.equal(waitingSpeaker("Kael nickt.", ["K.el"]), "", "a name is read literally, never as a pattern");
});

console.log(`empty-turn-languages: ${passed} tests passed`);
removeTempDir(dir);
