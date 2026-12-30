// The narrator keeps the gender it told (r63 bench, German: the AI companion
// Kael, added with gender "Unknown", was "er" and "sie" in one run and in one
// turn, "Kael … ihre gelben Augen … Er …"). The gender reached the narrator
// only as "Gender: <value>" on a sheet that set one. Now:
//   - a sheet with a gender says it on its line, as before;
//   - an AI companion's or a tracked NPC's gender the narration settled is
//     stored once read (narrated-gender.ts), so it never flips with the
//     history window; a player's hero is only read, and its line says how the
//     narration told them, to keep;
//   - a companion with neither is told to settle one and keep it;
//   - the advice prompt ("Speak as ...") carries the same gender.
// The reading is conservative (review of 5d4a8ab88): only a subject pronoun
// opening the sentence after one whose subject is the name and that holds no
// other name or noun, quoted speech left out, three of them and three times
// the other. In every table language whose pronouns tell she from he.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";
import { call } from "./lib/enforce-campaign.mjs";

const { narratedGender, narrationWords } = await import("../src/lib/dm/narrated-gender-logic.ts");
const { getNpcByName } = await import("../src/lib/db/npcs.ts");
const { getSheetById } = await import("../src/lib/db/sheets.ts");

const thrice = (text) => [text, text, text];
// ---- the reading ----
for (const [language, texts, expected] of [
  ["german", thrice("Kael nickt. Sie lächelt."), "Female"],
  ["german", thrice("Kael tritt vor. Er grinst."), "Male"],
  ["english", thrice("Kael steps forward. She grins."), "Female"],
  ["english", thrice("Kael shrugs. He grins."), "Male"],
  ["french", thrice("Kael avance. Elle sourit."), "Female"],
  ["spanish", thrice("Kael avanza. Él sonríe."), "Male"],
  ["russian", thrice("Каэл кивает. Она улыбается."), "Female"],
  // Two are not enough, and a mix is no answer.
  ["german", ["Kael nickt. Sie lächelt.", "Kael nickt. Sie lächelt."], null],
  ["german", [...thrice("Kael nickt. Sie lächelt."), "Kael nickt. Er grinst.", "Kael nickt. Er grinst."], null],
  // What a pronoun may mean besides the name (review of 5d4a8ab88).
  ["german", thrice("Kael nimmt den Ring und steckt ihn ein. Kael hebt den Schild, er ist schwer. Er glänzt."), null],
  ["german", thrice("Kael nickt den Wachen zu. Sie heben ihre Speere. Kael sieht zu, wie die Wachen ihre Waffen senken."), null],
  ["german", thrice("Kael nickt. Sie heben die Speere."), null],
  ["german", thrice("Kael nickt, ihre gelben Augen funkeln. Ihre Hand zittert."), null],
  ["german", thrice("Kael sieht Bjark an. Er grinst."), null],
  ["german", thrice("Kael verbeugt sich. „Sie sind sehr freundlich“, sagt er."), null],
  ["german", thrice("Kael nickt der Wirtin zu. Sie lächelt."), null],
  ["french", thrice("Kael prend l'épée. Elle est lourde. Kael pousse la porte; elle grince."), null],
  ["russian", thrice("Каэл берёт книгу. Она тяжёлая. Каэл открывает дверь, она скрипит."), null],
  ["english", thrice("Kael looks at the innkeeper. She smiles."), null],
  // A name that is also a word counts only as the name, capitalised.
  ["english", thrice("The rose wilts. She sighs."), null],
  ["english", ["The door is shut."], null],
]) {
  const name = language === "russian" ? "Каэл" : language === "english" && texts[0].includes("rose") ? "Rose" : "Kael";
  assert.equal(narratedGender(name, narrationWords(texts, language), ["Mira", "Bjark"]), expected, `${language}: ${texts.join(" | ")}`);
}

// ---- the prompt ----
const model = await fakeModel();
const systemOf = (request) => request.messages.map((message) => (typeof message.content === "string" ? message.content : JSON.stringify(message.content))).join("\n");

