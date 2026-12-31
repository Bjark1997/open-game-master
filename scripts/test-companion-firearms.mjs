// A companion in a world without gunpowder does not carry a pistol: ODM's
// setting classes (witch hunter, plague doctor, ...) start with a pistol and
// rounds, which belong to worlds with firearms. In a fantasy world the kit
// turns them into a light crossbow and bolts, for a new companion and for one
// already saved with a pistol (the next fight settles it, once). A world
// with firearms, and the player's own hero, are left alone.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, reply } from "./lib/enforce-narrator.mjs";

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

await test("rows are read by their row (srdName), not only their name; workshop rows stay", () => {
  const out = withoutFirearms([{ name: "Hexenpistole", srdName: "Pistol", qty: 1 }, { name: "Pistol", srdName: "Pistol", qty: 1, equipped: true }], "dark_fantasy");
  assert.deepEqual(out, [{ name: "Light Crossbow", qty: 2, equipped: true }]);
  assert.equal(withoutFirearms(out, "dark_fantasy"), out, "idempotent");
  const one = withoutFirearms([{ name: "Pistol", srdName: "Pistol" }], "high_fantasy");
  assert.deepEqual(one, [{ name: "Light Crossbow" }]);
  assert.equal(withoutFirearms(one, "high_fantasy"), one);
  const shop = [{ name: "Pistol", slug: "homebrew:abc", qty: 1 }];
  assert.equal(withoutFirearms(shop, "dark_fantasy"), shop);
});

await test("nothing is lost when a firearm meets a crossbow, a bonus, a sling or a duplicate", () => {
  const g = "dark_fantasy";
  // Crossbow before and after the pistol; counts add and the held mark carries.
  for (const kit of [
    [{ name: "Light Crossbow", qty: 1 }, { name: "Pistol", qty: 1, equipped: true }],
    [{ name: "Pistol", qty: 1, equipped: true }, { name: "Light Crossbow", qty: 1 }],
  ]) {
    const out = withoutFirearms(kit, g);
    assert.equal(out.length, 1);
    assert.equal(out[0].name, "Light Crossbow");
    assert.equal(out[0].qty, 2);
    assert.equal(out[0].equipped, true);
  }
  // Two firearms, one row with the counts added; bullets follow.
  const two = withoutFirearms([{ name: "Pistol", qty: 1 }, { name: "Revolver", qty: 2 }, { name: "Bullets", qty: 20 }, { name: "Bullets", qty: 5 }], g);
  assert.deepEqual(two, [{ name: "Light Crossbow", qty: 3 }, { name: "Crossbow Bolts", qty: 25 }]);
  // A +1 keeps its bonus and folds only with a +1.
  const plus = withoutFirearms([{ name: "Pistol +1", qty: 1 }, { name: "Pistol", qty: 1 }, { name: "Light Crossbow", qty: 1 }], g);
  assert.deepEqual(plus.map((i) => [i.name, i.qty]), [["+1 Light Crossbow", 1], ["Light Crossbow", 2]]);
  // A sling's bullets stay; bolts are added beside them.
  const sling = withoutFirearms([{ name: "Sling", qty: 1 }, { name: "Pistol", qty: 1 }, { name: "Bullets", qty: 20 }], g);
  assert.deepEqual(sling.map((i) => [i.name, i.qty]), [["Sling", 1], ["Light Crossbow", 1], ["Bullets", 20], ["Crossbow Bolts", 20]]);
  assert.equal(withoutFirearms(sling, g), sling, "idempotent");
});

await test("only the same thing folds; bullets are read by what they are", () => {
  const g = "dark_fantasy";
  // An enchanted crossbow keeps its marks, the turned pistol stays its own row.
  const rare = { name: "Light Crossbow", qty: 1, enhancements: [{ id: "keen", name: "Keen" }], pact: { by: "x" } };
  const a = withoutFirearms([{ name: "Pistol", qty: 1 }, rare], g);
  assert.equal(a.length, 2);
  assert.deepEqual(a.find((i) => i.enhancements), rare);
  const keen = { name: "Pistol", qty: 1, enhancements: [{ id: "keen", name: "Keen" }] };
  const b = withoutFirearms([keen, { name: "Light Crossbow", qty: 1 }], g);
  assert.equal(b.length, 2);
  assert.ok(b.some((i) => i.enhancements && i.qty === 1) && b.some((i) => !i.enhancements && i.qty === 1));
  // Bullets by kind: a bracketed count and a tag.
  const c = withoutFirearms([{ name: "Pistol", qty: 1 }, { name: "Bullets (20)", qty: 1 }], g);
  assert.deepEqual(c.map((i) => [i.name, i.qty]), [["Light Crossbow", 1], ["Crossbow Bolts", 20]]);
  const d = withoutFirearms([{ name: "Pistol", qty: 1 }, { name: "Kugeln", qty: 12, tags: ["bullets"] }], g);
  assert.deepEqual(d[1], { name: "Crossbow Bolts", qty: 12 });
  // No firearm in the rows: nothing is guessed, bullets beside a crossbow stay.
  const e = [{ name: "Light Crossbow", qty: 1 }, { name: "Bullets", qty: 20 }];
  assert.equal(withoutFirearms(e, g), e);
  // Nothing stranded with a sling, with bolts, or in a gun world.
  const keep = [{ name: "Light Crossbow", qty: 1 }, { name: "Crossbow Bolts", qty: 5 }, { name: "Bullets", qty: 20 }];
  assert.equal(withoutFirearms(keep, g), keep);
  assert.equal(withoutFirearms(e, "steampunk"), e);
});

