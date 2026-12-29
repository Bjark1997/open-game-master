// A suggestion, a question or an agreement to a companion's proposal does
// nothing for the player's hero (owner rule 2026-12-29, r55 records):
//   "Gut, wir machen es so, wie du sagst." -> the blade bounced off the door;
//   "ich würde sagen wir rennen einfach rein und hauen alles um, oder?" ->
//   the rush told and start_encounter twice; "ich würde vorschlagen wir gehen
//   direkt zum turm" -> move_party twice (a verb of going and a place stood in
//   it); "wir könnten ihm ja etwas gold anbieten" -> Bjark shook gold out.
// The one reading of the table's lines (player-word.ts) decides in every
// language: no deed in it, then no call that has the hero act (start_encounter
// the party starts, move_party, travel, a thing used or handled) goes through,
// and a narration that told the deed anyway is sent back to be told again
// without it, never to the dice or the map. A fight the foes spring
// (ambush "enemies") and a deed the player declared are untouched.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, call, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-talk-no-deed");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const { insertCampaignMessage } = await import("../src/lib/db/messages.ts");
const { allocateSeq, updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const { spokenLine } = await import("../src/lib/dm/speech.ts");
const { talkedOnlyPrompt } = await import("../src/lib/dm/engine-boundary.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);

const post = (sheet, content) =>
  insertCampaignMessage({ campaignId: world.campaignId, seq: allocateSeq(world.campaignId), authorType: "player", userId: sheet.userId, characterId: sheet.id, content });
const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: true, asks: false };
const GO = { ...TALK, acts: true, moves: true, speaks: false };
const errorOf = (out) => out.error ?? out.result?.error ?? "";
const scene = (language, content, reading) => {
  updateGameSettings(world.campaignId, { tableLanguage: language });
  world.say("dm", "Kael sagt: Wir müssen durch diese Tür.");
  post(hero, spokenLine(content));
  model.words(reading ? [reading] : []);
  ai.fresh();
};

// One line per table language: an agreement, a suggestion with a verb of going
// and a place in it, and a question. None says the hero does a thing.
const LINES = {
  german: ["Gut, wir machen es so, wie du sagst.", "ich würde vorschlagen wir gehen direkt zum Turm, auch wenn's gefährlich ist"],
  french: ["D'accord, on fait comme tu dis.", "je propose qu'on aille directement à la tour, même si c'est dangereux"],
  spanish: ["Bien, lo hacemos como dices.", "propongo que vayamos directamente a la torre, aunque sea peligroso"],
  italian: ["Va bene, facciamo come dici.", "propongo di andare direttamente alla torre, anche se è pericoloso"],
  russian: ["Хорошо, сделаем так, как ты говоришь.", "я предлагаю пойти прямо к башне, даже если это опасно"],
  english: ["Fine, we do it the way you say.", "I would suggest we go straight to the tower, even if it is dangerous"],
};

for (const [language, [agree, suggest]] of Object.entries(LINES)) {
  await test(`${language}: an agreement or a suggestion starts no fight, moves nobody, travels nowhere, uses and handles nothing`, async () => {
    scene(language, agree, TALK);
    const fight = { enemies: [{ monster: "goblin", count: 2 }], summary: "Sie rennen ins Tor" };
    assert.match(errorOf(await ai.invoke("start_encounter", fight)), /only talked/);
    scene(language, suggest, TALK);
    assert.match(errorOf(await ai.invoke("move_party", { name: "Der Turm", visionClear: false, layoutDescription: "Ein Turm." })), /says the party goes/);
    assert.match(errorOf(await ai.invoke("travel", { to: "Der Turm" })), /says the party goes/);
    assert.match(errorOf(await ai.invoke("use_item", { characterId: hero.id, item: "Torch" })), /only talked/);
    // A night's rest proposed or asked about is not taken either.
    scene(language, suggest, { ...TALK, asks: true });
    assert.match(errorOf(await ai.invoke("take_rest", { kind: "long" })), /only talked/);
    assert.ok(model.wordRequests.length <= 1, "the words are read once");
  });

  await test(`${language}: a fight the foes spring, and a move the player declared, still go through`, async () => {
    scene(language, agree, TALK);
    const out = await ai.invoke("start_encounter", { enemies: [{ monster: "goblin", count: 1 }], summary: "Hinterhalt", ambush: "enemies" });
    assert.doesNotMatch(errorOf(out), /only talked/);
    assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
    scene(language, `${suggest} (jetzt gehen wir)`, GO);
    const walk = await ai.invoke("move_party", { name: "Der Turm", visionClear: false, layoutDescription: "Ein Turm." });
    assert.doesNotMatch(errorOf(walk), /says the party goes/);
  });
}

await test("no reading kept: the call goes ahead, never blocked on uncertainty", async () => {
  scene("german", "Gut, wir machen es so (nicht gelesen).", null);
  const out = await ai.invoke("start_encounter", { enemies: [{ monster: "goblin", count: 1 }], summary: "x" });
  assert.doesNotMatch(errorOf(out), /only talked/);
  assert.equal((await world.invoke("end_encounter", { outcome: "victory" })).ok, true);
});

await test("a narration that tells the party arriving after the players only agreed is sent back to be told again, not to move_party", async () => {
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  world.say("dm", "Kael sagt: Wir müssen durch diese Tür.");
  const quote = "Ihr tretet durch die Tür und steht im Gang";
  const told = `${quote}. Kael nickt.`;
  const retold = "Kael sieht die Tür an. \"Nur wenn wir sie aufbekommen\", brummt er. \"Was meinst du, Bjark?\"";
  model.script([reply({ text: told }), reply({ text: retold })]);
  model.words([TALK]);
  model.claims([{ for: "steht im Gang", claims: [{ kind: "arrived", place: "Gang", quote }] }]);
  const here = (await import("../src/lib/db/locations.ts")).getCurrentLocation(world.campaignId)?.name ?? (await world.invoke("move_party", { name: "Vor der Tür", visionClear: false, layoutDescription: "Ein Flur." }), "Vor der Tür");
  const dm = await model.turn(world, spokenLine("Gut, wir machen es so, wie du sagst."), hero.id, hero.userId);
  const sent = model.requests.at(-1)?.messages.map((message) => String(message.content ?? "")).findLast((content) => content.startsWith("[System]")) ?? "";
  assert.equal(sent, talkedOnlyPrompt("the party", quote), `sent back wrongly: ${sent} (here: ${here})`);
  assert.ok(dm?.content.includes("Was meinst du, Bjark"), dm?.content);
});

model.close();
world.close();
finish();
