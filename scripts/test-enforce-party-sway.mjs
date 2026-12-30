// A companion of the party is no one the dice talk round (r63 bench: in 32 of
// 65 German talk turns the narrator rolled "Bjark · Persuasion toward Kael",
// DC 15, when the player only put a plan to Kael or asked his opinion, "was
// hältst du davon, wenn wir es mit dem siegelring versuchen?", "sollen wir uns
// als wachen verkleiden?", and then had Kael refuse after a success). The
// owner's rule: a companion has their own opinion and answers in their own
// voice; a roll that is not the player's attempt breaks the table.
//
// The rule (src/lib/dm/player-word.ts partySwayUnasked): the AI narrator's
// roll for a player's character to sway a companion of the party, by
// social_check or by a relationship_beat that rolls (gift, flirt,
// compliment, grand gesture), is refused, rolling nothing, while that
// character's own lines since the GM spoke only talk:
//   - social_check: no Hand card, no ask for the check (its skill named, or a
//     roll asked for, in the table's language) and no deed declared toward
//     them (the reading's acts or attacks, or with no reading the server's own
//     deed words);
//   - a rolling beat: the same, and only when the words only propose or ask
//     (the reading's asks, or with no reading the server's own words for a
//     proposal or a question), so a flirt or a gift still lands as a beat.
// What stays: a check against someone outside the party (a merchant) rolls as
// before, the player who asks to roll gets the roll, the person at the console
// keeps a free hand, and a companion the AI plays is the AI's.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, call, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-party-sway");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const { listRecentRolls } = await import("../src/lib/db/rolls.ts");
const { updateGameSettings } = await import("../src/lib/db/campaigns.ts");

const bjark = world.addHero({ name: "Bjark", class: "fighter", level: 3, abilities: { cha: 14 } });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 3, personality: "Dry, careful.", kind: "party" });
assert.equal(joined.ok, true, joined.error);
const kael = world.sheets().find((sheet) => sheet.name === "Kael");
await world.invoke("set_npc", { name: "Händlerin Tamsin", gender: "Female" });

const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: true, asks: false };
const ASKS = { ...TALK, asks: true };
const rolls = () => listRecentRolls(world.campaignId, 500).length;
const errorOf = (out) => out.error ?? out.result?.error ?? "";
const resolved = (out) => {
  assert.equal(out.ok, true, out.error);
  assert.equal(out.result?.error, undefined, out.result?.error);
  return out.result;
};
const PARTY = /travels with Bjark's party, and Bjark's player only talked with them, so nothing was rolled/;

function scene(lines, language = "german", reading = null) {
  updateGameSettings(world.campaignId, { tableLanguage: language });
  world.say("dm", "Das Tor ist verschlossen. Kael lehnt an der Mauer und wartet.");
  for (const line of lines) {
    world.say("player", line, bjark);
  }
  model.words(reading ? [reading] : []);
  ai.fresh();
}
const persuade = (npc = "Kael", approach = "persuade") => ai.invoke("social_check", { characterId: bjark.id, npc, approach });
const beat = (beatName = "gift", subject = "Kael") => ai.invoke("relationship_beat", { characterId: bjark.id, subject, beat: beatName, note: "Bjark bespricht den Plan mit Kael." });

// ---- the bench's lines ----

const BENCH = [
  "was hältst du davon, wenn wir es mit dem siegelring versuchen?",
  "sollen wir uns als wachen verkleiden?",
  "Kael, ich würde sagen wir schauen erstmal ob die Wachen einen Schlüssel haben, oder?",
];
for (const line of BENCH) {
  for (const [label, reading] of [["no reading", null], ["a reading that asks", ASKS]]) {
    await test(`A plan put to Kael rolls nothing against him (${label}): ${line}`, async () => {
      scene([line], "german", reading);
      const before = rolls();
      // A question is held by swayUnasked first; either way nothing rolls.
      assert.match(errorOf(await persuade()), /only asked a question or listened|only talked with them/);
      scene([line], "german", reading);
      assert.match(errorOf(await beat("gift")), PARTY);
      assert.equal(rolls(), before, "a refusal rolled dice");
    });
  }
}

// Talk that presses a companion is still talk: he answers by who he is.
await test("Pressing Kael in words alone rolls nothing either: social_check is refused at a German and an English table.", async () => {
  scene(["Komm schon, Kael, du schuldest mir was. Mach einfach mit."]);
  const before = rolls();
  assert.match(errorOf(await persuade()), PARTY);
  scene(["Come on, Kael, you owe me one. Just do it."], "english");
  assert.match(errorOf(await persuade()), PARTY);
  assert.equal(rolls(), before, "a refusal rolled dice");
});

