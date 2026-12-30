// The narrator keeps the gender it told (r63 bench, German: the AI companion
// Kael, added with gender "Unknown", was "er" and "sie" in one run and in one
// turn, "Kael … ihre gelben Augen … Er …"). The gender reached the narrator
// only as "Gender: <value>" on a sheet that set one. Now:
//   - a sheet with a gender says it on its line, as before;
//   - a sheet without one says how the narration so far told them, read from
//     the narration's own pronouns (narrated-gender-logic.ts), to keep;
//   - a companion with neither is told to settle one and keep it;
//   - the advice prompt ("Speak as ...") carries the same gender.
// In every table language whose pronouns tell she from he.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";
import { call } from "./lib/enforce-campaign.mjs";

const { narratedGender } = await import("../src/lib/dm/narrated-gender-logic.ts");

// ---- the reading ----
for (const [language, texts, expected] of [
  ["german", ["Kael tritt vor. Sie hebt ihre Klinge.", "Kael nickt, ihre gelben Augen funkeln."], "Female"],
  ["german", ["Kael tritt vor und zieht seinen Dolch. Er grinst."], "Male"],
  ["german", ["Kael nickt, ihre gelben Augen funkeln. Er grinst."], null],
  ["german", ["Kael sieht Mira an, ihre Augen sind kalt. Ihre Stimme zittert."], null],
  ["english", ["Kael steps forward. She draws her blade."], "Female"],
  ["english", ["Kael shrugs. He pockets his dice."], "Male"],
  ["french", ["Kael avance. Elle sourit, puis elle se tait."], "Female"],
  ["spanish", ["Kael avanza. Él sonríe y él calla."], "Male"],
  ["russian", ["Каэл кивает. Она улыбается, её глаза блестят."], "Female"],
  ["english", ["The door is shut."], null],
]) {
  const name = language === "russian" ? "Каэл" : "Kael";
  assert.equal(narratedGender(name, texts, language, ["Mira", "Bjark"]), expected, `${language}: ${texts.join(" | ")}`);
}

// ---- the prompt ----
const model = await fakeModel();
const systemOf = (request) => request.messages.map((message) => (typeof message.content === "string" ? message.content : JSON.stringify(message.content))).join("\n");

async function narratorPrompt({ language, gender, narration, line, say = false }) {
  const world = await openWorld({ gameSettings: { tableLanguage: language, ttsEnabled: false } });
  try {
    const hero = world.addHero({ name: "Bjark", class: "fighter", level: 1 });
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
    return model.requests.slice(before);
  } finally {
    world.close();
  }
}

{
  const requests = await narratorPrompt({ language: "german", gender: "Female", narration: ["Das Tor ist zu."], line: "Ich schaue mich um." });
  assert.match(systemOf(requests[0]), /Gender: Female/, "a gender set on the sheet is said");
}
for (const [language, narration, line, told] of [
  ["german", ["Kael tritt vor. Sie hebt ihre Klinge.", "Kael lehnt an der Mauer, ihre gelben Augen funkeln."], "Ich schaue mich um.", /Gender: not set; the story so far tells them as female \(she\/her\), keep it/],
  ["english", ["Kael shrugs. He pockets his dice.", "Kael grins; his eyes stay on the gate."], "I look around.", /Gender: not set; the story so far tells them as male \(he\/him\), keep it/],
]) {
  const requests = await narratorPrompt({ language, gender: "Unknown", narration, line });
  assert.match(systemOf(requests[0]), told, `${language}: the narration's gender is kept`);
}
{
  const requests = await narratorPrompt({ language: "german", gender: "Unknown", narration: ["Das Tor ist zu."], line: "Ich schaue mich um." });
  assert.match(systemOf(requests[0]), /Gender: not set; once the story shows it, keep it/, "a companion with no gender told is asked to keep one");
}

// ---- the advice prompt ----
for (const [language, gender, narration, line, expected] of [
  ["german", "Unknown", ["Kael tritt vor. Sie hebt ihre Klinge.", "Kael lehnt an der Mauer, ihre gelben Augen funkeln."], "Kael, sollen wir erst Elsa fragen oder gleich zum Ufer gehen?", "female"],
  ["english", "Male", ["The gate is shut."], "Kael, should we ask Elsa first or go to the bank?", "male"],
]) {
  const requests = await narratorPrompt({ language, gender, narration, line, say: true });
  const advice = requests.map((request) => request.messages.map((message) => message.content).join("\n")).find((text) => /Speak as /.test(text));
  assert.ok(advice, `${language}: the line went to the advice prompt`);
  assert.match(advice, new RegExp(`"gender":"${expected}"`), `${language}: the advice prompt says Kael's gender`);
}

model.close();
console.log("test-narrated-gender: ok");
