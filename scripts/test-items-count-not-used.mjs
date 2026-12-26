// Play runs 11 and 38 (German table): after "Sera zählt vierzehn Goldmünzen"
// the item reader filed {uses, "14 gp"}. The engine refused it (not paid), and
// the refusal sent the narrator back, a whole extra model call (93 s). Coin is
// money, never an item to use: a "uses" of a purse figure is dropped where the
// reader's claims are checked, before it can be a note, a refusal or a send-back.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-items-count-not-used");
const { checkItemMoves } = await import("../src/lib/dm/item-read-logic.ts");

const world = await openWorld({ gameSettings: { ttsEnabled: false, narrationGuard: true, tableLanguage: "german" } });
const model = await fakeModel();
model.pointAt(world);
const sera = world.addHero({ name: "Sera", class: "fighter", level: 3, maxHp: 30, gold: 30, equipment: [{ name: "Longsword", qty: 1, equipped: true }, { name: "Heiltrank", qty: 1 }] });
const LONG = " Der Wind heult durch den verfallenen Hof und trägt den Geruch von Asche und altem Schnee von den Kiefern herab.";
const asked = () => model.requests.flatMap((request) => request.messages).filter((message) => message.role === "user").map((message) => String(message.content));

test("The checker drops a purse figure filed as a use, in digits or in words; a payment's gives and a find's gains stay.", () => {
  const party = new Map([[sera.id, "Sera"]]);
  const text = "Sera zählt vierzehn Goldmünzen. Sie bezahlt vier Silberstücke.";
  const check = (claim) => checkItemMoves(JSON.stringify({ claims: [{ kind: "item", who: sera.id, quote: "Sera zählt vierzehn Goldmünzen", ...claim }] }), { text, party, carried: new Map(), language: "german" });
  assert.deepEqual(check({ change: "uses", item: "14 gp" }), []);
  assert.deepEqual(check({ change: "uses", item: "vierzehn Goldmünzen" }), []);
  assert.deepEqual(check({ change: "uses", item: "14 Goldstücke" }), []);
  assert.equal(check({ change: "gives", item: "14 gp" })?.length, 1, "paying is as before");
  assert.equal(check({ change: "gains", item: "14 gp" })?.length, 1, "a find is as before");
});

await test("A count line read as a use of 14 gp: no send-back, no extra model call, the purse as it was.", async () => {
  for (const [n, item] of ["vierzehn Goldmünzen", "14 gp"].entries()) {
    world.patch(sera.id, { gold: 30, copper: 0 });
    model.script([reply({ text: n ? "Sera schüttet den Beutel auf die Decke, und vierzehn Goldmünzen rollen klimpernd über den Stoff. Eine Eule ruft aus dem Dunkel jenseits der Mauer, und im Stall schnaubt ein Pferd leise im Schlaf." : `Sera zählt vierzehn Goldmünzen auf den Tisch und schiebt sie wieder zusammen.${LONG}` })]);
    const uses = { kind: "item", who: sera.id, change: "uses", item, quote: n ? "vierzehn Goldmünzen rollen klimpernd über den Stoff" : "Sera zählt vierzehn Goldmünzen" };
    model.items([[uses], [uses]]);
    model.looks([false, false]);
    await model.turn(world, n ? "Ich schütte meinen Beutel aus und zähle nach." : "Ich zähle mein Gold.", sera.id, sera.userId);
    assert.equal(model.requests.length, 1, `one narrator call (${item})`);
    assert.ok(!asked().some((text) => /uses up|no tool moved this turn/.test(text)), `not sent back (${item})`);
    assert.equal(world.sheet(sera.id).gold, 30);
  }
});

test("A use of a container the character only opens (purse, Alms Box, chest) is dropped like durable gear; a potion drunk stays.", () => {
  const party = new Map([[sera.id, "Sera"]]);
  const carried = new Map([["i1", { characterId: sera.id, name: "Alms Box" }], ["i2", { characterId: sera.id, name: "Backpack" }], ["i3", { characterId: sera.id, name: "Heiltrank" }]]);
  const text = "Sera öffnet den Opferstock und zählt nach. Dann trinkt sie den Heiltrank.";
  const check = (item, quote) => checkItemMoves(JSON.stringify({ claims: [{ kind: "item", who: sera.id, change: "uses", item, quote }] }), { text, party, carried, language: "german" });
  assert.deepEqual(check("i1", "Sera öffnet den Opferstock und zählt nach"), []);
  assert.deepEqual(check("Alms Box", "Sera öffnet den Opferstock und zählt nach"), []);
  assert.deepEqual(check("i2", "Sera öffnet den Opferstock und zählt nach"), []);
  assert.equal(check("i3", "Dann trinkt sie den Heiltrank")?.length, 1);
});

await test("A count line whose story the reader reads as a gain of 14 gp or a use of the Alms Box: no send-back, no extra model call.", async () => {
  world.patch(sera.id, { gold: 30, copper: 0 });
  model.script([reply({ text: `Vierzehn Goldmünzen klappern in deiner Hand, und du lässt sie zurück in den Beutel gleiten.${LONG}` })]);
  const gains = { kind: "item", who: sera.id, change: "gains", item: "14 gp", quote: "Vierzehn Goldmünzen klappern in deiner Hand" };
  const uses = { kind: "item", who: sera.id, change: "uses", item: "Alms Box", quote: "lässt sie zurück in den Beutel gleiten" };
  model.items([[gains, uses], [gains, uses]]);
  model.looks([true, true]);
  model.words([{ acts: false, holds: false, looks: true }]);
  await model.turn(world, "Ich öffne meinen Geldbeutel und zähle die Münzen.", sera.id, sera.userId);
  assert.equal(model.requests.length, 1, "one narrator call");
  assert.ok(!asked().some((text) => /no tool moved this turn/.test(text)), "not sent back");
  assert.equal(world.sheet(sera.id).gold, 30);
});

await test("A real find after a search line is still credited and nudged.", async () => {
  world.patch(sera.id, { gold: 30, copper: 0 });
  model.script([reply({ text: `Du findest vierzehn Goldmünzen zwischen den Brettern und steckst sie ein.${LONG}` }), reply({ text: `Du findest vierzehn Goldmünzen zwischen den Brettern und steckst sie ein.${LONG}` })]);
  const found = { kind: "item", who: sera.id, change: "gains", item: "14 gp", quote: "Du findest vierzehn Goldmünzen zwischen den Brettern" };
  model.items([[found], [found]]);
  model.looks([true, true]);
  model.words([{ acts: true, holds: false, looks: false }]);
  await model.turn(world, "Ich durchsuche die Truhe.", sera.id, sera.userId);
  assert.ok(model.requests.length >= 2 || world.sheet(sera.id).gold === 44, "the find is nudged or credited");
});

model.close();
world.close();
await finish();
