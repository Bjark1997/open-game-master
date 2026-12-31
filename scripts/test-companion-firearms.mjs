// A companion in a world without gunpowder does not carry a pistol: ODM's
// setting classes (witch hunter, plague doctor, ...) start with a pistol and
// rounds, which belong to worlds with firearms. In a fantasy world the kit
// turns them into a light crossbow and bolts, for a new companion and for one
// already saved with a pistol (the next fight settles it, once). A world
// with firearms, and the player's own hero, are left alone.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";

const { test, finish } = suite("test-companion-firearms");
const { genreHasFirearms, withoutFirearms } = await import("../src/lib/srd/kit-firearms.ts");

const names = (sheet) => sheet.equipment.map((item) => item.name);
const qty = (sheet, name) => sheet.equipment.find((item) => item.name === name)?.qty;

await test("which genres hold firearms", () => {
  for (const genre of ["high_fantasy", "dark_fantasy"]) assert.equal(genreHasFirearms(genre), false, genre);
  for (const genre of ["mystery", "horror", "cyberpunk", "steampunk", "post_apocalyptic", "custom"]) assert.equal(genreHasFirearms(genre), true, genre);
});

await test("a kit's firearm becomes a crossbow and its bullets bolts, only in a gunless world", () => {
  const kit = [{ name: "Longsword", qty: 1 }, { name: "Pistol", qty: 1 }, { name: "Bullets", qty: 20 }, { name: "Chain Shirt", qty: 1 }];
  const out = withoutFirearms(kit, "dark_fantasy");
  assert.deepEqual(out.map((i) => [i.name, i.qty]), [["Longsword", 1], ["Light Crossbow", 1], ["Crossbow Bolts", 20], ["Chain Shirt", 1]]);
  assert.equal(withoutFirearms(kit, "steampunk"), kit);
  assert.equal(withoutFirearms(out, "dark_fantasy"), out, "idempotent");
  // Sling bullets without a firearm stay.
  const sling = [{ name: "Sling", qty: 1 }, { name: "Bullets", qty: 20 }];
  assert.equal(withoutFirearms(sling, "high_fantasy"), sling);
});

await test("a new witch hunter companion in dark fantasy carries a crossbow, not a pistol", async () => {
  const world = await openWorld({ gameSettings: { genre: "dark_fantasy" } });
  world.addHero({ class: "fighter" });
  const added = await world.invoke("add_companion", { name: "Kael", class: "witch_hunter", race: "human", level: 1, kind: "party", gender: "Male", personality: "Grim." });
  assert.equal(added.ok, true, added.error);
  const kael = world.sheets().find((s) => s.name === "Kael");
  assert.ok(!names(kael).includes("Pistol"), names(kael).join(","));
  assert.ok(names(kael).includes("Light Crossbow"));
  assert.equal(qty(kael, "Crossbow Bolts"), 20);
  assert.ok(!names(kael).includes("Bullets"));
  world.close();
});

await test("in a cyberpunk world a street samurai companion keeps the pistol", async () => {
  const world = await openWorld({ gameSettings: { genre: "cyberpunk" } });
  world.addHero({ class: "fighter" });
  const added = await world.invoke("add_companion", { name: "Kael", class: "street_samurai", race: "human", level: 1, kind: "party", gender: "Male", personality: "Grim." });
  assert.equal(added.ok, true, added.error);
  const kael = world.sheets().find((s) => s.name === "Kael");
  assert.ok(names(kael).includes("Pistol"));
  assert.equal(qty(kael, "Bullets"), 20);
  world.close();
});

await test("a companion saved with a pistol is settled when a fight begins; the hero keeps theirs", async () => {
  const { getDatabase } = await import("../src/lib/db/core.ts");
  const world = await openWorld({ gameSettings: { genre: "dark_fantasy" } });
  const hero = world.addHero({ class: "fighter", equipment: [{ name: "Pistol", qty: 1 }, { name: "Bullets", qty: 20 }] });
  const added = await world.invoke("add_companion", { name: "Kael", class: "witch_hunter", race: "human", level: 1, kind: "party", gender: "Male", personality: "Grim." });
  assert.equal(added.ok, true, added.error);
  const kael = world.sheets().find((s) => s.name === "Kael");
  const old = [{ name: "Longsword", qty: 1 }, { name: "Pistol", qty: 1, equipped: true }, { name: "Bullets", qty: 20 }];
  getDatabase().prepare("UPDATE character_sheets SET equipment_json = ? WHERE id = ?").run(JSON.stringify(old), kael.id);
  await world.beginFight([{ monster: "goblin", count: 1 }]);
  const after = world.sheet(kael.id);
  assert.ok(!names(after).includes("Pistol"), names(after).join(","));
  assert.equal(qty(after, "Crossbow Bolts"), 20);
  assert.ok(names(after).includes("Light Crossbow"));
  assert.ok(names(world.sheet(hero.id)).includes("Pistol"), "the hero is not touched");
  world.close();
});

finish();
