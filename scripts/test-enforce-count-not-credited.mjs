// Play log K3 #6: "Ich zähle mein Gold." The narrator's grant_item 'gold
// pieces' was sent back, its modify_gold +5 was refused by the look gate and
// its repeat as a duplicate, and it told "fünf Goldstücke". The engine's own
// reader then read a gain of 5 gp from that telling and the server credited
// it, with the word gates skipped for engine calls: gold went 14 to 19.
//
// Two things close it. The server's own credit of found coin is held to the
// players' words that only look as the narrator's call is (ai-gate.ts
// GateContext.story), and a change the words held back in the turn is not
// carried out because the story told it (held-changes.ts, heldBack).
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { call, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-count-not-credited");
const { heldBack } = await import("../src/lib/dm/item-claims-logic.ts");

test("heldBack drops the claims a refused call of the turn already tried: coin by its way, a thing by its name.", () => {
  const coin = { kind: "item", character: "j", name: "Jason", change: "gains", item: "5 gp", copper: 500, quote: "q" };
  const lamp = { kind: "item", character: "j", name: "Jason", change: "gains", item: "Lantern", quote: "q" };
  const heldCoin = [{ name: "modify_gold", args: { characterId: "j", coins: "+5 gp" } }];
  assert.deepEqual(heldBack([coin, lamp], heldCoin), [lamp]);
  assert.deepEqual(heldBack([coin], [{ name: "modify_gold", args: { characterId: "k", coins: "+5 gp" } }]), [coin], "another character's");
  assert.deepEqual(heldBack([coin], [{ name: "modify_gold", args: { characterId: "j", coins: "-5 gp" } }]), [coin], "coin paid out is no gain refused");
  assert.deepEqual(heldBack([lamp], [{ name: "grant_item", args: { characterId: "j", item: "Lantern" } }]), []);
  assert.deepEqual(heldBack([coin, lamp], []), [coin, lamp]);
});

const world = await openWorld({ gameSettings: { ttsEnabled: false, narrationGuard: true, tableLanguage: "german" } });
const model = await fakeModel();
model.pointAt(world);
const jason = world.addHero({ name: "Jason", class: "fighter", level: 3, maxHp: 30, gold: 14, equipment: [{ name: "Longsword", qty: 1, equipped: true }] });
const LONG = " Der Wind heult durch den verfallenen Hof und trägt den Geruch von Asche und altem Schnee von den Kiefern herab.";
const gold = () => world.sheet(jason.id).gold;
const gains = { kind: "item", who: jason.id, change: "gains", item: "5 gp", quote: "Es sind fünf Goldstücke" };

await test("A count line: the narrator's refused coin comes back through the reader's reading of the story, and the purse stays as it was.", async () => {
  world.patch(jason.id, { gold: 14, copper: 0 });
  const grant = call("grant_item", { characterId: jason.id, item: "gold pieces", qty: 5 });
  const credit = { characterId: jason.id, coins: "+5 gp", reason: "Jason zählt sein Gold" };
  model.script([
    reply({ calls: [grant] }),
    reply({ calls: [call("modify_gold", credit)] }),
    reply({ calls: [call("modify_gold", credit)] }),
    reply({ text: `Es sind fünf Goldstücke, die du zählst.${LONG}` }),
  ]);
  model.items([[gains], [gains], [gains]]);
  model.looks([true]);
  model.words([{ acts: false, holds: false, looks: true }]);
  await model.turn(world, "Ich zähle mein Gold.", jason.id, jason.userId);
  assert.equal(gold(), 14, "counting a purse fills nothing");
});

await test("The same story after a line that only looks, with no coin call of the narrator's and no call left, is not credited by the server either.", async () => {
  world.patch(jason.id, { gold: 14, copper: 0 });
  const waits = Array.from({ length: 3 }, (_, n) => reply({ calls: [call("pass_time", { amount: n + 1, unit: "minutes", reason: "das Zählen" })] }));
  model.script([...waits, reply({ text: `Du schüttest den Beutel aus: es sind fünf Goldstücke, mehr nicht.${LONG}` })]);
  model.items([[gains], [gains]]);
  model.looks([true]);
  model.words([{ acts: false, holds: false, looks: true }]);
  await model.turn(world, "Ich zähle mein Gold.", jason.id, jason.userId);
  assert.equal(gold(), 14);
});

await test("A real search still pays: found coin told by the story is credited after a line that acts.", async () => {
  world.patch(jason.id, { gold: 14, copper: 0 });
  const found = { ...gains, quote: "Du findest fünf Goldstücke" };
  // The narrator's tools run out first, so the server books what was told (as in test-items-change-hands).
  const waits = Array.from({ length: 3 }, (_, n) => reply({ calls: [call("pass_time", { amount: n + 1, unit: "minutes", reason: "die Suche" })] }));
  model.script([...waits, reply({ text: `Du findest fünf Goldstücke zwischen den Brettern und steckst sie ein.${LONG}` })]);
  model.items([[found], [found]]);
  model.looks([true]);
  model.words([{ acts: true, holds: false, looks: false }]);
  await model.turn(world, "Ich durchsuche die Truhe.", jason.id, jason.userId);
  assert.equal(gold(), 19, "the find is paid");
});

model.close();
world.close();
await finish();
