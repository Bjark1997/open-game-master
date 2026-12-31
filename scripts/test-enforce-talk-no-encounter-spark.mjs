// Jan, r70: the world's "Something finds the party" note cut into a turn in
// which the player only talked, asked or looked, and a fight broke out of
// nowhere. That note now waits (it stays queued) while the player's lines only
// speak, ask or look; any deed, and every other spark, is as before.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-talk-no-encounter-spark");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, worldSimulation: true } });
const model = await fakeModel();
model.pointAt(world);
await aiEngine(world);
const { getWorldTickJson, setWorldTickJson } = await import("../src/lib/db/campaigns.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });

const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: true, asks: true };
const DO = { ...TALK, acts: true, speaks: false, asks: false };
const SPARKS = [
  { kind: "encounter", text: "Something finds the party: an encounter arrives on its own." },
  { kind: "surprise", text: "Work a small surprise into the next scene." },
];
const seen = (request, text) => request.messages.some((message) => String(message.content ?? "").includes(text));
let n = 0;
const turn = async (words, line) => {
  n += 1;
  setWorldTickJson(world.campaignId, JSON.stringify({ ...(getWorldTickJson(world.campaignId) ? JSON.parse(getWorldTickJson(world.campaignId)) : {}), sparks: SPARKS }));
  world.say("dm", `Zwei Wachen stehen vor dem Tor ${n}.`);
  model.script([reply({ text: `Die Wachen sehen auf ${"und warten ".repeat(n + 1)}.` })]);
  model.words(words);
  await model.turn(world, `${line} #${n}`, hero.id, hero.userId);
  return model.requests[0];
};

await test("a talking turn gets the surprise but not the encounter, which stays queued", async () => {
  const request = await turn([TALK], "Was haltet ihr davon, wenn wir die Wachen fragen?");
  assert.ok(!seen(request, "Something finds the party"));
  assert.ok(seen(request, "Work a small surprise"));
  assert.ok(JSON.parse(getWorldTickJson(world.campaignId)).sparks.some((spark) => spark.kind === "encounter"), "kept for later");
});

await test("a deed gets both, as before", async () => {
  const request = await turn([DO], "Ich gehe zum Tor und öffne es.");
  assert.ok(seen(request, "Something finds the party"));
  assert.ok(seen(request, "Work a small surprise"));
});

await test("in a running fight the encounter note waits too, and is still queued", async () => {
  await world.beginFight([{ monster: "goblin" }], { heroFaces: { [hero.id]: 18 } });
  const request = await turn([DO], "Ich greife den Goblin an.");
  assert.ok(!seen(request, "Something finds the party"));
  assert.ok(JSON.parse(getWorldTickJson(world.campaignId)).sparks.some((spark) => spark.kind === "encounter"), "kept for later");
});

model.close();
world.close();
finish();
