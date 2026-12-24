// A search is not a trip (play test r32: "Ich durchsuche das Lager" had the
// AI call move_party). The AI's move_party needs a line that states going or
// arriving; while every line since the GM spoke only asks, looks or searches
// it is refused with a retry that says to describe what is here. The lead's
// direction, a person at the console and the engine's own calls move as before.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, call, fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-move-needs-going");
const { statesNoGoing } = await import("../src/lib/dm/player-word-logic.ts");
const lines = (...texts) => texts.map((content) => ({ content, card: null }));

await test("English: a search, a look or a count states no going; a trip, a question about going or a mixed line does.", () => {
  for (const line of ["I search the camp.", "We rummage through the tents.", "I look at the hole.", "I count my gold."]) {
    assert.equal(statesNoGoing(lines(line)), true, line);
  }
  for (const line of ["We head to the inn.", "I search the camp and then we walk to the inn.", "Can we go in?", "I open the door.", "Let's go."]) {
    assert.equal(statesNoGoing(lines(line)), false, line);
  }
  assert.equal(statesNoGoing([]), false);
  assert.equal(statesNoGoing([{ content: "I search the camp.", card: "attack" }]), false);
});

const MOVE = { name: "Der Wald", visionClear: false, layoutDescription: "Ein dichter Wald." };

async function table(language) {
  const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: language } });
  const ai = await aiEngine(world);
  const brom = world.addHero({ name: "Brom", class: "fighter", level: 3, maxHp: 30 });
  return { world, ai, brom, refusal: (out) => (out.ok === false ? String(out.error) : typeof out.result?.error === "string" ? out.result.error : null) };
}

await test("English: move_party after a search line is refused; after a going line it moves.", async () => {
  const model = await fakeModel();
  const { world, ai, brom, refusal } = await table("english");
  model.pointAt(world);
  world.say("dm", "Das Lager ist verlassen.");
  world.say("player", "I search the camp.", brom);
  ai.fresh();
  const held = await ai.invoke("move_party", MOVE);
  assert.match(refusal(held) ?? "", /move only when a player says they go/, JSON.stringify(held));
  assert.equal(held.result?.retry ?? held.retry, true);
  world.say("dm", "Das Lager ist verlassen.");
  world.say("player", "We head into the forest.", brom);
  ai.fresh();
  const moved = await ai.invoke("move_party", MOVE);
  assert.equal(refusal(moved), null, JSON.stringify(moved));
  world.close();
});

await test("German: the reader's moves=false refuses, moves=true or no reading moves, and the lead's direction moves.", async () => {
  const model = await fakeModel();
  const { world, ai, brom, refusal } = await table("german");
  model.pointAt(world);
  world.say("dm", "Das Lager ist verlassen.");
  world.say("player", "Ich durchsuche das Lager.", brom);
  ai.fresh();
  model.words([{ acts: true, holds: false, looks: false, moves: false }]);
  const held = await ai.invoke("move_party", MOVE);
  assert.match(refusal(held) ?? "", /move only when a player says they go/, JSON.stringify(held));
  world.say("dm", "Das Lager ist verlassen.");
  world.say("player", "Wir gehen in den Wald.", brom);
  ai.fresh();
  model.words([{ acts: true, holds: false, looks: false, moves: true }]);
  assert.equal(refusal(await ai.invoke("move_party", MOVE)), null);
  world.say("dm", "Das Lager ist verlassen.");
  world.say("player", "Wir sehen uns um.", brom);
  ai.fresh();
  model.words([{ acts: false, holds: false }]);
  assert.equal(refusal(await ai.invoke("move_party", MOVE)), null, "an unknown reading allows the move");
  world.close();
});

// The turn runs the model's move_party itself, in one batch with its other
// location calls, and that batch skipped the gate the dispatch applies (play
// test r33, K2#31: a look moved the party from the pasture to the village
// square). A whole scripted turn now, not the engine's door.
await test("A turn whose model moves the party after a look line leaves it where it stands; after a going line it moves.", async () => {
  const { getCurrentLocation } = await import("../src/lib/db/locations.ts");
  const model = await fakeModel();
  const world = await openWorld({ gameSettings: { ttsEnabled: false } });
  model.pointAt(world);
  const bran = world.addHero({ name: "Bran", class: "fighter", level: 3, maxHp: 40 });
  const move = (name) => reply({ calls: [call("move_party", { name, visionClear: false, layoutDescription: "Ein Platz mit einem Brunnen." })] });
  const play = async (line, entries) => {
    model.script(entries);
    await model.turn(world, line, bran.id, bran.userId);
    await settleQueue(world.campaignId);
  };
  await play("We head to the pasture.", [move("Die Schafweide"), reply({ text: "Die Weide liegt still im Morgenlicht." })]);
  assert.equal(getCurrentLocation(world.campaignId)?.name, "Die Schafweide");
  await play("I look at the sheep.", [move("Der Dorfplatz"), reply({ text: "Die Schafe grasen friedlich." }), reply({ text: "Die Schafe grasen friedlich." })]);
  assert.equal(getCurrentLocation(world.campaignId)?.name, "Die Schafweide", "a look moved the party");
  await play("We walk to the village square.", [move("Der Dorfplatz"), reply({ text: "Der Platz ist belebt." })]);
  assert.equal(getCurrentLocation(world.campaignId)?.name, "Der Dorfplatz");
  world.close();
});