for (const [language, line] of [
  ["french", "Kael, et si on essayait avec la chevalière ?"],
  ["spanish", "Kael, ¿qué tal si probamos con el anillo?"],
  ["italian", "Kael, che ne dici di provare con l'anello?"],
  ["russian", "Каэл, а если попробуем с перстнем?"],
  ["english", "Kael, should we try the signet ring?"],
]) {
  await test(`${language}: a plan put to Kael rolls nothing against him, by social_check or a beat: ${line}`, async () => {
    scene([line], language);
    const before = rolls();
    assert.notEqual(errorOf(await persuade()), "", "social_check went through");
    scene([line], language);
    assert.match(errorOf(await beat("gift")), PARTY);
    assert.equal(rolls(), before, "a refusal rolled dice");
  });
}

// ---- what stays ----

await test("A check against a merchant outside the party still rolls after the same kind of words.", async () => {
  scene(["Kommt schon, Tamsin, ich zahle euch das Doppelte, wenn ihr uns durchlasst."]);
  world.dice(14);
  const out = await persuade("Händlerin Tamsin");
  world.clearDice();
  resolved(out);
});

for (const line of ["Ich will Kael überzeugen, würfel ich auf Überzeugen?", "Ich versuche Kael zu überzeugen. Ich würfle."]) {
  await test(`The player who asks for the check gets it: ${line}`, async () => {
    scene([line]);
    world.dice(14);
    const out = await persuade();
    world.clearDice();
    resolved(out);
  });
}

await test("A deed done to Kael (the reading's acts) is no mere talk: intimidation by force rolls.", async () => {
  scene(["Ich packe Kael am Kragen und drücke ihn gegen die Mauer."], "german", { ...TALK, acts: true, speaks: false });
  world.dice(14);
  const out = await persuade("Kael", "intimidate");
  world.clearDice();
  resolved(out);
});

await test("A flirt with Kael, no plan and no question, still lands as a beat.", async () => {
  scene(["Du siehst heute gut aus, Kael."], "german", TALK);
  world.dice(14);
  const out = await beat("flirt");
  world.clearDice();
  assert.doesNotMatch(errorOf(out), PARTY);
});

await test("A player who said nothing is not this, the console keeps a free hand, and Kael's own roll is the AI's.", async () => {
  scene([]);
  world.dice(12);
  resolved(await persuade());
  world.clearDice();
  scene(["sollen wir uns als wachen verkleiden?"]);
  world.dice(12);
  resolved(await world.invoke("social_check", { characterId: bjark.id, npc: "Kael", approach: "persuade" }));
  world.clearDice();
  scene(["sollen wir uns als wachen verkleiden?"]);
  world.dice(12);
  const own = await ai.invoke("request_roll", { characterId: kael.id, kind: "skill_check", skill: "persuasion", difficulty: "moderate" });
  world.clearDice();
  assert.equal(typeof resolved(own).total, "number");
});

// ---- the narrated turn ----

await test("In a narrated turn, the narrator's Persuasion toward Kael is refused, nothing is rolled, and Kael answers in his own voice.", async () => {
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  world.say("dm", "Das Tor ist verschlossen. Kael lehnt an der Mauer und wartet.");
  const before = rolls();
  model.words([ASKS]);
  model.script([
    reply({ calls: [call("relationship_beat", { characterId: bjark.id, subject: "Kael", beat: "gift", note: "Bjark schlägt vor, den Siegelring zu nutzen." })] }),
    reply({ text: "Kael hebt eine Braue. „Der Siegelring? Könnte klappen. Oder er bringt uns an den Galgen.“" }),
  ]);
  const dm = await model.turn(world, "was hältst du davon, wenn wir es mit dem siegelring versuchen?", bjark.id, bjark.userId);
  assert.equal(rolls(), before, "the turn rolled dice against Kael");
  const sent = model.requests.flatMap((request) => model.results(request)).map((entry) => JSON.stringify(entry.result));
  assert.ok(sent.some((text) => PARTY.test(text)), `no refusal reached the narrator: ${sent.join(" | ").slice(0, 400)}`);
  assert.match(dm?.content ?? "", /Kael hebt eine Braue/);
});

model.close();
finish();
