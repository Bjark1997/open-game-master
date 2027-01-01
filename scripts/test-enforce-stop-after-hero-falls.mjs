// r71 Z25 (274 s) and r72 Z102 (163 s): the only human hero fell in round 2
// and the server woke the GM for round after round (Kael's turns, death
// saves, the foes), six rounds in one player turn. With every hero a person
// plays at 0 hit points, the fight now goes on to the end of the round they
// fell in and then waits for the table (End Turn, the lead's skip), as it
// already did after 10 idle rounds.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { combatKit, TRAINED } from "./lib/enforce-combat.mjs";

const { test, finish } = suite("test-enforce-stop-after-hero-falls");
const { createDmTurn } = await import("../src/lib/db/dm-turns.ts");
const tools = await import("../src/lib/dm/encounter-tools.ts");
const { setCompanionCommander } = await import("../src/lib/db/sheets.ts");
const { registerDmWaker } = await import("../src/lib/dm/wake.ts");
const { listRecentMessages } = await import("../src/lib/db/messages.ts");

let wakes = 0;
const countWakes = () =>
  registerDmWaker(() => {
    wakes += 1;
  });

const ALIVE = { successes: 0, failures: 0, stable: false, dead: false };

async function table({ down = true } = {}) {
  const world = await openWorld({ campaign: { maxPlayers: 4 } });
  countWakes();
  const kit = await combatKit(world);
  const bryn = world.addHero({ name: "Bryn", class: "fighter", level: 3, maxHp: 30, abilities: { str: 16 }, proficiencies: TRAINED });
  const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
  assert.equal(joined.ok, true, joined.error);
  await kit.fight(1, { heroFaces: { [bryn.id]: 20 }, enemyFace: 1 });
  const [goblin] = world.enemies();
  kit.setEnemy(goblin.id, { maxHp: 900, currentHp: 900 });
  const kael = world.encounter().order.find((entry) => entry.name === "Kael");
  setCompanionCommander(kael.characterId, null);
  kit.place(bryn.id, 0, 1);
  kit.place(kael.characterId, 0, 0);
  kit.place(goblin.id, 12, 12);
  if (down) {
    world.patch(bryn.id, { currentHp: 0, deathSaves: { ...ALIVE } });
  }
  return { world, kit, bryn };
}

// What the server does at the end of each GM turn it ran: close it.
function closeTurns(world, times) {
  const rounds = [];
  for (let at = 0; at < times; at += 1) {
    countWakes();
    const before = wakes;
    // Past the party's last fall the fight is over by its own wake.
    if (!world.encounter() || listRecentMessages(world.campaignId, 60).some((message) => /Every character has fallen|none can rise/.test(message.content))) {
      break;
    }
    tools.advanceAfterTurn(world.campaign(), createDmTurn(world.campaignId, [], "ai"));
    // The wake of the party's last fall is the fight's own end, not a round.
    const fallen = listRecentMessages(world.campaignId, 60).some((message) => /Every character has fallen|none can rise/.test(message.content));
    rounds.push([world.encounter()?.round, fallen ? 0 : wakes - before]);
  }
  return rounds;
}

await test("every human hero down: the GM is woken to the end of the round they fell in, then the fight waits", async () => {
  const { world } = await table();
  const start = world.encounter().round;
  const rounds = closeTurns(world, 14);
  const woken = rounds.filter(([, w]) => w > 0).map(([round]) => round);
  assert.ok(woken.length > 0, "the round the hero fell in is not told at all");
  assert.ok(Math.max(...woken) <= start + 1, `the GM was woken as far as round ${Math.max(...woken)} (fell in round ${start}): ${JSON.stringify(rounds)}`);
  const told = listRecentMessages(world.campaignId, 40).some((message) => /the fight waits for the table/.test(message.content));
  assert.ok(told, "the table is not told that the fight waits");
});

await test("a hero who stands keeps the fight going as before", async () => {
  const { world } = await table({ down: false });
  const start = world.encounter().round;
  const rounds = closeTurns(world, 6);
  assert.ok(rounds.every(([round]) => round <= start + 6));
  assert.ok(!listRecentMessages(world.campaignId, 40).some((message) => /the fight waits for the table/.test(message.content)));
});

finish();