// Play test 14, K1#8: "Ich gehe zum Händler und frage, was eine Fackel kostet."
// The parting read called it a walk (way 1, near, to the merchant); the word
// reading said moves=false, and move_party was refused as unstated. The two
// readings are independent: a walk the parting read found counts as going.
await test("German: a walk the parting read found lets move_party through although the word reading says moves=false; no walk found, or only a question, is still refused.", async () => {
  const { getCurrentLocation } = await import("../src/lib/db/locations.ts");
  const model = await fakeModel();
  const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: "german" } });
  model.pointAt(world);
  const sera = world.addHero({ name: "Sera", class: "rogue", level: 3, maxHp: 24 });
  world.addHero({ name: "Bran", class: "fighter", level: 3, maxHp: 30 });
  const start = await world.invoke("move_party", { name: "Der Brunnen", visionClear: false, layoutDescription: "Ein Brunnen." });
  assert.equal(start.ok, true);
  const move = reply({ calls: [call("move_party", { name: "Mühlbachs Handel", visionClear: false, layoutDescription: "Ein Laden." })] });
  const read = (quote, way, near = true) => ({ who: [{ name: "Sera", way, to: way ? "zum Händler" : "", near, quote }], done: true });
  const play = async (line, parting) => {
    model.script([move, reply({ text: "Es bleibt still." }), reply({ text: "Es bleibt still." })]);
    model.parting([parting]);
    model.words([{ acts: true, holds: false, looks: false, moves: false }]);
    await model.turn(world, line, sera.id, sera.userId);
    await settleQueue(world.campaignId);
    return getCurrentLocation(world.campaignId)?.name;
  };
  const walk = "Ich gehe zum Händler und frage, was eine Fackel kostet.";
  assert.equal(await play(walk, read("Ich gehe zum Händler", 1)), "Mühlbachs Handel", "the parting read found a walk");
  await world.invoke("move_party", { name: "Der Brunnen", visionClear: false, layoutDescription: "Ein Brunnen." });
  // The line itself names the walk (declaresWalkInWords), so a parting read that
  // found none no longer holds it; a line without a walk still is.
  assert.equal(await play(walk, read("Ich gehe zum Händler", 0, false)), "Mühlbachs Handel", "the words state the walk");
  await world.invoke("move_party", { name: "Der Brunnen", visionClear: false, layoutDescription: "Ein Brunnen." });
  assert.equal(await play("Ich schaue mir den Händlerstand an.", read("Ich schaue", 0, false)), "Der Brunnen", "a look is no walk");
  assert.equal(await play("Wo ist der Händler? Was kostet eine Fackel?", read("Wo ist der Händler?", 1)), "Der Brunnen", "a question is no walk");
  assert.equal(await play("Ich frage den Wirt nach dem Händler.", { who: [], done: false }), "Der Brunnen", "a line that only asks");
  world.close();
});

// One character at the table: the party-split reader never runs, party.walk
// stays null, and the word reading said moves=false for the same line. The
// German words themselves state the walk; questions, looks, searches,
// refusals and conditions do not.
await test("German, one hero: 'Ich gehe zum Händler und frage ...' lets move_party through with moves=false; a question, look, search, refusal or condition is refused.", async () => {
  const { getCurrentLocation } = await import("../src/lib/db/locations.ts");
  const model = await fakeModel();
  const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: "german" } });
  model.pointAt(world);
  const sera = world.addHero({ name: "Sera", class: "rogue", level: 3, maxHp: 24 });
  const start = await world.invoke("move_party", { name: "Der Brunnen", visionClear: false, layoutDescription: "Ein Brunnen." });
  assert.equal(start.ok, true);
  const move = reply({ calls: [call("move_party", { name: "Mühlbachs Handel", visionClear: false, layoutDescription: "Ein Laden." })] });
  const play = async (line) => {
    model.script([move, reply({ text: "Es bleibt still." }), reply({ text: "Es bleibt still." })]);
    model.words([{ acts: true, holds: false, looks: false, moves: false }]);
    await model.turn(world, line, sera.id, sera.userId);
    await settleQueue(world.campaignId);
    return getCurrentLocation(world.campaignId)?.name;
  };
  const back = () => world.invoke("move_party", { name: "Der Brunnen", visionClear: false, layoutDescription: "Ein Brunnen." });
  assert.equal(await play("Ich gehe zum Händler und frage, was eine Fackel kostet."), "Mühlbachs Handel");
  for (const line of ["Wo ist der Händler?", "Ich schaue mir den Händlerstand an.", "Ich suche eine Fackel.", "Ich gehe nicht zum Händler.", "Wenn ich zum Händler gehe, was kostet eine Fackel?"]) {
    await back();
    assert.equal(await play(line), "Der Brunnen", line);
  }
  world.close();
});

await finish();
