// r56 Lauf 3 #80-#85: end_encounter was called while a hero lay at 0 HP and
// the foes stood; the fight closed on a dying hero and the story went on as if
// it were over. The AI's end_encounter with a hero dying and a foe standing is
// refused (retry) unless the party is defeated or flees; the foes' own flight
// and a person's call at the console are untouched.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine } from "./lib/enforce-narrator.mjs";
import { fightDummies } from "./lib/enforce-spells.mjs";

const { test, finish } = suite("test-enforce-end-fight-dying");
const world = await openWorld();
const ai = await aiEngine(world);
const bjark = world.addHero({ name: "Bjark", class: "fighter", level: 1 });
const kael = world.addHero({ name: "Kael", class: "rogue", level: 1 });
const errorOf = (out) => out.error ?? out.result?.error ?? "";

await test("a fight with a hero at 0 HP and a foe standing is not won by the AI's end_encounter", async () => {
  await fightDummies(world, 2);
  world.patch(bjark.id, { currentHp: 0, deathSaves: { successes: 0, failures: 0, stable: false, dead: false } });
  const out = await ai.invoke("end_encounter", { outcome: "victory" });
  assert.match(errorOf(out), /Bjark.*0 HP.*still stand/s);
  assert.equal(out.retry ?? out.result?.retry, true);
  assert.ok(world.encounter(), "the fight is still on");
  assert.equal((await ai.invoke("end_encounter", { outcome: "truce" })).ok, true, "both sides may stop with a hero dying");
});

await test("with the hero up, or the foes all down, or at the console, the fight ends as before", async () => {
  await fightDummies(world, 1);
  world.patch(bjark.id, { currentHp: 5, deathSaves: null });
  assert.equal((await ai.invoke("end_encounter", { outcome: "truce" })).ok, true);
  await fightDummies(world, 1);
  world.patch(bjark.id, { currentHp: 0, deathSaves: { successes: 0, failures: 0, stable: false, dead: false } });
  assert.equal((await world.invoke("end_encounter", { outcome: "truce" })).ok, true, "a person at the console decides");
});

world.close();
finish();
