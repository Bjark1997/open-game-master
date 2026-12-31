// What the table reads when a model copies the engine's own words into the
// story: a raw id (a75118bc-...) and an English name of the game ("Witch
// Hunter bin ich", "Bjarks Second Wind") at a German table. Play runs r65c and
// q4b, 2026-12-30 (offene Fehler 1 und 7): the fixtures below are the runs' own
// sentences. An id reads as the figure's name by the campaign's sheets and
// fight, or goes; an English name of the game reads in the table's own words,
// from the name tables and the catalog the interface already has. Names the
// table's own people carry, and English tables, are left alone.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, reply } from "./lib/enforce-narrator.mjs";
import { withoutBareIds, withoutEnglishGameNames } from "../src/lib/dm/prose-names-logic.ts";

const { test, finish } = suite("test-enforce-prose-names");
await import("../src/lib/i18n/de-catalog.ts");

// q4b #58 (model prose) and r65c #27.
const WITCH = "Kael tippt auf ihren Riemen, wo der Zündstein hängt, und sagt leise, ein Witch Hunter bin sie geworden, weil man etwas tun musste, als niemand es tat.";
const WIND = "Bjarks Second Wind ist bereits vollständig regeneriert, und er atmet tief durch.";
const HERO = "a75118bc-f44c-4e8b-b49d-8918ec595639";

for (const language of ["german"]) {
  const world = await openWorld({ gameSettings: { ttsEnabled: false, narrationGuard: false, tableLanguage: language } });
  const model = await fakeModel();
  model.pointAt(world);
  const kael = world.addHero({ name: "Kael", class: "fighter", level: 1 });
  world.addHero({ name: "Slayer", class: "fighter", level: 1 });

  async function turn(narration) {
    model.script([reply({ text: narration })]);
    model.claims([[]]);
    return (await model.turn(world, "Ich sehe mich um.", kael.id))?.content ?? "";
  }

  await test("An id the model copied into the story reads as the figure's name", async () => {
    const out = await turn(`Die Klinge von ${kael.id} fährt in die Gestalt. Dann sagt ${kael.id}: „Ruhig.“`);
    assert.doesNotMatch(out, /[0-9a-f]{8}-[0-9a-f]{4}-/, `an id reached the table: ${out}`);
    assert.match(out, /Die Klinge von Kael fährt/);
    assert.match(out, /Dann sagt Kael:/);
  });

  await test("An id nobody holds goes, with its brackets and its space", async () => {
    const out = await turn(`Der Schattenläufer (${HERO}) taumelt zurück und fällt ${HERO}, ohne einen Laut.`);
    assert.doesNotMatch(out, /[0-9a-f]{8}-[0-9a-f]{4}-/, out);
    assert.match(out, /Der Schattenläufer taumelt zurück und fällt, ohne einen Laut\./);
  });

  await test("An English class name in a German story reads in the table's word", async () => {
    const out = await turn(WITCH);
    assert.match(out, /ein Hexenjäger bin sie/, out);
    assert.doesNotMatch(out, /Witch Hunter/);
  });

  await test("An English rule term of two words reads from the catalog", async () => {
    const out = await turn(WIND);
    assert.match(out, /Bjarks Durchschnaufen ist/, out);
  });

  await test("A hero named like an English word is left as the sheet spells it", async () => {
    const out = await turn("Die Wachen rufen nach Slayer, doch Slayer antwortet nicht.");
    assert.match(out, /nach Slayer, doch Slayer/, out);
  });
  model.close();
}

await test("The cuts: ids by lookup, names by the table's word, German words untouched", () => {
  const known = (id) => (id === HERO ? "Bjark" : null);
  assert.equal(withoutBareIds(`${HERO} hebt das Schwert.`, known), "Bjark hebt das Schwert.");
  assert.equal(withoutBareIds("Nichts davon.", known), "Nichts davon.");
  assert.equal(withoutBareIds("Die [roll:78d7c377-4d86-405b-bc60-641b3a604d38] bleibt.", () => null), "Die [roll:78d7c377-4d86-405b-bc60-641b3a604d38] bleibt.", "the server's own marker stays");
  const table = new Map([["Witch Hunter", "Hexenjäger"], ["Longsword", "Langschwert"]]);
  const translated = (phrase) => table.get(phrase) ?? phrase;
  assert.equal(withoutEnglishGameNames("Der Hexenjäger zieht das Longsword. Witch Hunter!", translated, new Set()), "Der Hexenjäger zieht das Langschwert. Hexenjäger!");
  assert.equal(withoutEnglishGameNames("Witch Hunter Kael wartet.", translated, new Set(["Witch Hunter"])), "Witch Hunter Kael wartet.");
  assert.equal(withoutEnglishGameNames("Der Vorhof hält den Atem. Rest bleibt.", translated, new Set()), "Der Vorhof hält den Atem. Rest bleibt.");
});

finish();
