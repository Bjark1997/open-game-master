// Frozen threat (open since r66): the players only talk, goblins stand three
// metres off and hostile, the narration says they attack. The send-back for
// that fight told the narrator to call start_encounter, but a fight the party
// starts is its heroes' blow and the talk-only gate refuses it; the way the
// world strikes first (ambush "enemies") was never offered, so every send-back
// cost a model call and changed nothing, for up to fifty turns.
// A fight the foes spring is the world's, never the hero's deed: the
// send-back for a talked-only turn names that way, and the refusal of a
// party-started fight in a talk turn points to it too. Initiative and
// surprise stay the server's dice.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, call, fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-foes-strike-while-talking");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const { spokenLine } = await import("../src/lib/dm/speech.ts");
const { getActiveEncounter } = await import("../src/lib/db/encounters.ts");
const { insertCampaignMessage } = await import("../src/lib/db/messages.ts");
const { allocateSeq } = await import("../src/lib/db/campaigns.ts");
const { talkedOnlyPrompt, fakeEncounterPrompt } = await import("../src/lib/dm/engine-boundary.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, maxHp: 40, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: true, asks: false };
const QUOTE = "Die Goblins ziehen ihre Klingen und stürzen sich auf Bjark";
const toolTexts = () => model.requests.flatMap((request) => request.messages ?? []).filter((entry) => entry.role === "tool").map((entry) => String(entry.content ?? ""));
const systemTexts = () => model.requests.flatMap((request) => request.messages ?? []).filter((entry) => entry.role === "user").map((entry) => String(entry.content ?? ""));

await test("the send-back of a fight told while the players only talked offers the foes' own strike", () => {
  const claims = [{ kind: "fight_start", quote: QUOTE }];
  assert.match(fakeEncounterPrompt(claims, true), /ambush "enemies"/);
  assert.doesNotMatch(fakeEncounterPrompt(claims, false), /ambush "enemies"/);
});

await test("players talk, goblins attack in the story: the fight starts in the same turn with the foes' ambush, no empty send-back", async () => {
  world.say("dm", "Drei Goblins stehen drei Meter entfernt und starren euch feindselig an.");
  model.words([TALK]);
  model.claims([{ for: "stürzen sich", claims: [{ kind: "fight_start", quote: QUOTE }] }]);
  model.script([
    reply({ text: `${QUOTE}.` }),
    reply({ calls: [call("start_encounter", { enemies: [{ monster: "goblin", count: 3 }], summary: "Die Goblins greifen an", ambush: "enemies" })] }),
    reply({ text: "Der Kampf bricht los: Stahl blitzt, und die Goblins sind auf Bjark zu." }),
  ]);
  await model.turn(world, spokenLine("Ich sage: Wir wollen keinen Streit, Freunde."), hero.id, hero.userId);
  await settleQueue(world.campaignId);
  assert.ok(getActiveEncounter(world.campaignId), "the fight is on the board");
  assert.ok(systemTexts().some((text) => /reads as a fight starting/.test(text) && /ambush "enemies"/.test(text)), "the send-back names the foes' strike");
  assert.ok(!toolTexts().some((text) => /only talked/.test(text)), "no refusal on the way");
  assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
});

await test("a party-started fight in a talk turn is refused with the way the foes strike, and that way goes through", async () => {
  world.say("dm", "Drei Goblins stehen drei Meter entfernt und starren euch feindselig an.");
  insertCampaignMessage({ campaignId: world.campaignId, seq: allocateSeq(world.campaignId), authorType: "player", userId: hero.userId, characterId: hero.id, content: spokenLine("Wir wollen keinen Streit, Freunde.") });
  model.words([TALK]);
  ai.fresh();
  const refused = await ai.invoke("start_encounter", { enemies: [{ monster: "goblin", count: 2 }], summary: "x" });
  const text = refused.error ?? refused.result?.error ?? "";
  assert.match(text, /only talked/);
  assert.match(text, /ambush "enemies"/);
  const sprung = await ai.invoke("start_encounter", { enemies: [{ monster: "goblin", count: 2 }], summary: "x", ambush: "enemies" });
  assert.doesNotMatch(sprung.error ?? sprung.result?.error ?? "", /only talked/);
  assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
});

const say = (line = "Wir wollen keinen Streit, Freunde.") => insertCampaignMessage({ campaignId: world.campaignId, seq: allocateSeq(world.campaignId), authorType: "player", userId: hero.userId, characterId: hero.id, content: spokenLine(line) });
const goblins = { enemies: [{ monster: "goblin", count: 2 }], summary: "x" };

await test("foes standing in plain view do not surprise the party: surprised none beats the ambush roll; a hidden ambush still rolls Stealth", async () => {
  say();
  model.words([TALK]);
  ai.fresh();
  const open = await ai.invoke("start_encounter", { ...goblins, ambush: "enemies", surprised: "none" });
  assert.equal(open.ok ?? true, true, open.error);
  assert.deepEqual(getActiveEncounter(world.campaignId).surprisedIds, []);
  assert.ok(!JSON.stringify(open).includes("Stealth"), "no Stealth was rolled for foes in plain view");
  assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
  const hidden = await ai.invoke("start_encounter", { ...goblins, ambush: "enemies" });
  assert.match(JSON.stringify(hidden), /Stealth/);
  assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
});

await test("the send-back and the refusal tell visible foes to add surprised none", () => {
  assert.match(fakeEncounterPrompt([{ kind: "fight_start", quote: QUOTE }], true), /surprised "none"/);
});

await test("a fight the foes open in a talk turn: a hero deed in the telling that follows is not let through", async () => {
  world.say("dm", "Drei Goblins stehen drei Meter entfernt und starren euch feindselig an.");
  say();
  const deed = "Bjark reißt sein Schwert heraus und springt hinter einen Felsen";
  const retold = "Die Goblins brüllen und die Klingen blitzen. Was tut Bjark?";
  model.words([TALK]);
  model.claims([
    { for: "stürzen sich", claims: [{ kind: "fight_start", quote: QUOTE }] },
    { for: "hinter einen Felsen", claims: [{ kind: "hero_acts", actor: hero.id, quote: deed }] },
  ]);
  model.script([
    reply({ text: `${QUOTE}.` }),
    reply({ calls: [call("start_encounter", { ...goblins, ambush: "enemies", surprised: "none" })] }),
    reply({ text: `${deed}. Die Goblins brüllen.` }),
    reply({ text: retold }),
  ]);
  const dm = await model.turn(world, spokenLine("Wir wollen keinen Streit, Freunde."), hero.id, hero.userId);
  await settleQueue(world.campaignId);
  // Sent back or cut, the deed is gone from what the players read.
  assert.ok(!dm?.content.includes("Felsen"), dm?.content);
  assert.ok(getActiveEncounter(world.campaignId), "the fight stands");
  assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
});

await test("surprised none only lifts the foes' ambush: the party's own ambush still rolls its Stealth", async () => {
  say("Ich schleiche mich an und lege den Hinterhalt.");
  model.words([{ ...TALK, acts: true, speaks: false }]);
  ai.fresh();
  const party = await ai.invoke("start_encounter", { ...goblins, ambush: "party", surprised: "none" });
  assert.match(JSON.stringify(party), /Stealth/);
  assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
});

await test("a fight the foes opened in a talk turn: a blow the hero suffers and the turn call stay, only the reader's hero deed goes", async () => {
  world.say("dm", "Drei Goblins stehen drei Meter entfernt und starren euch feindselig an.");
  say();
  const hit = "Der Goblin schlägt zu. Bjark wird am Arm getroffen und verliert Trefferpunkte. Bjark ist an der Reihe.";
  model.words([TALK]);
  model.claims([{ for: "stürzen sich", claims: [{ kind: "fight_start", quote: QUOTE }] }]);
  model.script([
    reply({ text: `${QUOTE}.` }),
    reply({ calls: [call("start_encounter", { ...goblins, ambush: "enemies", surprised: "none" })] }),
    reply({ text: hit }),
  ]);
  const dm = await model.turn(world, spokenLine("Wir wollen keinen Streit, Freunde."), hero.id, hero.userId);
  await settleQueue(world.campaignId);
  assert.ok(dm?.content.includes("Bjark wird am Arm getroffen") && dm.content.includes("Bjark ist an der Reihe"), dm?.content);
  assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
});

await test("a bare threat in a talk turn starts no fight and calls no tool", async () => {
  world.say("dm", "Drei Goblins stehen drei Meter entfernt und starren euch feindselig an.");
  say();
  model.words([TALK]);
  model.claims([]);
  model.script([reply({ text: "Die Goblins knurren leise und rühren sich nicht. Was tut Bjark?" })]);
  await model.turn(world, spokenLine("Wir wollen keinen Streit, Freunde."), hero.id, hero.userId);
  await settleQueue(world.campaignId);
  assert.equal(getActiveEncounter(world.campaignId), null);
  assert.ok(!model.requests.some((request) => (request.messages ?? []).some((entry) => (entry.tool_calls ?? []).length)), "no tool was called");
});

model.close();
world.close();
finish();
