// A player who asks the same thing again is answered the same way (r54 #95: a
// dead town, the same question four times). The repeat guard is for a model
// that ignores a NEW line; when the players' line is near the one that made
// the earlier narration, the same answer stands and nothing is sent back.
// When the guard did send a reply back and the model had nothing new, the
// reply held back is what the table reads, never "The GM had no answer".
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { call as callRoute } from "./lib/enforce-campaign.mjs";
import { fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-asked-again");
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
const sent = (request) => request.messages.map((message) => String(message.content ?? ""));

const EMPTY = "Die Gassen des Dorfes liegen verlassen da. Kein Fenster ist erleuchtet, kein Mensch zeigt sich, nur der Wind treibt Staub über das Pflaster.";

await test("the same question asked again is answered with the same telling, with no send-back", async () => {
  world.signIn({ id: bran.userId });
  model.claims([]);
  model.script([reply({ text: EMPTY })]);
  await post("Ist hier irgendjemand, der uns helfen kann?");
  model.script([reply({ text: EMPTY })]);
  await post("Ist hier irgendjemand, der uns helfen kann?");
  assert.equal(model.served(), 1, "the repeated answer was sent back");
  assert.equal(narrations().at(-1)?.content, EMPTY);
  // A reworded ask with one more word still counts as the same ask.
  model.script([reply({ text: EMPTY })]);
  await post("Ist hier irgendjemand, der uns bitte helfen kann?");
  assert.equal(model.served(), 1);
  assert.equal(narrations().at(-1)?.content, EMPTY);
});

await test("a reply the reader took wholly for asides, told to the player in du-form, stands instead of 'The GM had no answer'", async () => {
  world.signIn({ id: bran.userId });
  const DU = "Du stehst auf dem leeren Marktplatz, und dein Atem steht in der kalten Luft. Du hörst nichts als das Knarren eines Fensterladens.";
  model.script([reply({ text: DU }), reply({ text: DU }), reply({ text: DU }), reply({ text: DU }), reply({ text: DU }), reply({ text: DU })]);
  model.claims(Array.from({ length: 12 }, () => ({ for: "Du stehst", claims: [{ kind: "aside", quote: "Du stehst auf dem leeren Marktplatz, und dein Atem steht in der kalten Luft." }, { kind: "aside", quote: "Du hörst nichts als das Knarren eines Fensterladens." }] })));
  await post("Ich schaue mich auf dem Marktplatz nach Spuren um.");
  const last = narrations().at(-1)?.content ?? "";
  assert.match(last, /Marktplatz/, `the table read: ${last}`);
  assert.doesNotMatch(last, /keine Antwort/);
});

model.close();
world.close();
finish();
