// Every AI party companion has a gender the narrator reads (owner's ask: "bei
// den Begleitern explizit beisteht Mann oder Frau"). r63 bench: Kael, an
// existing companion whose sheet set none, was "er" for 54 turns and "sie"
// after a fight; the prompt asked the narrator to call set_npc once and it
// never did. Now the server sets it when a turn opens, once, and stores it on
// the sheet:
//   - from the stored narration (subject pronouns and, where they tell the
//     possessor, possessives, in sentences about the companion), on a clear
//     majority: at least two, and twice the other;
//   - else from the companion's own Cast row;
//   - else a stable pick from the sheet id, so it never stays empty.
// The prompt then says "Gender: <value>" and never asks for set_npc. A
// player's hero and a companion a player commands are never written. The
// party lead changes it on the companion's card (PATCH companions/[id]), and
// the very next prompt says the new one.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { fakeModel, reply } from "./lib/enforce-narrator.mjs";
import { call } from "./lib/enforce-campaign.mjs";

const { companionNarratedGender, narratedGender, narrationWords } = await import("../src/lib/dm/narrated-gender-logic.ts");
const { getSheetById, setCompanionCommander } = await import("../src/lib/db/sheets.ts");
const { getDatabase } = await import("../src/lib/db/core.ts");
const { pickedGender } = await import("../src/lib/actor-sex-logic.ts");

// A party companion saved before a party companion needed a gender: neither
// the sheet nor the Cast row behind it sets one.
const unsetGender = (sheetId) => {
  getDatabase().prepare("UPDATE character_sheets SET gender = '' WHERE id = ?").run(sheetId);
  getDatabase().prepare("UPDATE npcs SET gender = '' WHERE companion_sheet_id = ?").run(sheetId);
};

const model = await fakeModel();
const systemOf = (request) => request.messages.map((message) => (typeof message.content === "string" ? message.content : JSON.stringify(message.content))).join("\n");

async function table({ language, narration = [], heroGender = "Male", commanded = false }) {
  const world = await openWorld({ gameSettings: { tableLanguage: language, ttsEnabled: false } });
  const hero = world.addHero({ name: "Bjark", class: "fighter", level: 1, gender: heroGender });
  const added = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", level: 1, kind: "party", gender: "Female", personality: "Dry." });
  assert.equal(added.ok, true, added.error);
  const kael = world.sheets().find((sheet) => sheet.name === "Kael");
  unsetGender(kael.id);
  if (commanded) {
    setCompanionCommander(kael.id, world.owner.id);
  }
  for (const text of narration) {
    world.say("dm", text);
  }
  model.pointAt(world);
  const turn = async (line) => {
    model.words([]);
    model.script([reply({ text: "Der Wind dreht. / The wind turns." })]);
    const before = model.requests.length;
    await model.turn(world, line, hero.id, hero.userId);
    return systemOf(model.requests[before]);
  };
  return { world, hero, kael, turn };
}

const thrice = (text) => [text, text, text];
const kaelLine = (system) => system.match(/- Kael[^\n]*\n(?:[ \t]+[^\n]*\n)*/)?.[0] ?? "";

