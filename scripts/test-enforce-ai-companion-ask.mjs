// r68/r69 long fights: the GM asked "Kael, was tust du in deinem Zug?" with
// request_player_input although Kael is played by the table (no human behind
// him). In a fight the ask reached nobody and cost a narration call; the
// answer now says to act for him with the tools.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { combatKit } from "./lib/enforce-combat.mjs";
import { aiEngine, fakeModel, call, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-ai-companion-ask");
const world = await openWorld({ gameSettings: { tableLanguage: "english", ttsEnabled: false } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const bjark = world.addHero({ name: "Bjark", class: "fighter", level: 3 });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 3, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);
const { listSheets } = await import("../src/lib/db/sheets.ts");
const kael = listSheets(world.campaignId).find((sheet) => sheet.name === "Kael");
const errorOf = (out) => out.error ?? out.result?.error ?? "";
const ASK = { characterIds: [kael.id], prompt: "Kael, was tust du in deinem Zug?" };

await test("an ask naming only the table's own companion is refused with what to do instead", async () => {
  world.say("dm", "Ein Räuber tritt aus dem Gebüsch.");
  const out = await ai.invoke("request_player_input", ASK);
  assert.match(errorOf(out), /Kael is played by the table/, JSON.stringify(out));
  assert.match(errorOf(out), /pc_attack/);
  assert.match(errorOf(out), /end_turn/);
});

await test("a hero's player named beside the companion still gets the floor", async () => {
  const out = await ai.invoke("request_player_input", { characterIds: [kael.id, bjark.id], prompt: "Was tut ihr?" });
  assert.equal(errorOf(out), "", JSON.stringify(out));
});

await test("in a fight on Kael's turn, the model's ask comes back as a refusal and the turn goes on with tools", async () => {
  world.dice([1]);
  world.dice([1, 20]);
  const started = await ai.invoke("start_encounter", { enemies: [{ monster: "bandit", count: 1 }], summary: "Räuber" });
  world.clearDice();
  assert.equal(started.ok ?? started.result?.ok, true, errorOf(started));
  model.script([
    reply({ calls: [call("request_player_input", ASK)] }),
    reply({ text: "Kael tritt vor und hält die Klinge bereit." }),
  ]);
  await model.turn(world, "Ich warte ab.", bjark.id, bjark.userId);
  const answers = model.requests.flatMap((request) => request.messages.filter((message) => message.role === "tool").map((message) => String(message.content)));
  assert.ok(answers.some((content) => /Kael is played by the table/.test(content)), answers.join("\n").slice(0, 800));
  assert.ok(model.requests.length >= 2, "the refusal gets a follow-up call");
  await world.invoke("end_encounter", { outcome: "truce" });
});

await test("(c) a refused far attack says whether the walk can happen this turn, so one try is enough", async () => {
  const kit = await combatKit(world);
  await kit.fight(1);
  const [foe] = world.enemies();
  kit.giveTurn(kael.id);
  ai.fresh();
  const send = () => ai.invoke("pc_attack", { characterId: kael.id, attacks: [{ targetEnemyId: foe.id, weapon: "Rapier" }] });
  // Too far for this turn's movement: 65 ft off. The refusal says it will not
  // happen and what is left to do, rather than "move there, then attack".
  kit.place(foe.id, 20, 5);
  kit.place(kael.id, 7, 5);
  const far = await send();
  const farText = JSON.stringify(far);
  assert.match(farText, /out of melee reach/, farText);
  assert.match(farText, /does not reach/, farText);
  assert.match(farText, /Dash/, farText);
  assert.match(farText, /30 ft/, farText);
  assert.doesNotMatch(farText, /cannot happen|Do not send/, farText);
  assert.doesNotMatch(farText, /move_token Kael there, then attack/, farText);
  // A 10 ft reach weapon 40 ft off needs 30 ft of walking: the old advice.
  const { checkPcAttackRange } = await import("../src/lib/dm/map-tools.ts");
  kit.place(foe.id, 15, 5);
  kit.place(kael.id, 7, 5);
  const whip = checkPcAttackRange(world.encounter().id, kael.id, foe.id, { ranged: false, rangeTiles: 0, reachTiles: 2, thrown: false });
  assert.match(JSON.stringify(whip), /move_token Kael there, then attack/, JSON.stringify(whip));
  // Close enough to walk and strike: the old advice stands.
  kit.place(foe.id, 20, 5);
  kit.place(kael.id, 14, 5);
  const near = await send();
  assert.match(JSON.stringify(near), /approach true/, JSON.stringify(near));
  assert.match(JSON.stringify(near), /move_token Kael there, then attack/, JSON.stringify(near));
  await kit.endFight();
});

await test("(4) add_companion refuses a name a sheet or a foe in the fight already bears", async () => {
  const again = await world.invoke("add_companion", { name: "kael", class: "fighter", race: "human", gender: "Male", level: 3, personality: "Loud.", kind: "party" });
  assert.match(errorOf(again), /already (?:a|an) .*named|already bears|already in use/i, JSON.stringify(again));
  const hero = await world.invoke("add_companion", { name: "Bjark", class: "fighter", race: "human", gender: "Male", level: 3, personality: "Loud.", kind: "guest" });
  assert.ok(errorOf(hero), JSON.stringify(hero));
  const kit = await combatKit(world);
  await kit.fight(1);
  const [foe] = world.enemies();
  const foeName = foe.displayName ?? foe.name;
  const foeTwin = await world.invoke("add_companion", { name: foeName, class: "fighter", race: "human", gender: "Male", level: 3, personality: "Loud.", kind: "guest" });
  assert.ok(errorOf(foeTwin), JSON.stringify(foeTwin));
  await kit.endFight();
  const fresh = await world.invoke("add_companion", { name: "Mira", class: "cleric", race: "human", gender: "Female", level: 3, personality: "Calm.", kind: "guest" });
  assert.equal(errorOf(fresh), "", JSON.stringify(fresh));
});

await test("(4) a name two sheets share resolves to the one whose turn it is", async () => {
  const { resolveSheetRef } = await import("../src/lib/dm/rolls.ts");
  const twin = world.addHero({ name: "Kael", class: "fighter", level: 3 });
  const kit = await combatKit(world);
  await kit.fight(1);
  const sheets = world.sheets();
  const byId = new Map(sheets.map((sheet) => [sheet.id, sheet]));
  kit.giveTurn(twin.id);
  assert.equal(resolveSheetRef("Kael", sheets, byId)?.id, twin.id, "the twin has the turn");
  kit.giveTurn(kael.id);
  assert.equal(resolveSheetRef("Kael", sheets, byId)?.id, kael.id, "the companion has the turn");
  await kit.endFight();
});

await finish();
