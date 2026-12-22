// A player's own words declare an attack while no fight runs, and the reply
// only tells it (play test 2026-12-22, K4#20, Qwen3.6-35B: "Ich laufe zum
// Goblin, greife ihn an" was answered with the distance in prose and no call).
// Nothing resolved: no encounter, no blow, and the turn ended. The turn sends
// the narrator back once, while a call is left and the turn is young, to
// start the encounter and resolve the attack; a reply that stays prose, a line
// that only asks or only speaks, and a fight already running send nothing.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { call, fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-declared-attack-starts-fight");
const world = await openWorld({ gameSettings: { ttsEnabled: false } });
const model = await fakeModel();
model.pointAt(world);

const bran = world.addHero({ name: "Bran", class: "fighter", level: 3, maxHp: 40 });
const PROSE = "Bran sets off across the courtyard; the goblin by the fire is still about sixty feet away.";
const sentBack = (requests) => requests.filter((request) => request.messages.some((entry) => entry.role === "user" && String(entry.content).includes("declared an attack")));

async function turn(line, entries) {
  model.script(entries);
  const before = model.requests.length;
  await model.turn(world, line, bran.id, bran.userId);
  await settleQueue(world.campaignId);
  return model.requests.slice(before);
}

await test("A declared attack answered with prose alone sends the narrator back once to start the encounter", async () => {
  const asked = await turn("I run to the goblin and attack it.", [
    reply({ text: PROSE }),
    reply({ calls: [call("start_encounter", { enemies: [{ monster: "goblin", count: 1 }], summary: "A goblin by the fire" })] }),
    reply({ text: "The goblin snarls and leaps up as Bran closes in." }),
  ]);
  assert.ok(asked.some((request) => request.messages.some((entry) => entry.role === "user" && String(entry.content).includes("declared an attack"))), "the narrator was not sent back");
  assert.ok(world.encounter(), "no encounter was started");
  await world.invoke("end_encounter", { outcome: "victory" });
});

await test("A reply that stays prose after the send-back is not sent back twice", async () => {
  const asked = await turn("I charge the goblin and strike it down.", [reply({ text: PROSE }), reply({ text: PROSE }), reply({ text: PROSE })]);
  const sends = asked.flatMap((request) => request.messages.filter((entry) => entry.role === "user" && String(entry.content).includes("declared an attack")));
  assert.ok(sends.length >= 1, "never sent back");
  assert.equal(new Set(sends.map((entry) => entry.content)).size, 1);
  assert.equal(sentBack(asked).length, asked.length - 1, "only the replies after the send-back carry it, and it is sent once");
  assert.equal(world.encounter(), null);
});

await test("A line that only asks, or only talks, sends nothing", async () => {
  assert.equal(sentBack(await turn("Can I attack the goblin from here?", [reply({ text: "It is about sixty feet away." })])).length, 0);
  assert.equal(sentBack(await turn("I walk to the well and drink some water.", [reply({ text: "The water is cold and sweet." })])).length, 0);
});

await test("A fight already running sends nothing", async () => {
  await world.invoke("start_encounter", { enemies: [{ monster: "goblin", count: 1 }], summary: "A goblin" });
  assert.equal(sentBack(await turn("I attack the goblin.", [reply({ text: "Bran swings." })])).length, 0);
  await world.invoke("end_encounter", { outcome: "victory" });
});

await finish();
