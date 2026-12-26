// Play run 38, K1#24: "Ich zähle nach, wie viel Gold ich habe." right after a
// fight. The look gate refused roll_treasure, yet the GM called grant_item
// 'silbernes Amulett' for two heroes and it went through. A pure look or count
// hands out nothing; a question may still be answered with a gift, and a
// search finds things.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-gift-look");
const { onlyLooksNotAsks } = await import("../src/lib/dm/player-word-logic.ts");
const { readWords } = await import("../src/lib/dm/player-word-read.ts");
const lines = (...texts) => texts.map((content) => ({ content, card: null }));

await test("onlyLooksNotAsks: looks and counts yes, questions and deeds no.", () => {
  for (const line of ["I look at the hole.", "I count my gold."]) {
    assert.equal(onlyLooksNotAsks(lines(line), true), true, line);
  }
  for (const line of ["What is in the hole?", "I search the chest.", "I take the rope."]) {
    assert.equal(onlyLooksNotAsks(lines(line), true), false, line);
  }
  assert.equal(onlyLooksNotAsks(lines("Ich zähle nach."), false, true), true);
  assert.equal(onlyLooksNotAsks(lines("Was hast du für mich?"), false, false), false);
});

const model = await fakeModel();
const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: "german" } });
model.pointAt(world);
const ai = await aiEngine(world);
const sera = world.addHero({ name: "Sera", class: "rogue", level: 3, maxHp: 20 });
const kesh = world.addHero({ name: "Kesh", class: "fighter", level: 3, maxHp: 30 });
const has = (hero) => world.sheet(hero.id).equipment.some((item) => item.name === "silbernes Amulett");
const refusal = (out) => (out.ok === false ? String(out.error) : typeof out.result?.error === "string" ? out.result.error : null);
async function grant(line, words, hero = sera) {
  world.say("dm", "Der Kampf ist vorbei, der Gang liegt still.");
  world.say("player", line, sera);
  ai.fresh();
  model.words([words]);
  // The turn's own read of the players' words (turn.ts asks it as the reply is
  // written); the gate only uses a reading that is already kept and never asks
  // for one itself, so a grant_item turn adds no model call.
  await readWords(world.campaign(), line);
  return ai.invoke("grant_item", { characterId: hero.id, item: "silbernes Amulett", tags: [] });
}

await test("A count line: the amulet is refused for both heroes (retry) and no pack changes.", async () => {
  const words = { acts: false, holds: false, looks: true };
  const first = await grant("Ich zähle nach, wie viel Gold ich habe.", words);
  assert.match(refusal(first) ?? "", /only looked at something or counted/, JSON.stringify(first));
  assert.equal(first.retry, true, JSON.stringify(first));
  const second = await grant("Ich zähle nach, wie viel Gold ich habe.", words, kesh);
  assert.match(refusal(second) ?? "", /only looked at something or counted/, JSON.stringify(second));
  assert.equal(has(sera) || has(kesh), false, "an amulet appeared from a count");
});

await test("A question to someone stays free: the world may hand something over.", async () => {
  const out = await grant("Was hast du für mich?", { acts: false, holds: false, looks: false });
  assert.equal(refusal(out), null, JSON.stringify(out));
  assert.equal(has(sera), true);
});

await test("A search line: grant_item is allowed.", async () => {
  const out = await grant("Ich durchsuche die Truhe.", { acts: true, holds: false, looks: false }, kesh);
  assert.equal(refusal(out), null, JSON.stringify(out));
  assert.equal(has(kesh), true);
});

world.close();
await finish();
