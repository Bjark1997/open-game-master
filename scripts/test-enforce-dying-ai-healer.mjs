// A dying hero with an AI companion beside them (bench r64, turns 55-65,
// German). Bjark lay at 0 HP; the GM called stabilize with Kael, the AI
// companion, as healer and method "kit"; Kael had no kit, and the refusal
// said "Ask the player whether to try it". The narrator then had Kael hold a
// rag ready and ask the unconscious Bjark, for nine turns, whether to
// stabilize him; nobody did, and out of a fight no game time passed, so no
// death save rolled either. Now:
//   - a refusal that says to ask the player, for a character the GM plays,
//     says the GM decides (stabilize: call it again now without a method);
//   - out of a fight, a party member dying with an AI companion at hand is
//     told to the narrator plainly, in place of the talk-turn note: the
//     companion tends them now, by the tools, and the dying cannot speak.
// SRD 5.1: a Healer's Kit stabilizes without the check; without one it is a
// DC 10 Wisdom (Medicine) check; the unconscious "can't move or speak".
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-dying-ai-healer");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false } });
const { patchSheet, getSheetById, setCompanionCommander } = await import("../src/lib/db/sheets.ts");
const { aiActorAsk } = await import("../src/lib/dm/ai-actor-ask.ts");
const { dyingCue } = await import("../src/lib/dm/dying-cue-logic.ts");
const { TALK_ONLY_CUE } = await import("../src/lib/dm/dialogue-turn-logic.ts");
const { spokenLine } = await import("../src/lib/dm/speech.ts");

const bjark = world.addHero({ name: "Bjark", class: "fighter", level: 3, gender: "Male" });
const mira = world.addHero({ name: "Mira", class: "fighter", level: 3, gender: "Female" });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Female", level: 3, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);
const kael = world.sheets().find((sheet) => sheet.name === "Kael");
// No kit on anyone: the bench's Kael carried none.
for (const sheet of world.sheets()) {
  patchSheet(sheet.id, { equipment: sheet.equipment.filter((item) => !/healer/i.test(item.name)) });
}
const dying = () => patchSheet(bjark.id, { currentHp: 0, deathSaves: { successes: 0, failures: 0, stable: false, dead: false } });

