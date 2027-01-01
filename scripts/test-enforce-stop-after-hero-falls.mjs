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

await test("after the ten idle rounds were told, the fall of the last hero is still told and shows the button", async () => {
  const { world } = await table();
  const fight = world.encounter();
  fight.legendary.idle = { since: 0, told: true };
  const { saveEncounter: save } = await import("../src/lib/db/encounters.ts");
  save(fight);
  closeTurns(world, 3);
  assert.ok(told(world), "the table is not told");
  assert.equal(view(world).fightHeld, true);
});

// The invariant behind all of it: after a turn is closed the fight either
// wakes the GM, shows the button, or nobody can rise. Kael with few hit
// points falls to the foes that play before and after him.
const { saveEncounter } = await import("../src/lib/db/encounters.ts");
const { listEnemies } = await import("../src/lib/db/encounters.ts");
const { getSheetById } = await import("../src/lib/db/sheets.ts");
async function stalls(order, kaelHp, seed) {
  seedDice(seed);
  const world = await openWorld({ campaign: { maxPlayers: 4 } });
  countWakes();
  const kit = await combatKit(world);
  const bryn = world.addHero({ name: "Bryn", class: "fighter", level: 3, maxHp: 30, abilities: { str: 16 }, proficiencies: TRAINED });
  await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
  await kit.fight(2, { heroFaces: { [bryn.id]: 20 }, enemyFace: 1 });
  const goblins = world.enemies();
  for (const goblin of goblins) {
    kit.setEnemy(goblin.id, { maxHp: 900, currentHp: 900, stats: { attacks: [{ name: "Club", toHit: 30, damage: "1d6+2", type: "bludgeoning" }] } });
  }
  const fight = world.encounter();
  const kael = fight.order.find((entry) => entry.name === "Kael");
  const by = {
    A: fight.order.find((entry) => (entry.enemyId ?? entry.id) === goblins[0].id),
    C: fight.order.find((entry) => (entry.enemyId ?? entry.id) === goblins[1].id),
    K: kael,
    B: fight.order.find((entry) => entry.characterId === bryn.id),
  };
  fight.order = [...order].map((letter) => by[letter]);
  fight.turnIndex = [...order].indexOf("K");
  saveEncounter(fight);
  kit.place(kael.characterId, 5, 5);
  kit.place(bryn.id, 0, 9);
  kit.place(goblins[0].id, 5, 6);
  kit.place(goblins[1].id, 6, 5);
  world.patch(bryn.id, { currentHp: 0, deathSaves: { ...ALIVE } });
  world.patch(kael.characterId, { maxHp: 900, currentHp: kaelHp, ac: 10 });
  const rises = () =>
    [bryn.id, kael.characterId].some((id) => {
      const sheet = getSheetById(id);
      return !sheet.deathSaves?.dead && !(sheet.currentHp <= 0 && sheet.deathSaves?.stable);
    });
  const found = [];
  let pending = true;
  for (let at = 0; at < 30 && world.encounter(); at += 1) {
    if (!pending) {
      if (view(world)?.fightHeld) {
        countWakes();
        wakes = 0;
        tools.releaseFightWait(world.campaignId, world.owner.id, true);
        pending = wakes > 0;
        continue;
      }
      // A hero a person plays who stands (a natural 20 on the death save) is
      // the table's to move: nothing waits on the GM.
      const current = world.encounter().order[world.encounter().turnIndex];
      const personUp = current?.characterId === bryn.id && getSheetById(bryn.id).currentHp > 0;
      if (!personUp && rises() && listEnemies(world.encounter().id).length) {
        found.push(`${order}/${seed}: stalled in round ${world.encounter().round}`);
      }
      break;
    }
    countWakes();
    wakes = 0;
    tools.advanceAfterTurn(world.campaign(), createDmTurn(world.campaignId, [], "ai"));
    pending = wakes > 0;
  }
  return found;
}

await test("no stand-still: after every closed turn the GM is woken, the button shows, or nobody can rise (Kael falling to the foes before and after him)", async () => {
  const found = [];
  for (const order of ["AKBC", "KBAC", "ACKB"]) {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      found.push(...(await stalls(order, 16, seed)));
    }
  }
  assert.deepEqual(found, []);
});

finish();
