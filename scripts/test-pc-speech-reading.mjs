// The player-word reader says whether the player's line is the character's
// own speech ("speaks"), so a table in any language is held to what its
// players wrote the way a German or English one is, without a speech-verb
// list per language (owner rule 2026-12-27). Without a reading (a reader that
// left the field out, or never ran) the stems decide as before, and the
// reading only ever adds speech: a line is never cut because of it.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { removeTempDir } from "./lib/remove-temp-dir.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "odm-pc-speech-reading-"));
process.env.SQLITE_DB_PATH = path.join(dir, "test.sqlite");
process.env.DB_ENCRYPTION_KEY = randomBytes(32).toString("hex");
register("./lib/register-alias.mjs", import.meta.url);

const { stopWordsFor } = await import("../src/lib/language/language.ts");
const { unsaidPlayerLines } = await import("../src/lib/dm/pc-speech-logic.ts");
const { parseWordReading } = await import("../src/lib/dm/player-word-read.ts");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

const SERA = { id: "c-sera", name: "Sera" };
const said = (line) => [{ line, speaker: { kind: "pc", id: SERA.id, name: "Sera" } }];
const unsaid = (language, player, line, speaks) => unsaidPlayerLines(said(line), new Set([SERA.id]), [player], stopWordsFor(language), speaks).length;

// the table language, what the player wrote (no speech verb the stems know),
// the line the story gave Sera that puts it into words
const CASES = [
  ["french", "Sera veut savoir si l'aubergiste a du travail.", "Avez-vous du travail pour une clerc ?"],
  ["spanish", "Sera le pide trabajo al posadero.", "¿Tiene trabajo para una clériga?"],
  ["italian", "Sera vuole sapere se l'oste ha lavoro.", "Avete lavoro per una chierica?"],
  ["russian", "Сера спрашивает трактирщика о работе.", "Есть ли у вас работа для жрицы?"],
  ["portuguese", "Sera quer saber se o taberneiro tem trabalho.", "Tem trabalho para uma clériga?"],
];

for (const [language, player, line] of CASES) {
  test(`${language}: with the reader's speaks the story's words for the player's request stay`, () => {
    assert.equal(unsaid(language, player, line, true), 0);
  });
  test(`${language}: with no reading the stems decide as before (a deed: the line is cut)`, () => {
    assert.equal(unsaid(language, player, line, undefined), 1);
  });
}

test("a line no word of the player's matches is cut whatever the reader says", () => {
  assert.equal(unsaid("spanish", "Sera le pide trabajo al posadero.", "Nos vamos de aquí ahora mismo.", true), 1);
});

test("speaks false never cuts more than the stems did: German speech stays", () => {
  assert.equal(unsaid("german", "Sera fragt den Wirt nach Arbeit.", "Habt Ihr Arbeit für eine Klerikerin?", false), 0);
  assert.equal(unsaid("german", "Sera fragt den Wirt nach Arbeit.", "Habt Ihr Arbeit für eine Klerikerin?", undefined), 0);
  assert.equal(unsaid("english", "Sera asks the innkeeper for work.", "Do you have work for a cleric?", false), 0);
});

test("the word reading carries speaks when the reader gave it, and not when it did not", () => {
  const base = '{"acts":false,"holds":false,"declines":false,"ends":false,"looks":false,"attacks":false,"moves":false,"buys":false';
  assert.equal(parseWordReading(`${base},"speaks":true}`)?.speaks, true);
  assert.equal(parseWordReading(`${base},"speaks":false}`)?.speaks, false);
  assert.equal(parseWordReading(`${base}}`)?.speaks, undefined);
  assert.equal(parseWordReading(`${base},"speaks":"yes"}`)?.speaks, undefined);
});

console.log(`pc-speech-reading: ${passed} tests passed`);
removeTempDir(dir);
