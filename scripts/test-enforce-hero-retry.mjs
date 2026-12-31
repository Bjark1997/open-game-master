// Goal 0 after a declared deed (r65c turns 51 and 55): the story tells the deed
// the player declared and what came of it. A second try the hero makes on their
// own ("Bjark versucht es erneut", "Bjark versucht, sie aufzubrechen") is sent
// back once to be told without it and handed back to the player; what the
// retelling still holds is cut.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-hero-retry");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
await aiEngine(world);
const { updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const { spokenLine } = await import("../src/lib/dm/speech.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);

const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: true };
const DO = { ...TALK, acts: true, asks: false };
let n = 0;
const scene = (words) => {
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  world.say("dm", "Eine schwere Truhe steht am Ende des Gangs.");
  model.words(words);
  model.claims([]);
  n += 1;
};

await test("a second try after the declared deed is sent back once and told without it", async () => {
  scene([DO]);
  const first = "Bjark greift nach dem eisernen Deckel der Truhe.";
  const retry = "Bjark versucht, sie mit seinen Händen aufzubrechen, aber das Schloss hält stand.";
  model.script([
    reply({ text: `${first} Die Truhe ist verschlossen. ${retry} Was tut ihr?` }),
    reply({ text: `${first} Die Truhe ist verschlossen. Kael pfeift leise. Was tut ihr?` }),
  ]);
  const dm = await model.turn(world, spokenLine(`Ich öffne die Truhe. (${n})`), hero.id, hero.userId);
  assert.ok(dm, "a narration was posted");
  assert.ok(!dm.content.includes("aufzubrechen"), dm.content);
  assert.ok(dm.content.includes("greift nach dem eisernen Deckel") && dm.content.includes("verschlossen"), dm.content);
  assert.equal(model.requests.length, 2, "one extra call");
  const sentBack = model.requests[1].messages.map((message) => String(message.content ?? "")).join("\n");
  assert.match(sentBack, /second try|try again|once more/i, sentBack);
});

await test("an escalation the retelling keeps is left standing, not cut", async () => {
  scene([DO]);
  const told = "Bjark greift nach dem eisernen Deckel. Die Truhe ist verschlossen. Bjark versucht, sie mit seinen Händen aufzubrechen, aber das Schloss hält stand. Was tut ihr?";
  model.script([reply({ text: told }), reply({ text: told })]);
  const dm = await model.turn(world, spokenLine(`Ich öffne die Truhe. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes("aufzubrechen"), dm.content);
});

await test("a retelling that keeps the second try has it cut at the end", async () => {
  scene([DO]);
  const told = "Der Riegel rutscht Bjarks Griff. Bjark versucht es erneut, aber der Stein gibt nicht nach. Kael zuckt mit den Schultern. Was tut ihr?";
  model.script([reply({ text: told }), reply({ text: told })]);
  const dm = await model.turn(world, spokenLine(`Ich schiebe den Riegel vor die Tür. (${n})`), hero.id, hero.userId);
  assert.ok(!dm.content.includes("erneut"), dm.content);
  assert.ok(dm.content.includes("Der Riegel rutscht Bjarks Griff") && dm.content.includes("Kael zuckt"), dm.content);
});

await test("the declared deed, its result and a companion's try are told as before", async () => {
  scene([DO]);
  const told = "Bjark tastet die Platte ab. Kael versucht es erneut mit dem Schloss. Bjark wischt sich den Schweiß von der Stirn. Was tut ihr?";
  model.script([reply({ text: told })]);
  const dm = await model.turn(world, spokenLine(`Ich sehe mich um. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes("tastet die Platte ab") && dm.content.includes("Kael versucht es erneut"), dm.content);
  assert.equal(model.requests.length, 1);
});

await test("an English line at the German table that asks for it again keeps the retry", async () => {
  scene([DO]);
  model.script([reply({ text: "Bjark zieht am Hebel. Es klemmt. Bjark versucht es erneut, und der Hebel gibt nach. Was tut ihr?" })]);
  const dm = await model.turn(world, spokenLine(`I try the lever again. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes("versucht es erneut"), dm.content);
  assert.equal(model.requests.length, 1);
});

await test("a line written in English gets no escalation sent back", async () => {
  scene([DO]);
  model.script([reply({ text: "Bjark greift nach dem Deckel. Die Truhe ist verschlossen. Bjark versucht, sie aufzubrechen, aber das Schloss hält. Was tut ihr?" })]);
  const dm = await model.turn(world, spokenLine(`I open the chest and look at the lock of it. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes("aufzubrechen"), dm.content);
  assert.equal(model.requests.length, 1);
});

await test("a retry the player asked for stays", async () => {
  scene([DO]);
  model.script([reply({ text: "Bjark versucht es erneut, und der Riegel schnappt ein. Was tut ihr?" })]);
  const dm = await model.turn(world, spokenLine(`Ich versuche es noch einmal. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes("versucht es erneut"), dm.content);
});

await test("a retry beside a deed nothing rolled still sends the deed to the dice", async () => {
  scene([DO]);
  const quote = "Bjark stemmt den schweren Deckel der Truhe auf";
  const claim = { kind: "settled", actor: hero.id, skill: "athletics", quote };
  model.claims([[claim], [claim]]);
  const told = `${quote}. Der Deckel knarrt. Bjark versucht es erneut, aber er klemmt. Was tut ihr?`;
  model.script([reply({ text: told }), reply({ text: `${quote}. Der Deckel knarrt. Was tut ihr?` }), reply({ text: "Der Deckel gibt nach. Was tut ihr?" })]);
  await model.turn(world, spokenLine(`Ich stemme die Truhe auf. (${n})`), hero.id, hero.userId);
  const said = (pattern) => model.requests.some((request) => request.messages.some((message) => pattern.test(String(message.content ?? ""))));
  assert.ok(said(/second try of their own/), `the retry was not sent back, requests: ${model.requests.length}`);
  assert.ok(model.requests.some((request) => request.messages.some((message) => /with no check this turn/.test(String(message.content)))), "the dice send-back was switched off");
});

await test("in a running fight a try again is the attack's result and stays", async () => {
  const { combatKit, TRAINED } = await import("./lib/enforce-combat.mjs");
  await combatKit(world);
  await world.beginFight([{ monster: "goblin" }], { heroFaces: { [hero.id]: 20 } });
  assert.ok(world.encounter(), "no fight");
  scene([DO]);
  const told = "Bjark schlägt zu und trifft. Der Goblin taumelt. Bjark versucht es erneut, aber der Hieb geht fehl. Was tut ihr?";
  model.script([reply({ text: told }), reply({ text: told })]);
  const before = model.requests.length;
  const dm = await model.turn(world, spokenLine(`Ich greife den Goblin an. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes("versucht es erneut"), dm.content);
  assert.ok(!model.requests.slice(before).some((request) => request.messages.some((message) => /second try of their own/.test(String(message.content)))), "sent back in a fight");
});

model.close();
world.close();
finish();
