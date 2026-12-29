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

// r56 Lauf 3: a plan put to the companion ("..., oder?", "was meinst du?") sets
// asks, and asks let a world-reading check through: a group_check, a
// Perception or a tool check ran for a search, a sneak or a try nobody did.
// A check that searches, sneaks or tries is the hero's doing; only a recall of
// lore asked of the GM (arcana, history, nature, religion) is not a deed of
// the body, so only it answers a plain question.
const PLANS = {
  german: ["ich würde sagen wir schauen erstmal ob die wachen einen schlüssel haben, oder?", "wir könnten den spuren folgen, oder ist das zu riskant?", "vielleicht sollten wir den ring mal in den mechanismus stecken? was meinst du kael", "was hältst du davon, wenn wir es mit dem siegelring versuchen?", "ich glaub wir sollten lieber leise sein und schleichen, was meinst du?"],
  french: ["on pourrait d'abord regarder si les gardes ont une clé, non ?", "on pourrait suivre les traces, ou c'est trop risqué ?", "peut-être qu'on devrait mettre la bague dans le mécanisme ? qu'en penses-tu Kael"],
  spanish: ["podríamos mirar primero si los guardias tienen una llave, ¿no?", "podríamos seguir las huellas, ¿o es demasiado arriesgado?", "quizá deberíamos meter el anillo en el mecanismo, ¿qué opinas Kael?"],
  italian: ["potremmo prima guardare se le guardie hanno una chiave, no?", "potremmo seguire le tracce, o è troppo rischioso?", "forse dovremmo mettere l'anello nel meccanismo, che ne pensi Kael?"],
  russian: ["мы могли бы сначала посмотреть, есть ли у стражников ключ, да?", "мы могли бы пойти по следам, или это слишком рискованно?", "может, нам стоит вставить кольцо в механизм? что думаешь, Кael?"],
  english: ["I'd say we first check whether the guards have a key, right?", "we could follow the tracks, or is that too risky?", "maybe we should put the ring in the mechanism? what do you think Kael"],
};
const ASKS = { ...SPEAKS, asks: true };
const SEARCHES = [
  ["group_check", { characterIds: [], ability: "int", dc: 12 }],
  ["request_roll", { kind: "skill_check", skill: "perception", difficulty: "moderate" }],
  ["request_roll", { kind: "skill_check", skill: "investigation", difficulty: "moderate" }],
  ["request_roll", { kind: "skill_check", skill: "survival", difficulty: "moderate" }],
  ["request_roll", { kind: "ability_check", ability: "int", difficulty: "moderate" }],
  ["request_roll", { kind: "ability_check", ability: "int", tool: "smith's tools", difficulty: "moderate" }],
  ["group_check", { characterIds: [], skill: "stealth", dc: 12 }],
];
for (const [language, lines] of Object.entries(PLANS)) {
  await test(`${language}: a plan put to the companion (asks set) rolls no search, sneak or try for the hero`, async () => {
    for (const line of lines) {
      scene(language, line, ASKS);
      const before = count();
      for (const [name, args] of SEARCHES) {
        const withHero = name === "group_check" ? { ...args, characterIds: [hero.id, kael.id] } : { ...args, characterId: hero.id };
        assert.match(errorOf(await ai.invoke(name, withHero)), /only (?:talked|spoke|asked|suggested)/i, `${language} ${name} ${JSON.stringify(args)} after: ${line}`);
      }
      assert.equal(count(), before);
    }
  });
}

await test("a question of knowledge put to the GM is still answered with a lore check; a declared search or look is carried out", async () => {
  scene("german", "was weiß ich über diese Symbole an der Wand?", ASKS);
  world.dice(14);
  for (const skill of ["arcana", "history", "nature", "religion"]) {
    const out = await ai.invoke("request_roll", { characterId: hero.id, kind: "skill_check", skill, difficulty: "moderate" });
    assert.equal(out.ok, true, `${skill}: ${errorOf(out)}`);
  }
  for (const line of ["Ich durchsuche die Leiche der Wache.", "Wir schleichen uns an die Wachen heran.", "Ich versuche den Ring in den Mechanismus zu stecken.", "Ich sehe mich um."]) {
    scene("german", line, { ...DEED, looks: line.includes("sehe mich") });
    world.dice(14, 14);
    assert.equal((await ai.invoke("request_roll", { characterId: hero.id, kind: "skill_check", skill: "perception", difficulty: "moderate" })).ok, true, line);
    assert.equal((await ai.invoke("group_check", { characterIds: [hero.id, kael.id], skill: "stealth", dc: 12 })).ok, true, line);
  }
});

await test("the reader is told in every language that a proposal to the companion is no deed of the hero", async () => {
  const { WORD_READER_SYSTEM } = await import("../src/lib/dm/player-word-read.ts");
  assert.match(WORD_READER_SYSTEM, /acts is true only when the player states their own character doing it now/);
  for (const phrase of ["wir könnten", "wir sollten", "ich würde sagen wir", "was meinst du", "oder?", "on pourrait", "podríamos", "potremmo", "мы могли бы"]) {
    assert.ok(WORD_READER_SYSTEM.includes(phrase), phrase);
  }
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
