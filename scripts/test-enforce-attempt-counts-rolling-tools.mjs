// "Your narration tells Bjark's attempt with no check this turn" is sent only
// for an attempt nothing rolled (issue 1226). r54: damage_object had rolled
// Bjark's attack against the gate (9 vs AC 15), and the engine still posted
// that note and sent the model to request_roll athletics, because the guard
// counted only request_roll and group_check as a check. Whatever tool rolled
// for the character (the rolls the turn recorded) decides the attempt.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { call, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-attempt-counts-rolling-tools");
const world = await openWorld({ gameSettings: { ttsEnabled: false, narrationGuard: true, tableLanguage: "german" } });
const { listRecentRolls } = await import("../src/lib/db/rolls.ts");
const bjark = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const model = await fakeModel();
model.pointAt(world);
const rolled = () => listRecentRolls(world.campaignId, 500).length;
const settled = (quote) => ({ kind: "settled", actor: bjark.id, skill: "athletics", quote });
const blow = (name) => call("damage_object", { characterId: bjark.id, weapon: "Longsword", material: "wood", size: "large", name, reason: "aufbrechen" });
const told = (quote) => `Die Balken des Tores knarren, und ${quote}. Staub rieselt von der Decke.`;

await test("a blow rolled by damage_object is the check of the attempt: the narration that tells it is not sent back", async () => {
  const quote = "Bjarks Klinge fährt tief in das Holz des Tores";
  model.script([reply({ calls: [blow("Tor eins")] }), reply({ text: told(quote) })]);
  model.claims([[settled(quote)]]);
  world.dice(15, 6);
  const before = rolled();
  const dm = await model.turn(world, "Ich schlage mit dem Schwert auf das Tor ein.", bjark.id, bjark.userId);
  assert.ok(rolled() > before, "damage_object rolled nothing");
  assert.equal(model.served(), 2, `the attempt a blow decided was sent back: ${model.requests.at(-1)?.messages.map((entry) => String(entry.content)).find((text) => text.includes("no check this turn"))}`);
  assert.ok(dm?.content.includes(quote));
});

await test("an attempt nothing rolled is still sent back to the dice", async () => {
  const quote = "Bjark zwängt das Tor allein mit der Schulter auf";
  model.script([reply({ text: told(quote) }), reply({ calls: [call("request_roll", { kind: "skill_check", skill: "athletics", characterId: bjark.id, difficulty: "hard", reason: "das Tor" })] }), reply({ text: "Das Tor hält." })]);
  model.claims([[settled(quote)]]);
  world.dice(12);
  await model.turn(world, "Ich werfe mich gegen das Tor.", bjark.id, bjark.userId);
  assert.ok(model.requests[1].messages.some((entry) => /with no check this turn/.test(String(entry.content))), "no send-back to the dice");
});

model.close();
world.close();
finish();
