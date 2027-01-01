// r71 Z25 (274 s) and r72 Z102 (163 s): the only human hero fell in round 2
// and the server woke the GM for round after round (Kael's turns, death
// saves, the foes), six rounds in one player turn. With every hero a person
// plays at 0 hit points and an AI companion standing, the round in which the
// last of them fell is played out, the table is told the fight waits, and
// "Next round" (encounter/next-round) plays exactly one more round. Kael
// keeps every turn; a companion a player commands is a person's, so it keeps
// the fight going; a hero who stands up lifts the hold. Dice are seeded.
import assert from "node:assert/strict";
import { openWorld, seedDice } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { combatKit, TRAINED } from "./lib/enforce-combat.mjs";

const { test, finish } = suite("test-enforce-stop-after-hero-falls");
const { createDmTurn } = await import("../src/lib/db/dm-turns.ts");
const tools = await import("../src/lib/dm/encounter-tools.ts");
const { setCompanionCommander } = await import("../src/lib/db/sheets.ts");
const { registerDmWaker } = await import("../src/lib/dm/wake.ts");
const { listRecentMessages } = await import("../src/lib/db/messages.ts");
const { activePublicEncounter } = await import("../src/lib/db/encounter-view.ts");
const { getCampaignById } = await import("../src/lib/db/campaigns.ts");
const { subscribe } = await import("../src/lib/events.ts");
const { FIGHT_WAIT_LINE } = await import("../src/lib/dm/fight-wait.ts");

// The fight as the last encounter_updated sent a seat carried it.
const heard = [];
let lastSent = () => heard.findLast((event) => event.type === "encounter_updated")?.payload.encounter;
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
let wakes = 0;
const countWakes = () =>
  registerDmWaker(() => {
    wakes += 1;
  });

const ALIVE = { successes: 0, failures: 0, stable: false, dead: false };

async function table({ kaelAlive = true, second = false, commanded = false } = {}) {
  seedDice(11);
  const world = await openWorld({ campaign: { maxPlayers: 4 } });
  countWakes();
  subscribe(world.campaignId, (chunk) =>
    heard.push({ type: /^event: (.+)$/m.exec(chunk)?.[1] ?? "", payload: JSON.parse(/^data: (.+)$/m.exec(chunk)?.[1] ?? "{}") }),
  );
  heard.length = 0;
  const kit = await combatKit(world);
  const bryn = world.addHero({ name: "Bryn", class: "fighter", level: 3, maxHp: 30, abilities: { str: 16 }, proficiencies: TRAINED });
  const other = second ? world.addHero({ name: "Orin", class: "cleric", level: 3, maxHp: 30, proficiencies: TRAINED }) : null;
  const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
  assert.equal(joined.ok, true, joined.error);
  await kit.fight(1, { heroFaces: { [bryn.id]: 20 }, enemyFace: 1 });
  const [goblin] = world.enemies();
  kit.setEnemy(goblin.id, { maxHp: 900, currentHp: 900 });
  const kael = world.encounter().order.find((entry) => entry.name === "Kael");
  setCompanionCommander(kael.characterId, commanded ? world.owner.id : null);
  kit.place(bryn.id, 0, 1);
  kit.place(kael.characterId, 0, 0);
  kit.place(goblin.id, 12, 12);
  world.patch(bryn.id, { currentHp: 0, deathSaves: { ...ALIVE } });
  world.patch(kael.characterId, { maxHp: 900, currentHp: 900 });
  if (!kaelAlive) {
    world.patch(kael.characterId, { currentHp: 0, deathSaves: { ...ALIVE, dead: true } });
  }
  return { world, kit, bryn, other, kael };
}

const view = (world) => activePublicEncounter(world.campaignId, { showNumbers: true });
const told = (world) => listRecentMessages(world.campaignId, 80).some((message) => message.content === FIGHT_WAIT_LINE);
const fallen = (world) => listRecentMessages(world.campaignId, 80).some((message) => /Every character has fallen|none can rise/.test(message.content));