// ---- the reading: subject pronouns and the possessives that tell the owner.
for (const [language, texts, expected] of [
  // Possessives alone need three, and three times the other.
  ["german", ["Kael zieht seinen Dolch.", "Kael hebt sein Schwert.", "Kael reibt seinen Nacken."], "Male"],
  ["german", ["Kael zieht ihren Dolch.", "Kael richtet ihre Kapuze.", "Kael reibt ihren Nacken."], "Female"],
  ["german", ["Kael zieht seinen Dolch.", "Kael hebt sein Schwert."], null],
  // r63: "ihre gelben Augen" beside the pronouns.
  ["german", ["Kael nickt, ihre gelben Augen funkeln.", "Kael gähnt. Sie lächelt.", "Kael wartet. Sie seufzt."], "Female"],
  // Review of 81bc12139: a plural's, the formal "Ihre", another man's.
  ["german", thrice("Kael mustert die Gruppe, ihre Gesichter sind blass."), null],
  ["german", thrice("Kael verbeugt sich tief. „Ja“, sagt Kael zu Ihre Hoheit."), null],
  ["german", thrice("Kael verbeugt sich tief vor Ihrer Hoheit."), null],
  ["german", thrice("Kael packt den Wächter an seinem Kragen."), null],
  ["english", thrice("Kael grabs her by the arm."), null],
  ["english", ["Kael hands her bread.", "Kael grabs her by the arm."], null],
  // "sein" as "to be", "ihr" as "you": no owner.
  ["german", ["Kael will vorsichtig sein.", "Kael will leise sein.", "Kael sagt, ihr sollt warten."], null],
  ["english", ["Kael draws her blade.", "Kael tightens her belt.", "Kael rubs her eyes."], "Female"],
  // "her" as the object is someone else.
  ["english", ["Kael hands her the map.", "Kael looks at her.", "Kael gives her a nod."], null],
  ["english", ["Kael draws her blade.", "Kael tightens her belt.", "Kael sheathes his knife.", "Kael rubs his eyes."], null],
  // Another of the cast in the sentence may own it.
  ["english", ["Kael hands Bjark his sword.", "Kael watches Bjark draw his axe."], null],
  // Languages whose possessives agree with the thing owned read pronouns only.
  ["french", ["Kael prend son épée.", "Kael prend sa dague."], null],
  ["french", ["Kael avance. Elle sourit.", "Kael attend. Elle soupire."], "Female"],
]) {
  assert.equal(companionNarratedGender("Kael", narrationWords(texts, language), ["Bjark"]), expected, `${language}: ${texts.join(" | ")}`);
}

// ---- the real case: German narration told Kael "er", in sentences the strict
// reading never counts (a noun after the name), so nothing was ever settled.
const kaelErs = [
  "Kael zieht seinen Dolch und späht in die Gasse. Er wartet.",
  "Kael wischt sich mit seinem Ärmel das Blut ab. Er grinst schief.",
  "Kael lehnt sich zurück, seine Augen auf das Tor gerichtet.",
];
assert.equal(narratedGender("Kael", narrationWords(kaelErs, "german"), ["Bjark"]), null, "the strict reading alone never settles the real case");
{
  const { world, kael, turn } = await table({ language: "german", narration: kaelErs });
  try {
    const system = await turn("Ich schaue mich um.");
    assert.equal(getSheetById(kael.id).gender, "Male", "the narration's er is stored on the companion");
    assert.match(kaelLine(system), /Gender: Male/, "and the prompt says it plainly");
    assert.doesNotMatch(system, /call set_npc with name/, "no set_npc ask");
    assert.doesNotMatch(system, /Gender: not set/, "no unset line for Kael");
  } finally {
    world.close();
  }
}
// The same in an English table.
{
  const { world, kael, turn } = await table({
    language: "english",
    narration: ["Kael draws his blade and scans the alley. He waits.", "Kael wipes his knife clean.", "Kael rubs his eyes.", "Kael nods to Bjark."],
  });
  try {
    const system = await turn("I look around.");
    assert.equal(getSheetById(kael.id).gender, "Male");
    assert.match(kaelLine(system), /Gender: Male/);
  } finally {
    world.close();
  }
}
// A clear majority, not a tie: two each is no answer, and the pick decides.
{
  const { world, kael, turn } = await table({
    language: "english",
    narration: ["Kael draws her blade in the dark.", "Kael tightens her belt.", "Kael sheathes his knife.", "Kael rubs his eyes."],
  });
  try {
    await turn("I look around.");
    assert.equal(getSheetById(kael.id).gender, pickedGender(kael.id), "a tie falls to the stable pick");
  } finally {
    world.close();
  }
}

