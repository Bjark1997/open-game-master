// r70 turns 23 and 34: the model copied an earlier narration, was sent back,
// copied it again, and the table read "Die SL hatte keine Antwort darauf":
// untrue, it had answered, with nothing new. A turn that ends on a repeat now
// says so; a turn where nothing came keeps the old line.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { call as callRoute } from "./lib/enforce-campaign.mjs";
import { fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-repeat-line");
const world = await openWorld({ gameSettings: { ttsEnabled: false, dicePolicy: "real_allowed", waitForTable: false, tableLanguage: "german" } });
const model = await fakeModel();
model.pointAt(world);
const { listRecentMessages } = await import("../src/lib/db/messages.ts");
const bran = world.addHero({ name: "Bran", class: "wizard", level: 3, maxHp: 20 });
const actions = await world.route("campaigns/[campaignId]/actions");
const narrations = () => listRecentMessages(world.campaignId, 60).filter((message) => message.authorType === "dm");
async function post(content) {
  const answered = await callRoute(actions, "POST", { content, characterId: bran.id }, { campaignId: world.campaignId });
  assert.ok(answered.status === 200 || answered.status === 202, `${answered.status}`);
  await settleQueue(world.campaignId);
}
const PASSAGE = "Die Gassen des Dorfes liegen verlassen da. Kein Fenster ist erleuchtet, kein Mensch zeigt sich, nur der Wind treibt Staub über das Pflaster.";

await test("a reply copied twice ends on the line that says the GM repeated itself", async () => {
  world.signIn({ id: bran.userId });
  model.claims([]);
  model.script([reply({ text: PASSAGE })]);
  await post("Ich sehe mich im Dorf um.");
  model.script(Array.from({ length: 8 }, () => reply({ text: PASSAGE })));
  await post("Ich gehe zum Brunnen und schöpfe Wasser.");
  const last = narrations().at(-1)?.content ?? "";
  assert.match(last, /wiederholt/, `the table read: ${last}`);
  assert.doesNotMatch(last, /keine Antwort/);
  // The dropped copy is never stored as this turn's telling: it stays out of
  // the log, so nothing it said can reach the table or move the game.
  assert.equal(narrations().filter((message) => message.content.includes("Pflaster")).length, 1, "only the first telling is in the log");
});

await test("a turn the model answered with nothing at all keeps the old line", async () => {
  model.script(Array.from({ length: 8 }, () => reply({ text: "" })));
  await post("Ich gehe zum Wirtshaus und bestelle ein Bier.");
  const last = narrations().at(-1)?.content ?? "";
  assert.doesNotMatch(last, /wiederholt/, `the table read: ${last}`);
});

model.close();
world.close();
finish();
