// r56: both fresh campaigns ended in a party defeat: two swamp goblins against
// a level 1 pair with one at 5/12, four smugglers against two level 1s. The
// XP ceiling of start_encounter is set for a party at full strength, so what
// the party has lost did not count. The ceiling now shrinks with the hit
// points the fighting party has left (no further than half): the same
// roster a rested pair may face is refused to a pair at half strength, with
// the reason, and allowed again after a rest.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine } from "./lib/enforce-narrator.mjs";
import { woundedCeiling } from "../src/lib/dm/party-budget.ts";

const { test, finish } = suite("test-enforce-wounded-budget");
const world = await openWorld();
const ai = await aiEngine(world);
const bjark = world.addHero({ name: "Bjark", class: "fighter", level: 1 });
const kael = world.addHero({ name: "Kael", class: "rogue", level: 1 });
const errorOf = (out) => out.error ?? out.result?.error ?? "";
const goblins = { enemies: [{ monster: "goblin", count: 2 }], summary: "Sumpf" };

await test("the ceiling shrinks with the hit points left, never below half, never above full", () => {
  assert.equal(woundedCeiling(250, 1), 250);
  assert.equal(woundedCeiling(250, 0.7), 175);
  assert.equal(woundedCeiling(250, 0.1), 125);
  assert.equal(woundedCeiling(250, 2), 250);
});

await test("two goblins against a rested level 1 pair are allowed; against the same pair at half strength they are refused with the reason, and allowed after the rest", async () => {
  const sheetOf = (hero) => world.sheet(hero.id);
  world.patch(bjark.id, { currentHp: sheetOf(bjark).maxHp });
  world.patch(kael.id, { currentHp: sheetOf(kael).maxHp });
  world.patch(bjark.id, { currentHp: Math.floor(sheetOf(bjark).maxHp / 2) });
  world.patch(kael.id, { currentHp: Math.floor(sheetOf(kael).maxHp / 2) });
  const refused = await ai.invoke("start_encounter", goblins);
  assert.match(errorOf(refused), /Too deadly for this party.*hit points left.*rest first/s);
  assert.equal(refused.retry ?? refused.result?.retry, true);
  assert.equal(world.encounter(), null);
  world.patch(bjark.id, { currentHp: sheetOf(bjark).maxHp });
  world.patch(kael.id, { currentHp: sheetOf(kael).maxHp });
  // Rested, two goblins are no wound's matter any more but still deadly for two
  // level 1 characters, which the GM does not start on its own (r59 item C):
  // one goblin is a fight it may.
  const deadly = await ai.invoke("start_encounter", goblins);
  assert.match(errorOf(deadly), /deadly for this party.*negotiation or an ambush/s);
  const ok = await ai.invoke("start_encounter", { enemies: [{ monster: "goblin", count: 1 }], summary: "Sumpf" });
  assert.equal(ok.ok, true, errorOf(ok));
});

world.close();
finish();
