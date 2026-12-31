// Goal 0, past the retry: what the hero does in a turn comes from THIS turn's
// declaration. The deed, its manner, duration, result and consequences are the
// story's; a separate deed of the hero's own is not: the older declaration made
// good first (r67 turn 61: "Ich trinke den Heiltrank" told as "Bjark öffnet die
// Truhe. Darin liegt eine kleine Flasche ..."), a repeat, a harder method.
//  - the claims reader's hero_extra kind (asked, with the player's words, of a
//    turn whose players declared a deed, out of a fight, and only of a telling
//    that has a sentence with the hero as its subject) sends the narrator back
//    once; nothing is cut on the reader's word.
//  - damage_object (r67 turn 59: "Ich öffne die Truhe" and a blow at the
//    chest) is refused for a hero whose player's words, as read, neither break
//    a thing nor attack.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, call, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-hero-extra");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const { updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const { spokenLine } = await import("../src/lib/dm/speech.ts");
const { heroExtraPrompt } = await import("../src/lib/dm/engine-boundary.ts");
const { combatKit } = await import("./lib/enforce-combat.mjs");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);
const kael = world.sheet(joined.result.characterId);

const DO = { acts: true, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: false };
let n = 0;
const scene = (words = DO) => {
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  world.say("dm", "Eine schwere Truhe steht am Ende des Gangs.");
  model.words([words]);
  n += 1;
};
const said = (pattern) => model.requests.some((request) => request.messages.some((message) => pattern.test(String(message.content ?? ""))));
const asked = () => model.readerRequests.map((request) => JSON.stringify(request.messages)).filter((text) => /hero_extra/.test(text)).length;

const T61 = "Bjark öffnet die Truhe. Darin liegt eine kleine Flasche. Er hebt sie auf und trinkt.\\n\\nKael starrt ihn an. Was tut ihr?".replace(/\\n/g, "\n");
const RETOLD = "Die kleine Flasche liegt in der Truhe. Kael starrt sie an. \"Willst du das wirklich?\" Was tut ihr?";

await test("r67 turn 61: an earlier declaration made good first is sent back once, and the retelling stands", async () => {
  scene();
  model.script([reply({ text: T61 }), reply({ text: RETOLD })]);
  model.claims([{ for: "Kael starrt ihn an", claims: [{ kind: "hero_extra", actor: hero.id, quote: "Bjark öffnet die Truhe" }] }]);
  const dm = await model.turn(world, spokenLine(`Ich trinke den Heiltrank. (${n})`), hero.id, hero.userId);
  assert.ok(said(new RegExp(heroExtraPrompt("Bjark", "Bjark öffnet die Truhe").slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))), "no send-back");
  assert.ok(!dm.content.includes("öffnet die Truhe") && dm.content.includes("Willst du das wirklich"), dm.content);
});

await test("a retelling that keeps it is left as told (the reader's word is never a cut), and not sent back twice", async () => {
  scene();
  model.script([reply({ text: T61 }), reply({ text: T61 })]);
  model.claims([
    { for: "Kael starrt ihn an", claims: [{ kind: "hero_extra", actor: hero.id, quote: "Bjark öffnet die Truhe" }] },
    { for: "Kael starrt ihn an", claims: [{ kind: "hero_extra", actor: hero.id, quote: "Bjark öffnet die Truhe" }] },
  ]);
  const before = model.requests.length;
  const dm = await model.turn(world, spokenLine(`Ich trinke den Heiltrank. (${n})`), hero.id, hero.userId);
  assert.ok(dm.content.includes("Bjark öffnet die Truhe"), dm.content);
  assert.equal(model.requests.length - before, 2, "one send-back, no more");
});

await test("controls: the declared deed with its manner and result, and a companion's deed, are not claimed", async () => {
  scene();
  const told = "Bjark zieht seine Schmiedezangen hervor und arbeitet vorsichtig an den Verschlüssen. Nach einigen Minuten gibt einer nach. Kael schleicht zur Tür und lauscht. Was tut ihr?";
  model.script([reply({ text: told })]);
  model.claims([{ for: "Kael schleicht", claims: [{ kind: "hero_extra", actor: kael.id, quote: "Kael schleicht zur Tür" }] }]);
  const before = model.requests.length;
  const dm = await model.turn(world, spokenLine(`Ich öffne die Truhe. (${n})`), hero.id, hero.userId);
  assert.equal(model.requests.length - before, 1, "sent back for a companion's deed");
  assert.ok(dm.content.includes("Schmiedezangen"), dm.content);
});