await test("an AI companion without a kit is told to make the check now, never to ask the player", async () => {
  dying();
  const kit = await world.invoke("stabilize", { characterId: bjark.id, healerId: kael.id, method: "kit" });
  assert.notEqual(kit.ok, true);
  assert.match(kit.error, /Kael carries no healer's kit with a use left/);
  assert.match(kit.error, /Kael is yours to play: no player answers for them, so call stabilize again now without a method/);
  assert.doesNotMatch(kit.error, /Ask the player/i);
  const spell = await world.invoke("stabilize", { characterId: bjark.id, healerId: kael.id, method: "spell" });
  assert.match(spell.error, /does not know Spare the Dying/);
  assert.doesNotMatch(spell.error, /Ask the player/i);
  // And the check it points to goes through.
  world.dice(15);
  const check = await world.invoke("stabilize", { characterId: bjark.id, healerId: kael.id });
  world.clearDice();
  assert.equal(check.ok, true, check.error);
  assert.equal(getSheetById(bjark.id).deathSaves.stable, true);
});

await test("a player's hero as healer still has their player asked", async () => {
  dying();
  const kit = await world.invoke("stabilize", { characterId: bjark.id, healerId: mira.id, method: "kit" });
  assert.match(kit.error, /Ask the player whether to try it/);
  // A companion a player commands is theirs too.
  setCompanionCommander(kael.id, world.owner.id);
  const commanded = await world.invoke("stabilize", { characterId: bjark.id, healerId: kael.id, method: "kit" });
  assert.match(commanded.error, /Ask the player whether to try it/);
  setCompanionCommander(kael.id, null);
});

await test("any other refusal that says to ask the player says the GM decides when the GM plays the one it is about", async () => {
  const heavy = await world.invoke("grant_item", { characterId: kael.id, item: "Plate Armor", qty: 6, reason: "the test asks" });
  assert.notEqual(heavy.ok, true);
  assert.match(heavy.error, /Ask the player which\./, "the refusal is as it was");
  assert.match(heavy.error, /Kael is yours to play: no player answers for them\. Where this says to ask the player, decide it yourself as Kael would and call again now; never ask the table\./);
  const hers = await world.invoke("grant_item", { characterId: mira.id, item: "Plate Armor", qty: 6, reason: "the test asks" });
  assert.match(hers.error, /Ask the player which\./);
  assert.doesNotMatch(hers.error, /yours to play/, "a player's hero keeps the ask");
  // The note reads who acts before who is acted on.
  const sheetsById = new Map([[kael.id, { ...kael, commandedBy: null }], [mira.id, getSheetById(mira.id)]]);
  const asked = { error: "Mira has no kit. Ask the player whether to try it.", retry: true };
  assert.match(aiActorAsk(world.campaign(), asked, JSON.stringify({ characterId: mira.id, healerId: kael.id }), sheetsById).error, /Kael is yours to play/);
  assert.deepEqual(aiActorAsk(world.campaign(), asked, JSON.stringify({ characterId: mira.id }), sheetsById), asked);
  assert.deepEqual(aiActorAsk(world.campaign(), { error: "No such item.", retry: true }, JSON.stringify({ characterId: kael.id }), sheetsById), { error: "No such item.", retry: true });
  assert.deepEqual(aiActorAsk(world.campaign(), { ok: true }, "{}", sheetsById), { ok: true });
  // By name, as the tools find a character; and stabilize's characterId is
  // the dying one, never the doer (review of 6963ae6f1).
  assert.match(aiActorAsk(world.campaign(), asked, JSON.stringify({ characterId: "Mira", healerId: "Kael" }), sheetsById).error, /Kael is yours to play/);
  assert.deepEqual(aiActorAsk(world.campaign(), asked, JSON.stringify({ characterId: kael.id }), sheetsById, "stabilize"), asked, "stabilize with no healer names no doer");
  assert.match(aiActorAsk(world.campaign(), asked, JSON.stringify({ characterId: kael.id }), sheetsById, "grant_item").error, /Kael is yours to play/);
});

await test("the dying cue names who is dying and who tends them by sheet id, and is empty with nobody to help", () => {
  const cue = dyingCue([{ name: "Bjark", hero: true }], [{ name: "Kael", id: "sheet-kael" }]);
  assert.match(cue, /^\[This turn\] Bjark is at 0 HP, unconscious and dying/);
  assert.match(cue, /cannot move or speak/);
  assert.match(cue, /Bjark's player's words are not said aloud in the story/);
  assert.match(cue, /Kael \(yours to play\) is at hand: before anything else, have Kael tend Bjark now with stabilize \(healerId sheet-kael\)/);
  assert.match(cue, /Never ask the dying whether to/);
  const two = dyingCue([{ name: "Bjark", hero: true }, { name: "Mira", hero: true }], [{ name: "Kael", id: "k1" }, { name: "Sable", id: "s1" }]);
  assert.match(two, /Bjark and Mira are at 0 HP[\s\S]*Bjark and Mira's players' words[\s\S]*Kael and Sable \(yours to play\) are at hand: before anything else, have one of them tend[\s\S]*healerId Kael: k1, Sable: s1/);
  // Review of 6963ae6f1, LOW 5: a dying companion has no player.
  assert.doesNotMatch(dyingCue([{ name: "Kael", hero: false }], [{ name: "Sable", id: "s1" }]), /player's words/);
  // MEDIUM 1 and 2: who only talks keeps that, and a declared deed comes first.
  assert.match(dyingCue([{ name: "Kael", hero: false }], [{ name: "Sable", id: "s1" }], { talkers: ["Bjark"] }), /Bjark only says what their player wrote; no player's character acts unless its player wrote it\./);
  assert.match(dyingCue([{ name: "Kael", hero: false }], [{ name: "Sable", id: "s1" }], { acted: true }), /before anything else, unless a player's character tends them this turn, have Sable tend/);
  assert.equal(dyingCue([], [{ name: "Kael", id: "k" }]), "");
  assert.equal(dyingCue([{ name: "Bjark", hero: true }], []), "");
});

await test("out of a fight, a talk turn beside a dying hero tells the narrator to have the AI companion tend them", async () => {
  dying();
  const model = await fakeModel();
  model.pointAt(world);
  const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: true };
  model.words([TALK]);
  model.claims([]);
  model.script([reply({ text: "Kael kniet neben Bjark nieder." })]);
  const before = model.requests.length;
  await model.turn(world, spokenLine("Vielleicht trinke ich den Trank einfach. Was meinst du?"), bjark.id, bjark.userId);
  const prompt = model.requests[before].messages.map((message) => String(message.content ?? "")).join("\n");
  assert.match(prompt, /\[This turn\] Bjark is at 0 HP, unconscious and dying/);
  assert.match(prompt, /have Kael tend Bjark now with stabilize/);
  assert.ok(!prompt.includes(TALK_ONLY_CUE), "the talk-turn note, which has the companions only talk, is not given beside it");
  // Commanded by a player, Kael is theirs: nothing is cued for the GM.
  setCompanionCommander(kael.id, world.owner.id);
  model.words([TALK]);
  model.claims([]);
  model.script([reply({ text: "Der Wind dreht." })]);
  const next = model.requests.length;
  await model.turn(world, spokenLine("Was meinst du?"), bjark.id, bjark.userId);
  const commanded = model.requests[next].messages.map((message) => String(message.content ?? "")).join("\n");
  assert.doesNotMatch(commanded, /unconscious and dying: they cannot/);
  setCompanionCommander(kael.id, null);
  model.close();
});

// Review of 6963ae6f1. From here a second AI companion, Sable, rides along.
const promptOf = (request) => request.messages.map((message) => String(message.content ?? "")).join("\n");
const TALKS = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: true };
const ACTS = { acts: true, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: false };

await test("an awake hero who only talks beside a dying companion is told to only say what their player wrote", async () => {
  const added = await world.invoke("add_companion", { name: "Sable", class: "cleric", race: "human", gender: "Female", level: 3, personality: "Calm.", kind: "party" });
  assert.equal(added.ok, true, added.error);
  const sable = world.sheets().find((sheet) => sheet.name === "Sable");
  patchSheet(bjark.id, { currentHp: 20, deathSaves: null });
  patchSheet(kael.id, { currentHp: 0, deathSaves: { successes: 0, failures: 0, stable: false, dead: false } });
  const model = await fakeModel();
  model.pointAt(world);
  model.words([TALKS]);
  model.claims([]);
  model.script([reply({ text: "Sable kniet neben Kael nieder." })]);
  const before = model.requests.length;
  await model.turn(world, spokenLine("Kael! Halt durch, hörst du?"), bjark.id, bjark.userId);
  const prompt = promptOf(model.requests[before]);
  assert.match(prompt, /\[This turn\] Kael is at 0 HP, unconscious and dying/);
  assert.match(prompt, new RegExp(`have Sable tend Kael now with stabilize \\(healerId ${sable.id}\\)`));
  assert.match(prompt, /Bjark only says what their player wrote; no player's character acts unless its player wrote it\./);
  assert.doesNotMatch(prompt, /Kael's player's words/, "a companion has no player");
  model.close();
});

await test("a deed a player declares for the dying one gets no cue to have the companion tend them first", async () => {
  patchSheet(kael.id, { currentHp: 0, deathSaves: { successes: 0, failures: 0, stable: false, dead: false } });
  const model = await fakeModel();
  model.pointAt(world);
  model.words([ACTS]);
  model.claims([]);
  model.script([reply({ text: "Bjark kniet neben Kael." })]);
  const before = model.requests.length;
  await model.turn(world, "Ich lege Kael meinen Verband an.", bjark.id, bjark.userId);
  assert.doesNotMatch(promptOf(model.requests[before]), /unconscious and dying: they cannot/);
  model.close();
});

await test("a companion who cannot act tends nobody", async () => {
  patchSheet(kael.id, { currentHp: 0, deathSaves: { successes: 0, failures: 0, stable: false, dead: false } });
  const sable = world.sheets().find((sheet) => sheet.name === "Sable");
  for (const condition of ["unconscious", "paralyzed", "stunned", "petrified", "incapacitated"]) {
    patchSheet(sable.id, { conditions: [condition] });
    const model = await fakeModel();
    model.pointAt(world);
    model.words([TALKS]);
    model.claims([]);
    model.script([reply({ text: "Stille." })]);
    const before = model.requests.length;
    await model.turn(world, spokenLine("Was nun?"), bjark.id, bjark.userId);
    assert.doesNotMatch(promptOf(model.requests[before]), /unconscious and dying: they cannot/, condition);
    model.close();
  }
  patchSheet(sable.id, { conditions: [] });
});

world.close();
finish();
