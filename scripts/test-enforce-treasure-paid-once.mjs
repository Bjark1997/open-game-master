// Play run 39, K3#26: after a won fight roll_treasure paid 7 gp to each hero,
// then the GM sent modify_gold +7 for two of them again, and Sera ended with
// 28 gp. Coin a treasure roll paid in a turn is not credited again by a
// plain modify_gold for the same hero in that turn; a payment nothing paid
// that turn, or one for a hero the roll did not reach, still goes through.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-treasure-paid-once");
const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: "german" } });
const ai = await aiEngine(world);
const sera = world.addHero({ name: "Sera", class: "rogue", level: 3, maxHp: 20 });
const tamsin = world.addHero({ name: "Tamsin", class: "cleric", level: 3, maxHp: 20 });
const kesh = world.addHero({ name: "Kesh", class: "fighter", level: 3, maxHp: 30 });
const gold = (hero) => world.sheet(hero.id).gold;
const error = (out) => (out.ok === false ? String(out.error) : typeof out.result?.error === "string" ? out.result.error : null);

await test("A hero the treasure roll paid is refused a second credit, and says what was paid.", async () => {
  ai.fresh();
  const before = gold(sera);
  const paid = await ai.invoke("roll_treasure", { cr: 1, characterIds: [sera.id, tamsin.id], reason: "Heilige Flamme" });
  assert.equal(error(paid), null, JSON.stringify(paid));
  const share = gold(sera) - before;
  assert.ok(share > 0, `the roll paid ${share}`);
  const again = await ai.invoke("modify_gold", { characterId: sera.id, delta: share, reason: "Beute" });
  assert.match(error(again) ?? "", new RegExp(`Sera was already paid ${share} gp by the treasure roll this turn; do not credit`), JSON.stringify(again));
  assert.equal(gold(sera), before + share, "Sera was paid twice");
});

await test("A hero the roll did not pay, and a new turn, are paid as asked.", async () => {
  const before = gold(kesh);
  const other = await ai.invoke("modify_gold", { characterId: kesh.id, delta: 5, reason: "Questbelohnung" });
  assert.equal(error(other), null, JSON.stringify(other));
  assert.equal(gold(kesh), before + 5);
  ai.fresh();
  const seraBefore = gold(sera);
  const next = await ai.invoke("modify_gold", { characterId: sera.id, delta: 3, reason: "Questbelohnung" });
  assert.equal(error(next), null, JSON.stringify(next));
  assert.equal(gold(sera), seraBefore + 3);
});

await test("A payment out of the purse is never held by it.", async () => {
  ai.fresh();
  await ai.invoke("roll_treasure", { cr: 1, characterIds: [sera.id], reason: "Truhe" });
  const spent = await ai.invoke("modify_gold", { characterId: sera.id, delta: -2, reason: "Trinkgeld" });
  assert.equal(error(spent), null, JSON.stringify(spent));
});

await test("A mixed group (a hero and a companion the AI plays) shares one roll: the sheets gain what the result says in all, nothing is paid twice, and the note names the split.", async () => {
  const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
  assert.equal(joined.ok, true, joined.error);
  const kael = world.sheet(joined.result.characterId);
  ai.fresh();
  const heroBefore = gold(kesh);
  const kaelBefore = world.sheet(kael.id).gold;
  const paid = await ai.invoke("roll_treasure", { cr: 1, characterIds: [kesh.id, kael.id], reason: "Taschen" });
  assert.equal(error(paid), null, JSON.stringify(paid));
  const out = paid.result ?? paid;
  const heroGain = gold(kesh) - heroBefore;
  const kaelGain = world.sheet(kael.id).gold - kaelBefore;
  assert.equal(heroGain, kaelGain, "an even split");
  assert.equal(heroGain + kaelGain, out.totalGold, "the sheets gained what the result says in all");
  assert.match(String(out.note), new RegExp(`${out.totalGold} gp in all`));
  assert.match(String(out.note), /Kesh, Kael/);
  // The same call again in the turn pays nothing more.
  const again = await ai.invoke("roll_treasure", { cr: 1, characterIds: [kesh.id, kael.id], reason: "Taschen" });
  assert.equal(gold(kesh) - heroBefore, heroGain, "a repeat paid again");
  assert.equal((again.result ?? again).repeat, true);
});

world.close();
await finish();
