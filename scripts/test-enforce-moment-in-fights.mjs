// DM_MOMENT_AFTER_HISTORY=fight sends the turn-to-turn state after the
// transcript only while a fight runs (play test 2026-12-19, Qwen3.6-35B on a
// 64K llama-server).
//
// The state sits before the transcript by default, and a fight changes it
// with every blow: the enemies' hit points, the open hits a reaction may
// answer. llama-server keeps a hybrid model's cache only where a message
// starts, so each combat turn read the fight's whole history again, 11K to
// 12K tokens and 24 to 28 seconds of a turn that should take under a minute.
// With the state after the transcript, a blow between two turns leaves the
// history as the narrator read it, and outside a fight the state keeps its
// place, where the model asks for the rolls it should.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-moment-in-fights");
const world = await openWorld({ gameSettings: { ttsEnabled: false } });
const model = await fakeModel();
model.pointAt(world);
const { THIS_MOMENT_HEADING } = await import("../src/lib/prompt-boundary.ts");

const bran = world.addHero({ name: "Bran", class: "fighter", level: 3, maxHp: 40 });
const firsts = [];
const text = (entry) => (typeof entry.content === "string" ? entry.content : JSON.stringify(entry.content));

async function turn(line, narration) {
  model.claims([]);
  model.script([reply({ text: narration })]);
  await model.turn(world, line, bran.id, bran.userId);
  await settleQueue(world.campaignId);
  firsts.push(model.requests[0].messages.map((entry) => `${entry.role}:${text(entry)}`));
}

// The index of the first message the newer prompt does not share with the
// older one: what a narrator that keeps the prompt's start reads again.
function firstChanged(older, newer) {
  let index = 0;
  while (index < older.length && older[index] === newer[index]) index += 1;
  return index;
}
const momentAt = (messages) => messages.findIndex((entry) => entry.includes(THIS_MOMENT_HEADING));
const historyAt = (messages, words) => messages.findIndex((entry) => entry.startsWith("assistant:") && entry.includes(words));

await test("Outside a fight the state keeps its place before the transcript", async () => {
  process.env.DM_MOMENT_AFTER_HISTORY = "fight";
  await turn("I look around the cave.", "Bran sees damp walls and a narrow passage to the north.");
  await turn("I walk north.", "The passage narrows; water drips somewhere ahead.");
  const prompt = firsts.at(-1);
  assert.ok(momentAt(prompt) >= 0, "the prompt carries the state");
  assert.ok(momentAt(prompt) < historyAt(prompt, "damp walls"), "the state rides before the transcript");
});

await test("In a fight a blow between turns leaves the history as it was read", async () => {
  await world.beginFight([{ monster: "goblin", count: 2 }], { heroFaces: { [bran.id]: 20 } });
  await turn("I raise my shield and wait.", "Bran sets his shield; the goblins hiss and circle.");
  await world.hitBy(bran.id, { enemyId: world.enemies()[0]?.id ?? null, total: 18, raw: 5 });
  await turn("I shout at them to back off.", "The goblins flinch at the shout but hold their ground.");
  const [older, newer] = firsts.slice(-2);
  assert.ok(momentAt(newer) > historyAt(newer, "sets his shield"), "the state rides after the transcript");
  assert.ok(firstChanged(older, newer) >= historyAt(newer, "sets his shield"), "the history before the newest reply is read once");
});

await test("Unset, the blow changes the state before the transcript and the history is read again", async () => {
  delete process.env.DM_MOMENT_AFTER_HISTORY;
  await world.hitBy(bran.id, { enemyId: world.enemies()[0]?.id ?? null, total: 18, raw: 4 });
  await turn("I step back toward the passage.", "Bran gives ground; the goblins press after him.");
  await world.hitBy(bran.id, { enemyId: world.enemies()[0]?.id ?? null, total: 18, raw: 3 });
  await turn("I hold the line.", "Bran plants his feet as the goblins come on again.");
  const [older, newer] = firsts.slice(-2);
  assert.ok(momentAt(newer) < historyAt(newer, "sets his shield"), "the state keeps its place");
  assert.ok(firstChanged(older, newer) < historyAt(newer, "sets his shield"), "the whole history is read again");
});

finish();
world.close?.();
