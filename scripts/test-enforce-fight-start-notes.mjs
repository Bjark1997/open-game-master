// r57 Lauf 3/4, what the fight's opening tells the model:
//  (ii) a fight that opens on a companion the GM plays says to play that turn
//       with tools, not to ask a player ("Bjark, was tust du?" while Kael was current);
//  (iii) a character the tools took to 0 hit points whom no telling names is
//       sent back once ("Kael falls!" stood only in a table note), in any language;
//  (iv) a refused action of a hero at 0 hit points carries what to narrate:
//       unconscious and dying, ask their player nothing.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, call, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-fight-start-notes");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const bjark = world.addHero({ name: "Bjark", class: "fighter", level: 3 });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 3, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);
const { listSheets } = await import("../src/lib/db/sheets.ts");
const kael = listSheets(world.campaignId).find((sheet) => sheet.name === "Kael");
const { fellUntold, fellUntoldPrompt } = await import("../src/lib/dm/engine-boundary.ts");
const errorOf = (out) => out.error ?? out.result?.error ?? "";

await test("(ii) a fight that opens on the GM's companion tells the model to play that turn with tools", async () => {
  world.say("dm", "Zwei Räuber springen aus dem Gebüsch.");
  // Enemy die, then Kael (20) and Bjark (1) in roster order.
  world.dice([1]);
  world.dice([1, 20]);
  const out = await ai.invoke("start_encounter", { enemies: [{ monster: "bandit", count: 1 }], summary: "Räuber" });
  world.clearDice();
  const text = JSON.stringify(out);
  assert.match(text, /Kael/);
  const order = JSON.stringify(out);
  assert.match(order, /It is Kael's turn[^"]*, and Kael is a character you play/, order);
  assert.match(order, /play that turn now with the tools/);
  assert.doesNotMatch(order, /narrate the scene and stop for their action/);
  await world.invoke("end_encounter", { outcome: "truce" });
});

const SHEETS = (hp, name = "Kael") => [
  { id: "a", name: "Bjark", currentHp: 7, deathSaves: null },
  { id: "k", name, currentHp: hp, deathSaves: null },
  { id: "v", name: "Vex", currentHp: hp, deathSaves: null },
];
const UP = new Set(["a", "k", "v"]);
const TOLD = {
  german: ["Kael bricht zusammen und bleibt reglos liegen.", "Der Räuber lacht.", "Kaels Atem geht flach."],
  french: ["Kael s'effondre et ne bouge plus.", "Le brigand rit.", "Le souffle de Kael est court."],
  spanish: ["Kael se desploma y no se mueve.", "El bandido ríe.", "La respiración de Kael es corta."],
  italian: ["Kael crolla e non si muove più.", "Il bandito ride.", "Il respiro di Kael è corto."],
  russian: ["Каэл падает и больше не двигается.", "Разбойник смеётся.", "Дыхание Каэла слабое."],
  english: ["Kael collapses and does not move.", "The bandit laughs.", "Kael's breath is shallow."],
};
await test("(iii-b) a hero with a two-word name is told when the telling names either word, in any language", () => {
  for (const [language, [named]] of Object.entries(TOLD)) {
    const first = language === "russian" ? "Каэл" : "Kael";
    const sheets = [{ id: "k", name: `${first} Brandfels`, currentHp: 0, deathSaves: null }];
    assert.deepEqual(fellUntold(named, new Set(["k"]), sheets), [], `${language}: the first name alone`);
    assert.deepEqual(fellUntold("Brandfels stürzt.", new Set(["k"]), sheets), [], `${language}: the surname alone`);
    assert.deepEqual(fellUntold("Der Räuber lacht.", new Set(["k"]), sheets), [`${first} Brandfels`], language);
  }
});
await test("(iii) a character at 0 whom the telling does not name is found; one it names, in any language or inflection, is not", () => {
  for (const [language, [named, other, inflected]] of Object.entries(TOLD)) {
    const name = language === "russian" ? "Каэл" : "Kael";
    const sheets = SHEETS(0, name).filter((s) => s.id !== "v");
    assert.deepEqual(fellUntold(other, UP, sheets), [name], language);
    assert.deepEqual(fellUntold(`${other} ${named}`, UP, sheets), [], language);
    assert.deepEqual(fellUntold(inflected, UP, sheets), [], `${language}: an inflected name`);
  }
  // Already down when the turn began, or still standing: nobody owed.
  assert.deepEqual(fellUntold("Der Räuber lacht.", new Set(["a"]), SHEETS(0)), []);
  assert.deepEqual(fellUntold("Der Räuber lacht.", new Set(["a", "k"]), SHEETS(0).filter((s) => s.id === "k")), ["Kael"]);
  assert.deepEqual(fellUntold("Der Räuber lacht.", UP, SHEETS(5)), []);
  assert.match(fellUntoldPrompt(["Kael"]), /never tells what happened to Kael/);
});

await test("(iii) a turn whose tool took Kael to 0 and whose telling never names him is sent back once", async () => {
  world.say("dm", "Ein Balken bricht.");
  model.script([
    reply({ calls: [call("apply_hazard", { type: "falling", feet: 200, characterIds: [kael.id] })] }),
    reply({ text: "Der Staub legt sich langsam über den Raum, und Bjark sieht sich um." }),
    reply({ text: "Kael stürzt in die Tiefe und schlägt hart auf. Bjark ruft nach ihm." }),
  ]);
  const dm = await model.turn(world, "Ich schaue mich um.", bjark.id, bjark.userId);
  const sent = model.requests.at(-1)?.messages.map((message) => String(message.content ?? "")).findLast((content) => content.startsWith("[System]")) ?? "";
  assert.match(sent, /never tells what happened to Kael/, JSON.stringify(model.requests.at(-1)?.messages.slice(-3)).slice(0, 1500));
  assert.match(dm?.content ?? "", /Kael stürzt/);
});

await test("(iv) a refused action of a hero at 0 hit points carries the note to narrate it and ask nothing", async () => {
  world.patch(bjark.id, { currentHp: 0 });
  world.say("dm", "Bjark liegt am Boden.");
  const out = await ai.invoke("pc_attack", { characterId: bjark.id, attacks: [{ targetEnemyId: "none", weapon: "Longsword" }] });
  const text = JSON.stringify(out);
  if (/is at 0 HP/.test(text)) {
    assert.match(text, /unconscious and dying/);
    assert.match(text, /ask their player nothing/);
  } else {
    assert.ok(errorOf(out), text);
  }
  const { canAct } = await import("../src/lib/dm/can-act.ts");
  const verdict = canAct({ sheet: { id: "x", name: "X", currentHp: 0, conditions: [], deathSaves: null }, encounter: null, kind: "attack" });
  assert.equal(verdict.error, "X is at 0 HP and cannot attack. They act again once they are healed above 0.");
  assert.match(verdict.note, /unconscious and dying/);
});

await test("(v) a defeat ending tells the model to continue the story: time passes, the stable wake, ask what the player does", async () => {
  world.patch(bjark.id, { currentHp: world.sheet(bjark.id).maxHp });
  world.say("dm", "Räuber lauern.");
  world.dice([1]);
  world.dice([1, 20]);
  await world.invoke("end_encounter", { outcome: "truce" });
  world.dice([1]);
  world.dice([1, 20]);
  const started = await ai.invoke("start_encounter", { enemies: [{ monster: "bandit", count: 1 }], summary: "Räuber" });
  world.clearDice();
  assert.equal(started.ok ?? started.result?.ok, true, errorOf(started));
  const ended = await ai.invoke("end_encounter", { outcome: "party_defeated" });
  const text = JSON.stringify(ended);
  assert.match(text, /afterDefeat/);
  assert.match(text, /call pass_time/);
});

await test("(vi) a companion added in play and one from the builder's route both start with the GM playing their turns", async () => {
  const { aiPlaysSheet } = await import("../src/lib/dm/companion-command.ts");
  const { getCampaignById } = await import("../src/lib/db/campaigns.ts");
  const campaign = getCampaignById(world.campaignId);
  const inPlay = await world.invoke("add_companion", { name: "Faen", class: "wizard", race: "elf", gender: "Female", level: 3, personality: "Quiet.", kind: "party" });
  assert.equal(inPlay.ok, true, inPlay.error);
  const faen = listSheets(world.campaignId).find((sheet) => sheet.name === "Faen");
  assert.equal(faen.commandedBy ?? null, null);
  assert.equal(aiPlaysSheet(campaign, faen), true);
  const route = await world.route("campaigns/[campaignId]/companions/create").catch(() => null);
  if (route?.POST) {
    world.signIn({ id: bjark.userId });
    const response = await route.POST(new Request("http://localhost/api/companions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Mira", class: "cleric", race: "human", gender: "Female", level: 3, personality: "Warm." }),
    }), { params: Promise.resolve({ campaignId: world.campaignId }) });
    if (response.status < 300) {
      const mira = listSheets(world.campaignId).find((sheet) => sheet.name === "Mira");
      assert.equal(mira?.commandedBy ?? null, null);
      assert.equal(aiPlaysSheet(getCampaignById(world.campaignId), mira), true);
    }
  }
});

model.close();
world.close();
finish();
