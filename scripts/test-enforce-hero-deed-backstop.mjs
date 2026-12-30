// The backstop after the one send-back (r62): on a turn whose players only
// talked, asked or suggested, a sentence that tells the hero doing something is
// cut from what the table reads even when the claims reader labeled nothing (r59
// Lauf 5 #9 the walk after a refused move, #13 the blow with no tool, #75 the
// swing against the machine), and when nothing is left the table is asked what
// the player decides. A declared deed, a companion's sentence and a scene stand.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-hero-deed-backstop");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
await aiEngine(world);
const { updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const { spokenLine } = await import("../src/lib/dm/speech.ts");
const { TALKED_TURN_LINE } = await import("../src/lib/dm/empty-turn.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);

const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: true };
const DO = { ...TALK, acts: true, asks: false };
let n = 0;
const scene = (words) => {
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  world.say("dm", "Zwei Wachen stehen vor dem Tor.");
  model.words(words);
  model.claims([]);
  n += 1;
  return `wir könnten schauen, ob die Wachen einen Schlüssel haben, was meinst du? (${n})`;
};

await test("a deed sentence the claims reader never labeled is cut, the companion's sentences stay", async () => {
  const line = scene([TALK]);
  const deed = "Bjark schwingt sein Langschwert gegen eine der Verbindungen";
  model.script([reply({ text: `Kael tritt neben die Maschine. ${deed}. Funken sprühen über den Boden. Kael pfeift leise: \"Das war laut.\"` })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(dm, "a narration was posted");
  assert.ok(!dm.content.includes(deed), dm.content);
  assert.ok(dm.content.includes("Kael tritt neben die Maschine") && dm.content.includes("Kael pfeift"), dm.content);
});

await test("the second person's deed is cut too, and what the companions say stays", async () => {
  const line = scene([TALK]);
  model.script([reply({ text: "Kael nickt den Wachen zu. Ihr bewegt euch leise hinter eine Ladewand. Kael flüstert: \"Hier sieht uns keiner, oder?\" Die Wachen reden weiter." })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(!dm.content.includes("Ladewand"), dm.content);
  assert.ok(dm.content.includes("Hier sieht uns keiner"), dm.content);
});

await test("when the whole telling was the hero's deed the table is asked what the player decides", async () => {
  const line = scene([TALK]);
  model.script([reply({ text: "Bjark reißt eine Fackel von der Wand. Er schleudert sie auf die Kisten." })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(dm, "the turn still answers");
  assert.ok(!dm.content.includes("fackel") && !dm.content.includes("Fackel"), dm.content);
  assert.ok(dm.content.includes(TALKED_TURN_LINE), dm.content);
});

await test("a declared deed is told as before", async () => {
  scene([DO]);
  const deed = "Bjark knickt in die Knie und durchsucht die Taschen des Wächters";
  model.script([reply({ text: `${deed}. Kael hält Wache.` })]);
  const dm = await model.turn(world, spokenLine(`Ich durchsuche die Taschen des Wächters. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes(deed), dm.content);
});

await test("no reading and a line that is no bare proposal or question: no cut", async () => {
  scene([]);
  const deed = "Bjark greift nach dem Ring und schiebt ihn in den Mechanismus";
  model.script([reply({ text: `${deed}. Es klickt.` })]);
  const dm = await model.turn(world, spokenLine(`Ich nehme den Ring, vielleicht passt er in den Mechanismus. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes(deed), dm.content);
});

// r63: the reading came after the first call's wait in 23 of 23 real turns;
// a line that only proposes or asks is then known by the server's own words.
await test("no reading, and a line that only proposes and asks: the deed is still cut", async () => {
  const line = scene([]);
  const deed = "Bjark greift nach dem Ring und schiebt ihn in den Mechanismus";
  model.script([reply({ text: `${deed}. Kael runzelt die Stirn: \"Bist du sicher?\"` })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(!dm.content.includes(deed), dm.content);
});

await test("the talk line is plain English, a catalog key", () => {
  assert.match(TALKED_TURN_LINE, /decide/);
});

model.close();
world.close();
finish();
