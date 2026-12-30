// The backstop after the one send-back (r62): on a turn whose players only
// talked, asked or suggested, a sentence that tells the hero doing something is
// cut from what the table reads even when the claims reader labeled nothing (r59
// Lauf 5 #9 the walk after a refused move, #13 the blow with no tool, #75 the
// swing against the machine), and when nothing is left the table is asked what
// the player decides. A declared deed, a companion's sentence and a scene stand.
// Since r63 such a sentence is first sent back once, by the server's own find,
// to be told without the deed and what came of it; the cut takes what the
// retelling still holds.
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
const { translate } = await import("../src/lib/i18n/translate.ts");
// The line as this German table reads it (the catalog's, or the English
// where none is installed).
const TALKED_HERE = () => translate("de", TALKED_TURN_LINE);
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
  // Told twice: the one send-back's retelling keeps the deed, so it is cut.
  const told = `Kael tritt neben die Maschine. ${deed}. Funken sprühen über den Boden. Kael pfeift leise: \"Das war laut.\"`;
  model.script([reply({ text: told }), reply({ text: told })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(dm, "a narration was posted");
  assert.ok(!dm.content.includes(deed), dm.content);
  assert.ok(dm.content.includes("Kael tritt neben die Maschine") && dm.content.includes("Kael pfeift"), dm.content);
});

await test("the second person's deed is cut too, and what the companions say stays", async () => {
  const line = scene([TALK]);
  const told = "Kael nickt den Wachen zu. Ihr bewegt euch leise hinter eine Ladewand. Kael flüstert: \"Hier sieht uns keiner, oder?\" Die Wachen reden weiter.";
  model.script([reply({ text: told }), reply({ text: told })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(!dm.content.includes("Ladewand"), dm.content);
  assert.ok(dm.content.includes("Hier sieht uns keiner"), dm.content);
});

await test("when the whole telling was the hero's deed the table is asked what the player decides", async () => {
  const line = scene([TALK]);
  const told = "Bjark reißt eine Fackel von der Wand. Er schleudert sie auf die Kisten.";
  model.script([reply({ text: told }), reply({ text: told })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(dm, "the turn still answers");
  assert.ok(!dm.content.includes("fackel") && !dm.content.includes("Fackel"), dm.content);
  assert.ok(dm.content.includes(TALKED_HERE()), dm.content);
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

// With no reading the server's own words only add the soft directive: a
// proposal's deed is neither sent back nor cut, since a deed the reader would
// have found may hide in it (review of r63).
await test("no reading, and a line that only proposes and asks: nothing is sent back or cut", async () => {
  const line = scene([]);
  const deed = "Bjark greift nach dem Ring und schiebt ihn in den Mechanismus";
  model.script([reply({ text: `${deed}. Kael runzelt die Stirn: \"Bist du sicher?\"` })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(dm.content.includes(deed), dm.content);
  assert.equal(model.requests.length, 1);
});

// What the hero hears or sees is the GM's voice: no retelling for it.
await test("a talk turn whose telling has the party hear footsteps makes one call and keeps it", async () => {
  const line = scene([TALK]);
  const told = 'Ihr hört Schritte hinter der Tür. Kael flüstert: "Da kommt wer."';
  model.script([reply({ text: told }), reply({ text: "Kael zuckt mit den Schultern." })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.equal(model.requests.length, 1, "one narrator call");
  assert.ok(dm.content.includes("Ihr hört Schritte") && dm.content.includes("Da kommt wer"), dm.content);
});

await test("a gesture told for the hero asks no retelling and is cut at the end", async () => {
  const line = scene([TALK]);
  model.script([reply({ text: 'Bjark nickt langsam. Kael flüstert: "Dann los, wenn du meinst."' }), reply({ text: "Kael zuckt mit den Schultern." })]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.equal(model.requests.length, 1, "one narrator call");
  assert.ok(!dm.content.includes("nickt") && dm.content.includes("Dann los"), dm.content);
});

// r63: the cut alone left what came of the deed ("Das Holz knarrt und
// splittert, aber das Schloss hält", "Das Metall ist kalt und schwer ..."). A
// deed sentence the claims reader never labeled is now sent back once, to be
// told again without it and without what came of it; only a retelling that
// keeps a deed is cut.
await test("a deed the claims reader never labeled is sent back once to be told without it and what came of it", async () => {
  const line = scene([TALK]);
  const companion = 'Kael mustert die Tür: "Massiv. Willst du es wirklich versuchen, Bjark?"';
  model.script([
    reply({ text: "Bjark tritt mit voller Wucht gegen die Tür. Das Holz knarrt und splittert, aber das Schloss hält." }),
    reply({ text: companion }),
  ]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(!dm.content.includes("knarrt") && !dm.content.includes("tritt"), dm.content);
  assert.ok(dm.content.includes("Massiv"), dm.content);
  assert.equal(model.requests.length, 2, "one extra call");
  const sentBack = model.requests[1].messages.map((message) => String(message.content ?? "")).join("\n");
  assert.match(sentBack, /without anything that came of it/, sentBack);
});

await test("a retelling after another send-back is checked for the hero's deed again", async () => {
  const line = scene([TALK]);
  model.script([
    reply({ text: "Kael nickt den Wachen zu. [waypoint=3]" }),
    reply({ text: "Bjark kniet nieder und steckt den Ring ins Schloss. Es klickt leise." }),
    reply({ text: 'Kael hebt eine Braue: "Der Ring? Ins Schloss? Deine Entscheidung, Bjark."' }),
  ]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(!dm.content.includes("Ring ins Schloss") && !dm.content.includes("klickt"), dm.content);
  assert.ok(dm.content.includes("Deine Entscheidung"), dm.content);
});

await test("a retelling that still tells the deed is cut, and an empty one asks what the player decides", async () => {
  const line = scene([TALK]);
  model.script([
    reply({ text: "Bjark tritt gegen die Tür." }),
    reply({ text: "Bjark tritt erneut gegen die Tür." }),
  ]);
  const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
  assert.ok(!dm.content.includes("tritt"), dm.content);
  assert.ok(dm.content.includes(TALKED_HERE()), dm.content);
  assert.equal(model.requests.length, 2, "one extra call, no more");
});

await test("a declared deed is not sent back", async () => {
  scene([DO]);
  model.script([reply({ text: "Bjark tritt gegen die Tür. Das Holz splittert." })]);
  const dm = await model.turn(world, spokenLine(`Ich trete gegen die Tür. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes("Das Holz splittert"), dm.content);
  assert.equal(model.requests.length, 1);
});

await test("the talk line is plain English, a catalog key", () => {
  assert.match(TALKED_TURN_LINE, /decide/);
});

model.close();
world.close();
finish();
