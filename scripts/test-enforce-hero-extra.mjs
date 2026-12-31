// Goal 0, past the retry: what the hero does in a turn comes from THIS turn's
// declaration. The deed, its manner, duration, result and consequences are the
// story's; a separate deed of the hero's own is not: the older declaration made
// good first (r67 turn 61: "Ich trinke den Heiltrank" told as "Bjark öffnet die
// Truhe. Darin liegt eine kleine Flasche ..."), a repeat, a harder method.
//  - the claims reader's hero_extra kind (asked, with the player's words, of a
//    turn whose players declared a deed, out of a fight, and only of a telling
//    that has a sentence with the hero as its subject) sends the narrator back
//    once; nothing is cut on the reader's word.
//  - r67 turn 59 ("Ich öffne die Truhe" and a damage_object at the chest that
//    took no damage) is left alone: the call is harmless, and refusing it
//    risks a declared deed.
//  - nothing is sent back after a successful state-changing call of the
//    reply: the sheet and the story would part (a grant_item that went
//    through, then "Darin liegt ein Silberkelch" told again).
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

await test("r67 turn 59 as a whole turn: the harmless blow goes through, the method told alone passes, nothing is sent back", async () => {
  scene();
  const method = "Bjark zieht seine Schmiedezangen hervor und arbeitet vorsichtig an den Verschlüssen. Nach einigen Minuten gibt einer nach. Was tut ihr?";
  model.script([
    reply({ calls: [call("damage_object", { characterId: hero.id, weapon: "Longsword", material: "wood", size: "large", name: "Truhe 59", reason: "aufbrechen" })] }),
    reply({ text: method }),
  ]);
  model.claims([]);
  world.dice(15, 6);
  const dm = await model.turn(world, spokenLine(`Ich öffne die Truhe vorsichtig. (${n})`), hero.id, hero.userId);
  const told = model.requests.at(-1).messages.filter((entry) => entry.role === "tool").map((entry) => String(entry.content));
  assert.ok(!told.some((text) => /did not say they break/.test(text)), "the blow was refused");
  assert.ok(dm.content.includes("Schmiedezangen"), dm.content);
  assert.ok(!said(/not part of what their player declared/));
});

await test("nothing is sent back after a successful state-changing call of the reply (grant_item), or the sheet and the story part", async () => {
  scene();
  const told = "Bjark hebt den Deckel an. Darin liegt ein Silberkelch. Er steckt ihn ein.\n\nKael pfeift leise. Was tut ihr?".replace(/\\n/g, "\n");
  model.script([
    reply({ calls: [call("grant_item", { characterId: hero.id, items: [{ item: "Silver chalice", tags: [] }], reason: "aus der Truhe" })] }),
    reply({ text: told }),
  ]);
  model.claims([{ for: "Kael pfeift", claims: [{ kind: "hero_extra", actor: hero.id, quote: "Er steckt ihn ein" }] }]);
  const before = model.requests.length;
  const dm = await model.turn(world, spokenLine(`Ich öffne die Truhe. (${n})`), hero.id, hero.userId);
  assert.ok(!said(/not part of what their player declared/), "sent back after the item was granted");
  assert.equal(model.requests.length - before, 2);
  assert.ok(dm.content.includes("Silberkelch"), dm.content);
});

await test("the reader is told that words pointing back at the game master's offer or the previous deed count as declared", async () => {
  const { readerSystem } = await import("../src/lib/dm/claims-logic.ts");
  const system = readerSystem(["athletics"], false, false, null, false, false, false, false, true);
  assert.match(system, /only point back at something the game master offered or at the previous deed/);
  assert.match(system, /report only a deed that nothing in the words points to/);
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

await test("the word reader no longer carries a breaking flag, and damage_object is no gate of the words", async () => {
  const { WORD_READER_SYSTEM } = await import("../src/lib/dm/player-word-read.ts");
  assert.doesNotMatch(WORD_READER_SYSTEM, /breaks/);
  const blow = (name) => ai.invoke("damage_object", { characterId: hero.id, weapon: "Longsword", material: "wood", size: "large", name, reason: "x" });
  for (const [text, i] of [["Ja, genau das mache ich mit dem Schwert.", 1], ["Ich öffne die Truhe.", 2]]) {
    updateGameSettings(world.campaignId, { tableLanguage: "german" });
    world.say("dm", "Eine schwere Truhe steht am Ende des Gangs.");
    world.say("player", spokenLine(text), hero);
    model.words([{ ...DO, breaks: false }]);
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
