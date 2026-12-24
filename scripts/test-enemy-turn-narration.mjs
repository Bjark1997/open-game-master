// A fight turn that ends the player's turn with pc_attack(endTurn) and then
// plays the enemy the result names (take_action dash, move_token) stops on
// the ask before a character's opportunity attack when that walk leaves their
// reach: the turn is parked, tells nothing, and writes no message (play log
// K5#25). A line another player posted meanwhile ran a turn whose history went
// "Sharn" then "Sera", the miss, the dash and the walk missing, and the beat
// was told later above that line (K5#26). The table's next turn now waits for
// the card, whose clock answers it, and then reads the beat that was told.
import assert from "node:assert/strict";
import { call } from "./lib/enforce-campaign.mjs";
import { combatKit, TRAINED } from "./lib/enforce-combat.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { call as modelCall, fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";
import { openWorld } from "./lib/enforce-world.mjs";

const { test, finish } = suite("test-enemy-turn-narration");
const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: "german" } });
const kit = await combatKit(world);
const model = await fakeModel();
model.pointAt(world);
const { listOpenPendingRolls, getLatestDmTurnId, getDmTurn } = await import("../src/lib/db/dm-turns.ts");
const messages = await import("../src/lib/db/messages.ts");
const campaigns = await import("../src/lib/db/campaigns.ts");
const { requestDmTurn } = await import("../src/lib/dm/loop.ts");
const { claimNarrationSeq } = await import("../src/lib/dm/narration-slot.ts");
const { subscribe } = await import("../src/lib/events.ts");
const route = { ask: await world.route("campaigns/[campaignId]/pending-rolls/[pendingRollId]/opportunity") };

const gear = { class: "fighter", level: 5, maxHp: 44, abilities: { str: 16 }, proficiencies: TRAINED, equipment: [{ name: "Longsword", qty: 1, equipped: true }] };
const sharnUser = world.addUser("sharn");
const seraUser = world.addUser("sera");
const sharn = world.addHero({ user: sharnUser, name: "Sharn", ...gear });
const sera = world.addHero({ user: seraUser, name: "Sera", ...gear });
// Both players are at the table, so the card runs on a clock.
subscribe(world.campaignId, () => {}, sharnUser.id);
subscribe(world.campaignId, () => {}, seraUser.id);

const asks = () => listOpenPendingRolls(world.campaignId).filter((pending) => pending.parkedFor === "opportunity");
const told = () => messages.listRecentMessages(world.campaignId, 60).filter((entry) => entry.authorType === "dm");

// Sharn's swing ends his turn; the model plays Grumk, who walks out of
// Sharn's reach, and the walk waits on Sharn's card.
async function stage(narrations) {
  await kit.endFight();
  await kit.fight(1, { enemyFace: 10, heroFaces: { [sharn.id]: 19, [sera.id]: 5 } });
  const [enemy] = world.enemies();
  kit.setEnemy(enemy.id, { maxHp: 400, currentHp: 400, ac: 15 });
  kit.place(sharn.id, 5, 5);
  kit.place(sera.id, 2, 2);
  kit.place(enemy.id, 5, 6);
  model.script([
    reply({ calls: [modelCall("pc_attack", { characterId: sharn.id, targetEnemyId: enemy.id, endTurn: true })] }),
    reply({ calls: [modelCall("take_action", { enemyId: enemy.id, action: "dash" })] }),
    reply({ calls: [modelCall("move_token", { token: enemy.id, x: 2, y: 9 })] }),
    ...narrations.map((text) => reply({ text })),
  ]);
  world.dice(3);
  const before = told().length;
  await model.turn(world, "Ich schlage nach Grumk und beende meinen Zug.", sharn.id, sharnUser.id);
  world.clearDice();
  await settleQueue(world.campaignId);
  assert.equal(told().length, before, "the parked turn has told nothing yet");
  assert.equal(asks().length, 1, "the walk waits on Sharn's card");
  assert.ok(asks()[0].carry.ask.deadline, "with a clock, as another player is here");
  return getLatestDmTurnId(world.campaignId);
}

async function answerCard() {
  world.signIn(sharnUser);
  const out = await call(route.ask, "POST", { strike: false }, { campaignId: world.campaignId, pendingRollId: asks()[0].id });
  assert.equal(out.status, 200, JSON.stringify(out.json));
  await settleQueue(world.campaignId);
}

await test("The enemy's own calls end on the card, and the narration comes once it is answered", async () => {
  const turnId = await stage(["Sharns Klinge schneidet nur Luft, und Grumk stürmt brüllend über den Hof."]);
  assert.equal(getDmTurn(turnId).status, "awaiting_rolls");
  await answerCard();
  assert.equal(getDmTurn(turnId).status, "done");
  assert.match(told().at(-1).content, /Grumk stürmt/);
});

await test("A line posted while the card is open waits for it, and its turn reads the beat the parked turn told", async () => {
  const turnId = await stage(["Der Hieb verfehlt, doch Grumk rennt quer durch den Hof auf Sera zu.", "Sera hebt den Schild und wartet ab."]);
  const asked = model.requests.length;
  // As the actions route posts a line: the narration claims the seq before it.
  claimNarrationSeq(world.campaignId);
  const seq = campaigns.allocateSeq(world.campaignId);
  messages.insertCampaignMessage({ campaignId: world.campaignId, seq, authorType: "player", userId: seraUser.id, characterId: sera.id, content: "Ich warte ab." });
  requestDmTurn(world.campaignId);
  await settleQueue(world.campaignId);
  assert.equal(model.requests.length, asked, "no turn ran under the open card");
  assert.equal(getDmTurn(turnId).status, "awaiting_rolls");
  await answerCard();
  await settleQueue(world.campaignId);
  const [beat, next] = told().slice(-2);
  assert.match(beat.content, /Grumk rennt/, "the parked turn's beat is told");
  assert.match(next.content, /Sera hebt den Schild/, "then Sera's line is answered");
  assert.ok(beat.seq < seq, "the beat sits above the line it was told before");
  const last = model.requests.at(-1).messages;
  assert.ok(last.some((entry) => entry.role === "assistant" && String(entry.content).includes("Grumk rennt")), "Sera's turn reads the beat before it");
});

model.close();
world.close();
finish();
