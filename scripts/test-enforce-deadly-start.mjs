// r57 Lauf 3/4: start_encounter said "difficulty: deadly for this party" and
// "This fight can kill characters", and the engine started it anyway, in a
// fresh level 1 campaign: both ended in a party defeat (four bandits against
// two level 1 heroes). The GM never starts a deadly fight on its own: the
// call is refused with the way out, unless the players' own lines declare the
// attack (the one reading's attacks flag), the foes spring it (ambush
// "enemies"), a prepared fight of the story starts, the table chose the
// deadly difficulty, or a person at the console starts it.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-deadly-start");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const { insertCampaignMessage } = await import("../src/lib/db/messages.ts");
const { allocateSeq, updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const bjark = world.addHero({ name: "Bjark", class: "fighter", level: 1 });
world.addHero({ name: "Kael", class: "rogue", level: 1 });
const errorOf = (out) => out.error ?? out.result?.error ?? "";
const bandits = { enemies: [{ monster: "bandit", count: 4 }], summary: "Schmuggler" };
const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: true, asks: false };
// The players act but declare no attack (they walk up to the men).
const WALK = { ...TALK, acts: true, moves: true, speaks: false };
const ATTACK = { ...TALK, acts: true, attacks: true, speaks: false };
const line = (language, content, reading) => {
  updateGameSettings(world.campaignId, { tableLanguage: language });
  world.say("dm", "Vier Männer lehnen am Schuppen.");
  insertCampaignMessage({ campaignId: world.campaignId, seq: allocateSeq(world.campaignId), authorType: "player", userId: bjark.userId, characterId: bjark.id, content });
  model.words(reading ? [reading] : []);
  ai.fresh();
};
const end = async () => assert.equal((await world.invoke("end_encounter", { outcome: "truce" })).ok, true);

await test("a deadly roster is refused to the GM with the way out, and no fight starts", async () => {
  line("german", "Wir gehen näher heran.", WALK);
  const out = await ai.invoke("start_encounter", bandits);
  assert.match(errorOf(out), /deadly/i);
  assert.match(errorOf(out), /negotiation or an ambush/);
  assert.equal(out.retry ?? out.result?.retry, true);
  assert.equal(world.encounter(), null);
});

const ATTACKS = {
  german: "Ich greife die Schmuggler an.",
  french: "J'attaque les contrebandiers.",
  spanish: "Ataco a los contrabandistas.",
  italian: "Attacco i contrabbandieri.",
  russian: "Я атакую контрабандистов.",
  english: "I attack the smugglers.",
};
for (const [language, said] of Object.entries(ATTACKS)) {
  await test(`${language}: the players' own declared attack starts the deadly fight`, async () => {
    line(language, said, ATTACK);
    const out = await ai.invoke("start_encounter", bandits);
    assert.equal(out.ok ?? out.result?.ok, true, errorOf(out));
    await end();
  });
}

await test("a fight the foes spring, the table's deadly difficulty and a person at the console still start it", async () => {
  line("german", "Wir gehen näher heran.", WALK);
  const sprung = await ai.invoke("start_encounter", { ...bandits, ambush: "enemies" });
  assert.equal(sprung.ok ?? sprung.result?.ok, true, errorOf(sprung));
  await end();
  const human = await world.invoke("start_encounter", bandits);
  assert.equal(human.ok, true, human.error);
  await end();
});

await test("only a table that chose the deadly difficulty lets the GM start a deadly fight itself", async () => {
  const { gmMayNotStart } = await import("../src/lib/dm/party-budget.ts");
  assert.equal(gmMayNotStart("normal", "deadly"), true);
  assert.equal(gmMayNotStart("easy", "beyond_deadly"), true);
  assert.equal(gmMayNotStart("hard", "deadly"), true);
  assert.equal(gmMayNotStart("deadly", "deadly"), false);
  assert.equal(gmMayNotStart("normal", "hard"), false);
  assert.equal(gmMayNotStart("normal", "medium"), false);
});

await test("a hard fight is still the GM's to start", async () => {
  line("german", "Wir gehen näher heran.", WALK);
  const out = await ai.invoke("start_encounter", { enemies: [{ monster: "goblin", count: 1 }], summary: "Sumpf" });
  assert.equal(out.ok ?? out.result?.ok, true, errorOf(out));
  await end();
});

model.close();
world.close();
finish();
