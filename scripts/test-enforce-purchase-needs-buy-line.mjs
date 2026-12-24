// A purchase answers a line that says the player buys (play tests K6#9, K7#9,
// German table, Qwen3.6): "Gebt Ihr mir das Seil für die Hälfte?" is a haggle
// question, and the GM called purchase anyway at the full price; the next
// "Ich kaufe das Seil" bought a second rope. The rule is general: the AI's
// purchase (buy) is refused with retry while every player line since the GM
// spoke only asks, looks or haggles, and one buy line buys a thing once.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-purchase-needs-buy-line");

async function table(language = "english") {
  const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: language } });
  const ai = await aiEngine(world);
  const brom = world.addHero({ name: "Brom", class: "fighter", level: 3, maxHp: 30, gold: 20 });
  const say = (line) => {
    world.say("dm", "The shopkeeper holds up a coil of rope. One gold piece.");
    if (line) {
      world.say("player", line, brom);
    }
    ai.fresh();
  };
  const buy = (item = "Rope, hempen (50 feet)") => ai.invoke("purchase", { characterId: brom.id, action: "buy", items: [{ item, qty: 1 }] , item, qty: 1 });
  const refusal = (out) => (out.ok === false ? String(out.error) : typeof out.result?.error === "string" ? out.result.error : null);
  const ropes = () => world.sheet(brom.id).equipment.filter((item) => item.name.startsWith("Rope")).reduce((sum, item) => sum + (item.qty ?? 1), 0);
  const copper = () => { const s = world.sheet(brom.id); return (s.gold ?? 0) * 100 + (s.copper ?? 0); };
  return { world, ai, brom, say, buy, refusal, ropes, copper };
}

await test("English: a price question or an offer buys nothing, a buy line buys once.", async () => {
  for (const line of ["Would you give me the rope for half?", "How much is the rope?", "Can I have the rope for 5 sp?", "I look at the rope."]) {
    const t = await table();
    t.say(line);
    const before = t.copper();
    const out = await t.buy();
    assert.match(t.refusal(out) ?? "", /nothing was bought/, `${line}: ${JSON.stringify(out)}`);
    assert.equal(out.retry ?? out.result?.retry, true, "refused with retry");
    assert.equal(t.ropes(), 0, `${line}: a rope was added`);
    assert.equal(t.copper(), before, `${line}: coin was paid`);
    t.world.close();
  }
  const t = await table();
  t.say("I buy the rope.");
  const first = await t.buy();
  assert.equal(t.refusal(first), null, JSON.stringify(first));
  assert.equal(t.ropes(), 1);
  const again = await t.buy();
  assert.match(t.refusal(again) ?? "", /already bought/, JSON.stringify(again));
  assert.equal(t.ropes(), 1, "a second rope for one buy line");
  t.world.close();
});

await test("A new buy line after the first purchase opens the way again; a question after it does not.", async () => {
  const t = await table();
  t.say("I buy the rope.");
  assert.equal(t.refusal(await t.buy()), null);
  await new Promise((resolve) => setTimeout(resolve, 5));
  t.world.say("player", "How much is the knife?", t.brom);
  t.ai.fresh();
  assert.match(t.refusal(await t.buy()) ?? "", /already bought/);
  assert.equal(t.ropes(), 1);
  await new Promise((resolve) => setTimeout(resolve, 5));
  t.world.say("player", "I buy another rope.", t.brom);
  t.ai.fresh();
  const second = await t.buy();
  assert.equal(t.refusal(second), null, JSON.stringify(second));
  assert.equal(t.ropes(), 2);
  t.world.close();
});

await test("German table: the reader's acts decides; a question mark alone is no buy line.", async () => {
  const model = await fakeModel();
  const t = await table("german");
  model.pointAt(t.world);
  t.say("Gebt Ihr mir das Seil für die Hälfte?");
  model.words([{ acts: false, holds: false, looks: false }]);
  const asked = await t.buy();
  assert.match(t.refusal(asked) ?? "", /nothing was bought/, JSON.stringify(asked));
  assert.equal(t.ropes(), 0);
  t.world.say("dm", "Der Händler schüttelt den Kopf. Ein Goldstück.");
  t.world.say("player", "Ich kaufe das Seil.", t.brom);
  t.ai.fresh();
  model.words([{ acts: true, holds: false, looks: false }]);
  const bought = await t.buy();
  assert.equal(t.refusal(bought), null, JSON.stringify(bought));
  assert.equal(t.ropes(), 1);
  const second = await t.buy();
  assert.match(t.refusal(second) ?? "", /already bought/);
  assert.equal(t.ropes(), 1);
  t.world.close();
});

// A statement that asks the price has no question mark and is an act of the
// character's (speaking), so acts alone let it buy (play test r33, K3#8). The
// reader also says whether the words buy.
await test("German table: a line that asks the price in a statement buys nothing, whatever acts says.", async () => {
  const model = await fakeModel();
  const t = await table("german");
  model.pointAt(t.world);
  t.say("Ich frage den Händler nach dem Preis für das Seil.");
  model.words([{ acts: true, holds: false, looks: false, buys: false }]);
  const asked = await t.buy();
  assert.match(t.refusal(asked) ?? "", /nothing was bought/, JSON.stringify(asked));
  assert.equal(t.ropes(), 0);
  t.say("Ich nehme das Seil und lege ein Goldstück auf den Tisch.");
  model.words([{ acts: true, holds: false, looks: false, buys: true }]);
  assert.equal(t.refusal(await t.buy()), null);
  assert.equal(t.ropes(), 1);
  t.world.close();
});

await test("No player line at all, and the console, buy as before.", async () => {
  const t = await table();
  t.world.say("dm", "The shopkeeper waits.");
  t.ai.fresh();
  assert.equal(t.refusal(await t.buy()), null);
  t.world.close();
  const h = await table();
  h.world.say("dm", "The shopkeeper waits.");
  h.world.say("player", "How much is the rope?", h.brom);
  const out = await h.world.invoke("purchase", { characterId: h.brom.id, action: "buy", item: "Rope, hempen (50 feet)", qty: 1 });
  assert.equal(out.ok, true, JSON.stringify(out));
  h.world.close();
});

await finish();