async function narratorPrompt({ language, gender, narration, line, say = false, keep = false, heroGender = "Male", npc = null }) {
  const world = await openWorld({ gameSettings: { tableLanguage: language, ttsEnabled: false } });
  try {
    const hero = world.addHero({ name: "Bjark", class: "fighter", level: 1, gender: heroGender });
    if (npc) {
      await world.invoke("set_npc", { name: npc, gender: "Unknown" });
    }
    const added = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", level: 1, kind: "party", gender, personality: "Dry." });
    assert.equal(added.ok, true, added.error);
    for (const text of narration) {
      world.say("dm", text);
    }
    model.pointAt(world);
    model.words([]);
    model.script([reply({ text: "Der Wind dreht. / The wind turns." })]);
    const before = model.requests.length;
    if (say) {
      // The Say box, as a player asks the companion for advice.
      world.signIn(world.owner);
      const response = await call(await world.route("campaigns/[campaignId]/actions"), "POST", { content: line, characterId: hero.id, kind: "say" }, { campaignId: world.campaignId });
      assert.equal(response.status, 202);
      await settleQueue(world.campaignId);
    } else {
      await model.turn(world, line, hero.id, hero.userId);
    }
    const requests = model.requests.slice(before);
    return keep ? { requests, world, hero, kael: world.sheets().find((sheet) => sheet.name === "Kael") } : requests;
  } finally {
    if (!keep) {
      world.close();
    }
  }
}

{
  const requests = await narratorPrompt({ language: "german", gender: "Female", narration: ["Das Tor ist zu."], line: "Ich schaue mich um." });
  assert.match(systemOf(requests[0]), /Gender: Female/, "a gender set on the sheet is said");
}
{
  // A companion's settled gender is stored, and said as the sheet's own.
  const { requests, kael, world } = await narratorPrompt({ language: "german", gender: "Unknown", narration: thrice("Kael gähnt. Sie lächelt."), line: "Ich schaue mich um.", keep: true });
  try {
    assert.equal(getSheetById(kael.id).gender, "Female", "the narration's gender is stored on the companion");
    assert.match(systemOf(requests[0]), /Gender: Female/, "and said on the companion's line");
    // Later narration that drifts changes nothing stored.
    for (const text of ["Kael nickt. Er grinst.", "Kael nickt. Er grinst.", "Kael nickt. Er grinst.", "Kael nickt. Er grinst."]) {
      world.say("dm", text);
    }
    model.words([]);
    model.script([reply({ text: "Der Wind dreht." })]);
    const before = model.requests.length;
    await model.turn(world, "Ich warte.", world.sheets().find((sheet) => sheet.name === "Bjark").id, world.owner.id);
    assert.equal(getSheetById(kael.id).gender, "Female", "a stored gender never flips");
    assert.match(systemOf(model.requests[before]), /- Kael[\s\S]*Gender: Female/);
  } finally {
    world.close();
  }
}
{
  // A player's own hero is never written: their line says how the story
  // told them, to keep.
  const { requests, hero, world } = await narratorPrompt({ language: "english", gender: "Male", narration: thrice("Bjark shrugs. He grins."), line: "I look around.", keep: true, heroGender: "" });
  try {
    assert.equal(getSheetById(hero.id).gender, "", "a player's hero keeps the gender their player set");
    assert.match(systemOf(requests[0]), /Gender: not set; the story so far tells them as male \(he\/him\), keep it/);
  } finally {
    world.close();
  }
}
{
  // A tracked NPC with no gender is stored the same way.
  const { world } = await narratorPrompt({ language: "german", gender: "Male", narration: thrice("Tamsin nickt. Sie lächelt."), line: "Ich schaue mich um.", keep: true, npc: "Tamsin" });
  try {
    assert.equal(getNpcByName(world.campaignId, "Tamsin").gender, "Female", "the narration's gender is stored on the NPC");
  } finally {
    world.close();
  }
}
{
  const requests = await narratorPrompt({ language: "german", gender: "Unknown", narration: ["Das Tor ist zu."], line: "Ich schaue mich um." });
  assert.match(systemOf(requests[0]), /Gender: not set; once the story shows it, keep it/, "a companion with no gender told is asked to keep one");
}

// ---- the advice prompt ----
for (const [language, gender, narration, line, expected] of [
  ["german", "Unknown", thrice("Kael gähnt. Sie lächelt."), "Kael, sollen wir erst Elsa fragen oder gleich zum Ufer gehen?", "female"],
  ["english", "Male", ["The gate is shut."], "Kael, should we ask Elsa first or go to the bank?", "male"],
]) {
  const requests = await narratorPrompt({ language, gender, narration, line, say: true });
  const advice = requests.map((request) => request.messages.map((message) => message.content).join("\n")).find((text) => /Speak as /.test(text));
  assert.ok(advice, `${language}: the line went to the advice prompt`);
  assert.match(advice, new RegExp(`"gender":"${expected}"`), `${language}: the advice prompt says Kael's gender`);
}

model.close();
console.log("test-narrated-gender: ok");
