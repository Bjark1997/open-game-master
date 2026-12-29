// The weapon the player named is the weapon the attack swings (r55 #162: "Ich
// greife den nächsten Gegner mit meinem Langschwert an" was made with a thrown
// handaxe and told as a Streitaxt). pc_attack with another weapon the sheet
// carries is refused with the weapons the player named, in every table
// language: the sheet's weapons are known by their names in the table's
// language and in English. Allowed when unsure: nothing named, the weapon the
// player named, an unarmed strike, a weapon no sheet carries (the attack's own
// refusal says so), or a character the AI plays.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-weapon-named");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false } });
const ai = await aiEngine(world);
const { contentName } = await import("../src/lib/content/names.ts");
const { updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const hero = world.addHero({
  name: "Bjark", class: "fighter", level: 3, maxHp: 30,
  equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }, { name: "Handaxe", qty: 2 }],
});
const errorOf = (out) => out.error ?? out.result?.error ?? "";
const LOCALES = { german: "de", french: "fr", spanish: "es", italian: "it", russian: "ru", english: "en" };
const swing = (weapon) => ai.invoke("pc_attack", { characterId: hero.id, targetEnemyId: "none", weapon });

for (const [language, locale] of Object.entries(LOCALES)) {
  await test(`${language}: the weapon the player wrote is the one swung`, async () => {
    updateGameSettings(world.campaignId, { tableLanguage: language });
    const sword = contentName("items", "Longsword", locale);
    world.say("dm", "Ein Goblin springt aus dem Gebüsch.");
    world.say("player", `Ich greife den nächsten Gegner mit meinem ${sword} an und beende meinen Zug.`, hero);
    ai.fresh();
    const wrong = await swing("Handaxe");
    assert.match(errorOf(wrong), /player named Longsword/, `${language}: ${JSON.stringify(wrong)}`);
    assert.match(errorOf(wrong), /Their weapons: Longsword, Handaxe/);
    assert.equal(wrong.retry ?? wrong.result?.retry, true);
    // The weapon named, in either name, is not refused for the weapon.
    for (const ok of [sword, "Longsword", "unarmed strike"]) {
      assert.doesNotMatch(errorOf(await swing(ok)), /player named/, `${language}: ${ok}`);
    }
  });
}

await test("nothing named, a weapon the player also named, and a card are not held", async () => {
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  world.say("dm", "Ein Goblin springt aus dem Gebüsch.");
  world.say("player", "Ich greife ihn an.", hero);
  ai.fresh();
  assert.doesNotMatch(errorOf(await swing("Handaxe")), /player named/);
  world.say("dm", "Ein Goblin springt aus dem Gebüsch.");
  world.say("player", "Ich werfe die Handaxt oder ziehe das Langschwert.", hero);
  ai.fresh();
  assert.doesNotMatch(errorOf(await swing("Handaxe")), /player named/);
});

world.close();
finish();