await test("the kind is asked with the player's words, and only of a telling with a sentence the hero is the subject of", async () => {
  scene();
  model.script([reply({ text: "Die Truhe knarrt. Kael lauscht. Was tut ihr?" })]);
  model.claims([]);
  const before = asked();
  await model.turn(world, spokenLine(`Ich öffne die Truhe. (${n})`), hero.id, hero.userId);
  assert.equal(asked(), before, "asked of a telling no sentence of which has the hero for its subject");
  scene();
  model.script([reply({ text: "Bjark packt den Deckel. Kael lauscht. Was tut ihr?" })]);
  model.claims([]);
  await model.turn(world, spokenLine(`Ich öffne die Truhe. (${n})`), hero.id, hero.userId);
  assert.ok(asked() > before, "not asked");
  const last = model.readerRequests.map((request) => JSON.stringify(request.messages)).findLast((text) => /hero_extra/.test(text));
  assert.match(last, /Ich öffne die Truhe/, "the player's words did not travel with the question");
});

await test("a turn the players only talked is the hero_acts reader's: hero_extra is not asked", async () => {
  scene({ ...DO, acts: false, asks: true });
  model.script([reply({ text: "Bjark packt den Deckel. Kael lauscht. Was tut ihr?" }), reply({ text: "Kael lauscht. Was tut ihr?" })]);
  model.claims([]);
  const before = asked();
  await model.turn(world, spokenLine(`Wir könnten die Truhe öffnen, was meinst du? (${n})`), hero.id, hero.userId);
  assert.equal(asked(), before);
});

await test("damage_object for a hero whose player said 'open', not 'break', is refused; breaking and attacking, and an unread line, pass", async () => {
  const blow = (name) => ai.invoke("damage_object", { characterId: hero.id, weapon: "Longsword", material: "wood", size: "large", name, reason: "aufbrechen" });
  const errorOf = (out) => out.error ?? out.result?.error ?? "";
  const say = (text, reading) => {
    updateGameSettings(world.campaignId, { tableLanguage: "german" });
    world.say("dm", "Eine schwere Truhe steht am Ende des Gangs.");
    world.say("player", spokenLine(text), hero);
    model.words(reading ? [reading] : []);
    ai.fresh();
  };
  say("Ich öffne die Truhe.", { ...DO, breaks: false });
  const refused = await blow("Truhe eins");
  assert.equal(refused.ok ?? false, false, JSON.stringify(refused));
  assert.match(errorOf(refused), /did not say|only said|not .*break/i, errorOf(refused));
  say("Ich schlage die Truhe auf.", { ...DO, breaks: true });
  world.dice(15, 6);
  assert.equal((await blow("Truhe zwei")).ok, true);
  say("Ich greife die Truhe an.", { ...DO, attacks: true, breaks: false });
  world.dice(15, 6);
  assert.equal((await blow("Truhe drei")).ok, true);
  say("Ich öffne die Truhe mit dem Schlüssel.", DO);
  world.dice(15, 6);
  assert.equal((await blow("Truhe vier")).ok, true, "a reading without the flag must never block");
});

await test("r67 turn 59 as a whole turn: the blow is refused, the method told alone passes, nothing is sent back", async () => {
  scene({ ...DO, breaks: false });
  const method = "Bjark zieht seine Schmiedezangen hervor und arbeitet vorsichtig an den Verschlüssen. Nach einigen Minuten gibt einer nach. Was tut ihr?";
  model.script([
    reply({ calls: [call("damage_object", { characterId: hero.id, weapon: "Longsword", material: "wood", size: "large", name: "Truhe 59", reason: "aufbrechen" })] }),
    reply({ text: method }),
  ]);
  model.claims([]);
  const dm = await model.turn(world, spokenLine(`Ich öffne die Truhe vorsichtig. (${n})`), hero.id, hero.userId);
  const told = model.requests.at(-1).messages.filter((entry) => entry.role === "tool").map((entry) => String(entry.content));
  assert.ok(told.some((text) => /did not say they break/.test(text)), told.join("\n"));
  assert.ok(dm.content.includes("Schmiedezangen"), dm.content);
  assert.ok(!said(/not part of what their player declared/));
});

await test("the reader's rules, with and without a bond, let hero_extra measure the narration against the player's words, starting like the base rule", async () => {
  const { readerSystem, readerAdditions } = await import("../src/lib/dm/claims-logic.ts");
  const plain = { speakers: false, alongside: false, bonds: null, attempts: false, arrivals: false, clock: false };
  const measure = /For hero_extra: the Player's words are the measure of what was declared; the claim and its quote still come from the narration\./;
  for (const bonds of [null, "romance"]) {
    const system = readerSystem(["athletics"], false, false, bonds, false, false, false, false, true);
    assert.match(system, measure, `bonds ${bonds}`);
    assert.doesNotMatch(readerSystem(["athletics"], false, false, bonds), measure);
    const added = readerAdditions({ ...plain, bonds, heroExtra: true });
    assert.match(added, measure, "not carried in the shared-prefix path");
    assert.match(added, /- A passage headed "Player's words"/, "the rule must begin like the base rule");
    assert.equal(readerAdditions({ ...plain, bonds }).includes("hero_extra"), false);
  }
  assert.match(readerSystem(["athletics"], false, false, null, false, false, false, false, true), /every deed the words name counts|Every deed the words name counts as declared, also several in a row/i);
});