// What the server does at the end of each GM turn it ran: close it. Stops at
// the party's last fall; the wake of that is the fight's own end.
function closeTurns(world, times) {
  const out = [];
  for (let at = 0; at < times; at += 1) {
    countWakes();
    const before = wakes;
    if (!world.encounter() || fallen(world)) {
      break;
    }
    tools.advanceAfterTurn(world.campaign(), createDmTurn(world.campaignId, [], "ai"));
    out.push({ round: world.encounter()?.round, woke: fallen(world) ? 0 : wakes - before });
  }
  return out;
}

// Close turns until the fight waits: the round it waits at.
function untilHeld(world) {
  for (let at = 0; at < 12; at += 1) {
    if (!world.encounter() || fallen(world) || view(world)?.fightHeld) {
      break;
    }
    closeTurns(world, 1);
  }
  return view(world)?.fightHeld ? world.encounter().round : null;
}

await test("every person's hero down, Kael standing: the round is played out, then the fight waits; Next round plays exactly one more", async () => {
  const { world } = await table();
  const first = untilHeld(world);
  assert.ok(first !== null, "the fight never waits");
  assert.ok(told(world), "the table is not told the fight waits");
  await settle();
  assert.equal(lastSent()?.fightHeld, true, "the last event a seat got does not carry the hold");
  // Kael lost no turn to the hold.
  assert.ok(!listRecentMessages(world.campaignId, 120).some((message) => /skipped Kael/.test(message.content)));
  const before = wakes;
  assert.equal(tools.releaseFightWait(world.campaignId, world.owner.id, true), null);
  assert.equal(wakes, before + 1, "the GM is woken once");
  await settle();
  assert.ok(!lastSent()?.fightHeld, "the button stays after the click");
  const second = untilHeld(world);
  assert.ok(second !== null || fallen(world), "it never waits again");
  if (second !== null) {
    assert.equal(second - first, 1, `from hold to hold is ${second - first} rounds`);
    await settle();
    assert.equal(lastSent()?.fightHeld, true);
  }
});

await test("Next round is refused when the fight does not wait", async () => {
  const { world } = await table({ second: true });
  assert.match(tools.releaseFightWait(world.campaignId, world.owner.id, true) ?? "", /not waiting/);
});

await test("Kael dead: the hold does not apply (nobody is left to play the round)", async () => {
  const { world } = await table({ kaelAlive: false });
  closeTurns(world, 8);
  assert.ok(!told(world));
  assert.equal(view(world).fightHeld, undefined);
});

await test("a second hero who stands keeps the fight going", async () => {
  const { world } = await table({ second: true });
  closeTurns(world, 6);
  assert.ok(!told(world));
  assert.equal(view(world).fightHeld, undefined);
});

await test("a Kael a player commands is a person's: no hold", async () => {
  const { world } = await table({ commanded: true });
  closeTurns(world, 6);
  assert.ok(!told(world));
  assert.equal(view(world).fightHeld, undefined);
});

await test("a hero who stands up (a 20 on the death save, healing) lifts the hold", async () => {
  const { world, bryn } = await table();
  closeTurns(world, 8);
  assert.equal(view(world).fightHeld, true);
  world.patch(bryn.id, { currentHp: 1, deathSaves: { ...ALIVE } });
  assert.equal(view(world).fightHeld, undefined);
  assert.match(tools.releaseFightWait(world.campaignId, world.owner.id, true) ?? "", /not waiting/);
});

await test("a stranger at the table is refused Next round; the party lead and a seated player are not", async () => {
  const { world } = await table();
  closeTurns(world, 8);
  assert.match(tools.releaseFightWait(world.campaignId, "nobody", false) ?? "", /Only a player/);
  assert.equal(tools.releaseFightWait(world.campaignId, "nobody", true), null, "the party lead may");
});

finish();
