// The model is told what kind of turn it is at the point of use (r62). Lauf 5
// told a hero's deed in the text after a suggestion in 6 of 6 clear cases: the
// prompt said "[Bjark | attempt] ..." and "Resolve what the players just did",
// and the reading that knows the line only proposed ran after the telling. The
// one word reading now runs at the turn's start, beside the prompt's build, and
// when it finds no deed a short directive closes the prompt: the character does
// nothing, the companions and the world answer, the player decides. A declared
// deed, a missing reading and a fight get none, and the read is still one per turn.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-talk-cue");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
await aiEngine(world);
const { updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const { TALK_ONLY_CUE } = await import("../src/lib/dm/dialogue-turn-logic.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);

const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: true };
const DO = { ...TALK, acts: true, asks: false };
const LOOK = { ...TALK, looks: true };
// The table-language note is appended after the prompt on every call, so the cue is among the last two.
const lastOf = (request) => request.messages.slice(-2).map((message) => String(message.content ?? "")).join("\n");
const cueIn = (request) => request.messages.some((message) => String(message.content ?? "").includes("[This turn]"));
let n = 0;
const scene = (language, words) => {
  updateGameSettings(world.campaignId, { tableLanguage: language });
  world.say("dm", "Zwei Wachen stehen vor dem Tor.");
  n += 1;
  model.script([reply({ text: `Kael sieht zu den Wachen ${"und wartet ".repeat(n + 1)}. \"Was meinst du, Bjark?\"` })]);
  model.words(words);
  return n;
};

await test("the cue is exported plain English and small", () => {
  assert.match(TALK_ONLY_CUE, /^\[This turn\]/);
  assert.match(TALK_ONLY_CUE, /only talked, asked or suggested/);
  assert.match(TALK_ONLY_CUE, /decide/);
  assert.ok(TALK_ONLY_CUE.length < 520, String(TALK_ONLY_CUE.length));
});

for (const [language, line] of [
  ["german", "wir könnten schauen ob die Wachen einen Schlüssel haben, was meinst du?"],
  ["french", "on pourrait voir si les gardes ont une clé, qu'en penses-tu ?"],
  ["spanish", "podríamos ver si los guardias tienen una llave, ¿qué opinas?"],
  ["italian", "potremmo vedere se le guardie hanno una chiave, che ne pensi?"],
  ["russian", "мы могли бы проверить, нет ли у стражи ключа, что скажешь?"],
  ]) {
  await test(`${language}: a reading without a deed puts the directive last in the first call, read once`, async () => {
    scene(language, [TALK]);
    await model.turn(world, `${line} #${n}`, hero.id, hero.userId);
    const first = model.requests[0];
    assert.ok(lastOf(first).includes(TALK_ONLY_CUE), lastOf(first));
    assert.equal(model.wordRequests.length, 1, "one word read for the turn");
  });
}

await test("english: a bare proposal is found by the server's markers and pays no read; any other line is read like every language's", async () => {
  scene("english", []);
  await model.turn(world, `we could see whether the guards have a key #${n}`, hero.id, hero.userId);
  assert.ok(lastOf(model.requests[0]).includes(TALK_ONLY_CUE), lastOf(model.requests[0]));
  assert.equal(model.wordRequests.length, 0, "no model read for a bare english proposal");
  scene("english", [TALK]);
  await model.turn(world, `what do you think about the guards' pockets? #${n}`, hero.id, hero.userId);
  assert.ok(lastOf(model.requests[0]).includes(TALK_ONLY_CUE), lastOf(model.requests[0]));
  assert.equal(model.wordRequests.length, 1);
  scene("english", [DO]);
  await model.turn(world, `I check the guard's pockets for a key #${n}`, hero.id, hero.userId);
  assert.ok(!model.requests.some(cueIn));
});

await test("a declared deed gets no directive, and neither does a missing reading of a line that is no proposal or question", async () => {
  scene("german", [DO]);
  await model.turn(world, `Ich durchsuche die Taschen des Wächters. #${n}`, hero.id, hero.userId);
  assert.ok(!model.requests.some(cueIn), "a deed is told as before");
  scene("german", []);
  await model.turn(world, `Ich durchsuche die Leiche, vielleicht hat sie einen Schlüssel. #${n}`, hero.id, hero.userId);
  assert.ok(!model.requests.some(cueIn), "no reading and a deed beside a maybe: no directive");
  scene("german", []);
  await model.turn(world, `Ich trete die Tür ein, oder? #${n}`, hero.id, hero.userId);
  assert.ok(!model.requests.some(cueIn), "no reading and a deed with a tag question: no directive");
});

// Real runs (r63): the reader's slot was busy with background reads and the
// reading took 4 to 12 s, past the 3 s the first call waited, so in 23 of 23
// turns that only talked the cue never reached the narrator.
await test("a reading that comes after several seconds still reaches the first call", async () => {
  scene("german", [{ after: 4500, reading: TALK }]);
  await model.turn(world, `vielleicht sollten wir den ring mal in den mechanismus stecken was meinst du kael #${n}`, hero.id, hero.userId);
  assert.ok(lastOf(model.requests[0]).includes(TALK_ONLY_CUE), lastOf(model.requests[0]));
  assert.equal(model.wordRequests.length, 1, "still one word read for the turn");
});

// With no reading at all (the reader down or slower still), the server's own
// words for a proposal or a question find the talk in every table language.
for (const [language, line] of [
  ["german", "ich würde sagen wir schauen erstmal ob die wachen einen schlüssel haben, oder?"],
  ["german", "vielleicht sollten wir den ring mal in den mechanismus stecken? was meinst du, Kael?"],
  ["english", "what do you think, Kael, shall we try the ring in the mechanism?"],
  ["english", "Kael, shall we try the ring in the mechanism? what do you think?"],
  ["french", "et si on mettait l'anneau dans le mécanisme ? qu'en penses-tu ?"],
  ["spanish", "¿y si ponemos el anillo en el mecanismo? ¿qué opinas?"],
  ["italian", "forse dovremmo mettere l'anello nel meccanismo, che ne pensi?"],
  ["russian", "может быть, вставим кольцо в механизм? что скажешь?"],
  ["russian", "может быть, нам вставить кольцо в механизм? что скажешь?"],
]) {
  await test(`${language}: no reading, and a line that only proposes or asks still gets the directive (${line.slice(0, 24)})`, async () => {
    scene(language, []);
    await model.turn(world, `${line} #${n}`, hero.id, hero.userId);
    assert.ok(lastOf(model.requests[0]).includes(TALK_ONLY_CUE), lastOf(model.requests[0]));
  });
}

// The Say box sends a line wrapped in quotes (speech.ts spokenLine).
for (const [language, line] of [
  ["german", "Wir sollten die Leiche durchsuchen."],
  ["english", "Let's go to the market."],
  ["german", "ich würde sagen wir schauen erstmal ob die wachen einen schlüssel haben, oder?"],
]) {
  await test(`${language}: no reading, and a Say-box line that only proposes gets the directive (${line.slice(0, 24)})`, async () => {
    const { spokenLine } = await import("../src/lib/dm/speech.ts");
    scene(language, []);
    await model.turn(world, spokenLine(`${line} #${n}`), hero.id, hero.userId);
    assert.ok(lastOf(model.requests[0]).includes(TALK_ONLY_CUE), lastOf(model.requests[0]));
  });
}

await test("no reading, and a question with no proposal in it (it may be a look): no directive", async () => {
  scene("german", []);
  await model.turn(world, `Was sehe ich hinter dem Tor? #${n}`, hero.id, hero.userId);
  assert.ok(!model.requests.some(cueIn));
});

await test("english: a deed beside a maybe is no bare proposal, and its reading decides", async () => {
  scene("english", [DO]);
  await model.turn(world, `I search the body, maybe there's a key on it. #${n}`, hero.id, hero.userId);
  assert.ok(!model.requests.some(cueIn), "a deed is told as before");
  assert.equal(model.wordRequests.length, 1, "the line is read");
});

await test("a look-only reading gets no talk directive (the look gate owns it)", async () => {
  scene("german", [LOOK]);
  await model.turn(world, `Ich sehe mir das Tor an. #${n}`, hero.id, hero.userId);
  assert.ok(!model.requests.some(cueIn));
});

await test("a reading that is late is not waited for beyond the limit", async () => {
  const { awaitTalkRead } = await import("../src/lib/dm/player-word.ts");
  const started = Date.now();
  await awaitTalkRead(new Promise(() => {}), 80);
  assert.ok(Date.now() - started < 400);
});

model.close();
world.close();
finish();