await test("hero_extra is asked only against words the kept reading found a deed in: no line, a card, a lead's direction, a whisper, a fight", async () => {
  const { declaredDeedWords } = await import("../src/lib/dm/player-word.ts");
  const { insertCampaignMessage } = await import("../src/lib/db/messages.ts");
  const { allocateSeq } = await import("../src/lib/db/campaigns.ts");
  const { LEAD_NOTE_PREFIX } = await import("../src/lib/campaign-types.ts");
  const turn = { actor: "ai" };
  const post = (content, extra = {}) => insertCampaignMessage({ campaignId: world.campaignId, seq: allocateSeq(world.campaignId), authorType: "player", userId: hero.userId, characterId: hero.id, content, ...extra });
  const begin = (reading) => {
    updateGameSettings(world.campaignId, { tableLanguage: "german" });
    world.say("dm", "Eine schwere Truhe steht am Ende des Gangs.");
    model.words(reading ? [reading] : []);
  };
  // No player line: an opening, or a turn the DM starts on its own.
  begin();
  assert.equal(declaredDeedWords(world.campaignId, turn), null);
  // A line with a kept reading that finds a deed.
  post("Ich gehe zur Tür und öffne sie.");
  model.words([DO]);
  const { readWords } = await import("../src/lib/dm/player-word-read.ts");
  const campaign = (await import("../src/lib/db/campaigns.ts")).getCampaignById(world.campaignId);
  await readWords(campaign, "Ich gehe zur Tür und öffne sie.");
  assert.equal(declaredDeedWords(world.campaignId, turn), "Ich gehe zur Tür und öffne sie.");
  assert.equal(declaredDeedWords(world.campaignId, { ...turn, playerWhisperIds: ["w1"] }), null, "a whisper turn");
  assert.equal(declaredDeedWords(world.campaignId, { actor: "player" }), null, "not the AI's turn");
  // The lead's direction.
  world.say("system", `${LEAD_NOTE_PREFIX} the party goes through the door.`);
  assert.equal(declaredDeedWords(world.campaignId, turn), null, "a lead's direction");
  // A Hand card.
  begin();
  post("Ich öffne die Truhe vorsichtig.", { intent: { card: "basic", action: "dodge" } });
  assert.equal(declaredDeedWords(world.campaignId, turn), null, "a card");
});

await test("the word reader's flag for breaking covers a shot rope, a cut net, a kick at the door and going on again", async () => {
  const { WORD_READER_SYSTEM } = await import("../src/lib/dm/player-word-read.ts");
  for (const phrase of ["I shoot the rope", "I cut through the net", "Ich schlage gegen die Tür", "nochmal", "weiter, bis sie nachgibt"]) {
    assert.ok(WORD_READER_SYSTEM.includes(phrase), phrase);
  }
});

await test("damage_object passes for words read as breaking (a rope shot, a net cut, again), whatever they name", async () => {
  const blow = (name) => ai.invoke("damage_object", { characterId: hero.id, weapon: "Longsword", material: "wood", size: "large", name, reason: "x" });
  for (const [text, i] of [["Ich schieße auf das Seil.", 1], ["Ich schneide das Netz durch.", 2], ["Ich schlage gegen die Tür.", 3], ["Ich versuche es nochmal, weiter, bis sie nachgibt.", 4]]) {
    updateGameSettings(world.campaignId, { tableLanguage: "german" });
    world.say("dm", "Eine schwere Truhe steht am Ende des Gangs.");
    world.say("player", spokenLine(text), hero);
    model.words([{ ...DO, breaks: true }]);
    ai.fresh();
    world.dice(15, 6);
    assert.equal((await blow(`Ding ${i}`)).ok, true, text);
  }
});

await test("in a fight the kind is not asked and nothing is sent back", async () => {
  await combatKit(world);
  await world.beginFight([{ monster: "goblin" }], { heroFaces: { [hero.id]: 20 } });
  assert.ok(world.encounter(), "no fight");
  scene();
  model.script([reply({ text: "Bjark schlägt zu und trifft. Der Goblin taumelt. Bjark schlägt erneut zu. Was tut ihr?" })]);
  model.claims([{ for: "Goblin taumelt", claims: [{ kind: "hero_extra", actor: hero.id, quote: "Bjark schlägt erneut zu" }] }]);
  const before = asked();
  const requests = model.requests.length;
  await model.turn(world, spokenLine(`Ich greife den Goblin an. (${n})`), hero.id, hero.userId);
  assert.equal(asked(), before, "asked in a fight");
  assert.equal(model.requests.length - requests, 1);
});

model.close();
world.close();
finish();