await test("only plain bullets and plain firearms turn; the slug goes", async () => {
  const { findAmmo } = await import("../src/lib/srd/ammunition.ts");
  const g = "dark_fantasy";
  for (const special of [
    { name: "Flash Bullet", qty: 5 },
    { name: "Silvered Bullets", qty: 5, tags: ["silvered"] },
    { name: "Bullet of Slaying", qty: 1 },
    { name: "Bullets", qty: 5, worth: 50 },
    { name: "Bullets", qty: 5, tags: ["bullets", "silvered"] },
  ]) {
    const out = withoutFirearms([{ name: "Pistol", qty: 1 }, special], g);
    assert.deepEqual(out, [{ name: "Light Crossbow", qty: 1 }, special], special.name);
  }
  // Only specials beside a crossbow and no firearm: untouched.
  const lone = [{ name: "Light Crossbow", qty: 1 }, { name: "Silvered Bullets", qty: 5, tags: ["silvered"] }];
  assert.equal(withoutFirearms(lone, g), lone);
  // A silvered pistol stays a pistol, with its bullets; the crossbow is not doubled.
  const silver = [{ name: "Silberpistole", srdName: "Pistol", tags: ["silvered"], qty: 1 }, { name: "Light Crossbow", qty: 1 }, { name: "Bullets", qty: 20 }];
  assert.equal(withoutFirearms(silver, g), silver);
  // Sling Bullets with their slug become bolts a bow can draw.
  const out = withoutFirearms([{ name: "Sling Bullets", slug: "srd_sling-bullets", qty: 20 }, { name: "Pistol", qty: 1 }], g);
  const bolts = out.find((i) => i.name === "Crossbow Bolts");
  assert.ok(bolts && bolts.slug === undefined && bolts.qty === 20, JSON.stringify(out));
  assert.equal(findAmmo(out, "bolts")?.count, 20);
  // Bracketed counts and a +N in front are plain too.
  const plus = withoutFirearms([{ name: "Pistol", qty: 1 }, { name: "Sling Bullets (20)", qty: 1 }], g);
  assert.deepEqual(plus.map((i) => [i.name, i.qty]), [["Light Crossbow", 1], ["Crossbow Bolts", 20]]);
});

await test("a turn that opens with no fight settles the companion before the prompt is built", async () => {
  const { getDatabase } = await import("../src/lib/db/core.ts");
  const model = await fakeModel();
  const world = await openWorld({ gameSettings: { genre: "dark_fantasy", ttsEnabled: false } });
  const hero = world.addHero({ class: "fighter" });
  const added = await world.invoke("add_companion", { name: "Kael", class: "witch_hunter", race: "human", level: 1, kind: "party", gender: "Male", personality: "Grim." });
  assert.equal(added.ok, true, added.error);
  const kael = world.sheets().find((s) => s.name === "Kael");
  getDatabase().prepare("UPDATE character_sheets SET equipment_json = ? WHERE id = ?").run(JSON.stringify([{ name: "Pistol", qty: 1 }, { name: "Bullets", qty: 20 }]), kael.id);
  model.pointAt(world);
  model.words([]);
  model.script([reply({ text: "Der Wind dreht." })]);
  const before = model.requests.length;
  await model.turn(world, "I look around.", hero.id, hero.userId);
  const system = model.requests[before].messages.map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
  assert.ok(!/Pistol/.test(system.match(/- Kael[^\n]*\n(?:[ \t]+[^\n]*\n)*/)?.[0] ?? ""), "Kael's line names no pistol");
  assert.ok(!names(world.sheet(kael.id)).includes("Pistol"));
  assert.equal(qty(world.sheet(kael.id), "Crossbow Bolts"), 20);
  world.close();
  model.close();
});

finish();
