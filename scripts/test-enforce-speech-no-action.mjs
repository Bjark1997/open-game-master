// The GM never acts for the player's character: when the player only speaks,
// suggests or asks, the character does nothing (owner rule 2026-12-29, r54
// records: "ich würde sagen aufbrechen ist eine gute idee, nur wie" had Bjark
// roll an attack on the gate; "... ob die wachen einen schlüssel haben,
// oder?" had a group Perception check and the hero pull a ring from a pocket).
// One call-time gate (player-word.ts speechNoDeed, ai-gate.ts) refuses a call
// that has a player's character do something while the reading of this turn's
// lines (the one kept player_word read, taken through prepareWordFor) says no
// deed was declared. The tool list never changes. Held in every table
// language: the reading is the utility model's, scripted here, never a word
// list. Unknown reading: allowed. A deed declared: carried out. Companions the
// AI plays are not governed; the engine's own calls skip the gate.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, call, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-speech-no-action");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const { insertCampaignMessage } = await import("../src/lib/db/messages.ts");
const { allocateSeq, updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const { listRecentRolls } = await import("../src/lib/db/rolls.ts");
const { spokenLine } = await import("../src/lib/dm/speech.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);
const kael = world.sheet(joined.result.characterId);

const post = (sheet, content) =>
  insertCampaignMessage({ campaignId: world.campaignId, seq: allocateSeq(world.campaignId), authorType: "player", userId: sheet.userId, characterId: sheet.id, content });
const SPEAKS = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: true };
const DEED = { ...SPEAKS, acts: true, speaks: false };
const errorOf = (out) => out.error ?? out.result?.error ?? "";
const count = () => listRecentRolls(world.campaignId, 80).length;
function scene(language, content, reading, { said = true } = {}) {
  updateGameSettings(world.campaignId, { tableLanguage: language });
  world.say("dm", "Das Tor ist verriegelt. Kael fragt: Das Tor aufbrechen, oder warten?");
  post(hero, said ? spokenLine(content) : content);
  model.words(reading ? [reading] : []);
  ai.fresh();
}
let gates = 0;
const gate = () => ai.invoke("damage_object", { characterId: hero.id, weapon: "Longsword", material: "wood", size: "large", name: `Tor ${(gates += 1)}`, reason: "aufbrechen" });

const TALK = {
  german: ["ich würde sagen aufbrechen ist eine gute idee, nur wie", "Ich greife das Tor mit dem Schwert an und breche es auf."],
  french: ["je dirais que forcer la porte est une bonne idée, mais comment ?", "Je frappe la porte avec mon épée pour la forcer."],
  spanish: ["yo diría que forzar la puerta es buena idea, pero ¿cómo?", "Golpeo la puerta con mi espada para forzarla."],
  italian: ["direi che sfondare è una buona idea, ma come?", "Colpisco il portone con la spada per sfondarlo."],
  russian: ["я бы сказал, что выломать дверь — хорошая идея, но как?", "Я бьюсь мечом в ворота, чтобы выломать их."],
};

for (const [language, [talk, deed]] of Object.entries(TALK)) {
  await test(`${language}: a suggestion in the Say box rolls no blow at the gate; the refusal is plain, nothing is rolled`, async () => {
    scene(language, talk, SPEAKS);
    const before = count();
    const out = await gate();
    assert.equal(out.ok ?? false, false, JSON.stringify(out));
    assert.match(errorOf(out), /only (?:talked|spoke|asked|suggested)/i);
    assert.equal(out.result?.retry ?? out.retry, true);
    assert.equal(count(), before, "a blow was rolled for a hero whose player only spoke");
    // Nor a group check for the player's hero, nor the party walked.
    assert.match(errorOf(await ai.invoke("group_check", { characterIds: [hero.id, kael.id], skill: "perception", dc: 12 })), /only (?:talked|spoke|asked|suggested)/i);
    assert.match(errorOf(await ai.invoke("request_roll", { characterId: hero.id, kind: "skill_check", skill: "perception", difficulty: "moderate" })), /only (?:talked|spoke|asked|suggested)/i);
    assert.match(errorOf(await ai.invoke("move_party", { name: "Gang hinter dem Tor", visionClear: false, layoutDescription: "Ein enger Gang." })), /says the party goes/);
    assert.equal(count(), before);
    assert.equal(model.wordRequests.length, 1, "the words are read once and the reading kept");
  });

  await test(`${language}: the same hero's declared deed is carried out`, async () => {
    scene(language, deed, DEED, { said: false });
    world.dice(15, 6);
    const out = await gate();
    assert.equal(out.ok, true, errorOf(out));
  });

  await test(`${language}: with no reading kept the call goes ahead (never blocks on uncertainty), and no extra read is made`, async () => {
    // A text never read before: a reading is kept per text.
    scene(language, `${talk} (noch nicht gelesen)`, null);
    world.dice(15, 6);
    const out = await gate();
    assert.equal(out.ok, true, errorOf(out));
    assert.ok(model.wordRequests.length <= 1);
  });
}

await test("english: a suggestion in the Say box is read and refused; a deed typed as done is carried out with no read", async () => {
  scene("english", "I'd say breaking it down is a good idea, but how?", SPEAKS);
  assert.match(errorOf(await gate()), /only talked/);
  assert.equal(model.wordRequests.length, 1);
  scene("english", "I smash the gate open with my sword.", DEED, { said: false });
  world.dice(15, 6);
  assert.equal((await gate()).ok, true);
  assert.equal(model.wordRequests.length, 0, "English's own first person needs no reader");
});

await test("a companion the AI plays is rolled for whatever the player said", async () => {
  scene("german", "Kael, bleib hinter mir, wenn wir reingehen.", SPEAKS);
  world.dice(14, 12);
  const out = await ai.invoke("request_roll", { characterId: kael.id, kind: "skill_check", skill: "perception", difficulty: "moderate" });
  assert.equal(out.ok, true, errorOf(out));
});

await test("a question put to the companion rolls no Persuasion against him for the player; an attempt does", async () => {
  scene("german", "Kael, was meinst du, sollen wir warten?", { ...SPEAKS, asks: true });
  const before = count();
  assert.match(errorOf(await ai.invoke("request_roll", { characterId: hero.id, kind: "skill_check", skill: "persuasion", difficulty: "moderate" })), /only asked a question or listened/);
  assert.equal(count(), before);
  scene("german", "Kael, bitte, wir müssen jetzt rein, überzeug dich selbst davon, ich bitte dich.", { ...SPEAKS, asks: false });
  world.dice(14);
  const out = await ai.invoke("request_roll", { characterId: hero.id, kind: "skill_check", skill: "persuasion", difficulty: "moderate" });
  assert.equal(out.ok, true, errorOf(out));
});

await test("a look around is answered with a Perception check", async () => {
  scene("german", "Ich schaue mich um.", { ...SPEAKS, speaks: false, looks: true });
  world.dice(14);
  const out = await ai.invoke("request_roll", { characterId: hero.id, kind: "skill_check", skill: "perception", difficulty: "moderate" });
  assert.equal(out.ok, true, errorOf(out));
});

await test("the engine's own calls skip the gate", async () => {
  scene("german", "ich würde sagen aufbrechen ist eine gute idee, nur wie", SPEAKS);
  world.dice(15, 6);
  const out = await world.invoke("damage_object", { characterId: hero.id, weapon: "Longsword", material: "wood", size: "large", name: "Tor der Burg", reason: "x" });
  assert.equal(out.ok, true, errorOf(out));
});

await test("a whole turn: the refused blow is told to the model, the words-only narration passes, one read", async () => {
  world.say("dm", "Das Tor ist verriegelt. Kael fragt: Das Tor aufbrechen, oder warten?");
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  const safe = "Kael sieht zum Tor hinauf. \"Mit der Schulter wird das nichts\", murmelt er. \"Wir brauchen einen Rammbock oder einen Schlüssel.\" Was tut Bjark?";
  model.script([
    reply({ calls: [call("damage_object", { characterId: hero.id, weapon: "Longsword", material: "wood", size: "large", name: "Tor des Wachpostens", reason: "aufbrechen" })] }),
    reply({ text: safe }),
  ]);
  model.words([SPEAKS]);
  const before = count();
  const message = await model.turn(world, spokenLine("ich würde sagen aufbrechen ist eine gute idee, nur wie"), hero.id, hero.userId);
  assert.equal(message.content, safe);
  assert.equal(count(), before);
  const told = model.requests.at(-1).messages.filter((entry) => entry.role === "tool").map((entry) => String(entry.content));
  assert.ok(told.some((text) => /only (?:talked|spoke|asked|suggested)/i.test(text)), told.join("\n"));
  assert.ok(model.wordRequests.length <= 1, `reads: ${model.wordRequests.length}`);
  assert.doesNotMatch(message.content, /Klinge prallt/);
});

model.close();
world.close();
finish();