// ---- no narration: the Cast row's gender, else a stable pick, stored once.
{
  const { world, kael, turn } = await table({ language: "german", narration: ["Das Tor ist zu."] });
  try {
    const first = await turn("Ich schaue mich um.");
    const picked = getSheetById(kael.id).gender;
    assert.equal(picked, pickedGender(kael.id), "a stable pick from the sheet id");
    assert.match(kaelLine(first), new RegExp(`Gender: ${picked}`));
    world.say("dm", picked === "Male" ? "Kael nickt. Sie lächelt. Kael nickt. Sie lächelt. Kael nickt. Sie lächelt." : "Kael nickt. Er grinst. Kael nickt. Er grinst. Kael nickt. Er grinst.");
    const second = await turn("Ich warte.");
    assert.equal(getSheetById(kael.id).gender, picked, "stored once: later narration changes nothing");
    assert.match(kaelLine(second), new RegExp(`Gender: ${picked}`));
  } finally {
    world.close();
  }
}
{
  const { world, kael, turn } = await table({ language: "french", narration: ["La porte est fermée."] });
  try {
    const other = pickedGender(kael.id) === "Male" ? "Female" : "Male";
    getDatabase().prepare("UPDATE npcs SET gender = ? WHERE companion_sheet_id = ?").run(other, kael.id);
    const system = await turn("Je regarde autour.");
    assert.equal(getSheetById(kael.id).gender, other, "the companion's Cast row is read before the pick");
    assert.match(kaelLine(system), new RegExp(`Gender: ${other}`));
  } finally {
    world.close();
  }
}

// ---- never written: a companion a player commands, a player's hero.
{
  const { world, kael, hero, turn } = await table({ language: "german", narration: kaelErs, heroGender: "", commanded: true });
  try {
    await turn("Ich schaue mich um.");
    assert.equal(getSheetById(kael.id).gender, "", "a commanded companion is their player's to set");
    assert.equal(getSheetById(hero.id).gender, "", "a player's hero is never written");
  } finally {
    world.close();
  }
}

// ---- the party lead changes it on the companion's card; the next prompt says it.
{
  const { world, kael, turn } = await table({ language: "german", narration: kaelErs });
  try {
    await turn("Ich schaue mich um.");
    assert.equal(getSheetById(kael.id).gender, "Male");
    const route = await world.route("campaigns/[campaignId]/companions/[characterId]");
    world.signIn(world.owner);
    const refused = await call(route, "PATCH", { gender: "Unknown" }, { campaignId: world.campaignId, characterId: kael.id });
    assert.equal(refused.status, 400, "only Female, Male or Nonbinary");
    const changed = await call(route, "PATCH", { gender: "Female" }, { campaignId: world.campaignId, characterId: kael.id });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    assert.equal(changed.json.sheet.gender, "Female");
    assert.equal(getSheetById(kael.id).gender, "Female", "stored on the sheet");
    assert.equal(getDatabase().prepare("SELECT gender FROM npcs WHERE companion_sheet_id = ?").get(kael.id).gender, "Female", "and on the Cast row behind it");
    const system = await turn("Ich warte.");
    assert.match(kaelLine(system), /Gender: Female/, "the very next prompt says the lead's choice");
    // The command picker still works as before.
    const commandedBy = await call(route, "PATCH", { commandedBy: null }, { campaignId: world.campaignId, characterId: kael.id });
    assert.equal(commandedBy.status, 200, JSON.stringify(commandedBy.json));
    // A player's hero is not a companion: the card's route refuses it.
    const hero = world.sheets().find((sheet) => sheet.name === "Bjark");
    const heroRefused = await call(route, "PATCH", { gender: "Female" }, { campaignId: world.campaignId, characterId: hero.id });
    assert.equal(heroRefused.status, 404);
    assert.equal(getSheetById(hero.id).gender, "Male");
  } finally {
    world.close();
  }
}

model.close();
console.log("test-companion-gender: ok");
