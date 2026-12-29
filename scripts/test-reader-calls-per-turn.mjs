// How many small reads a turn waits on once its story is on screen. They run
// one after another on a local server, so each is one to five seconds the
// table looks at a finished story and cannot answer (run 35/36 on
// Qwen3.6-35B, 2026-12-24: 16 to 23 seconds a turn). Held here, on real turns
// at a German table against the fake model: no passage is read twice for the
// same thing, a read that needs only the players' words runs while the story
// is still being written where the server has a slot for it, and what a read is
// for is still found.
//
// Usage: node scripts/test-reader-calls-per-turn.mjs
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { TRAINED, combatKit } from "./lib/enforce-combat.mjs";
import { askedOf, isItemLook, isItemRead, isReaderRequest, readerJob } from "./lib/claims-reader.mjs";
import { call, failure, fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { normalizeCreatureName } = await import("../src/lib/dm/engine-boundary.ts");
const { claimsByPassage, claimsLeft } = await import("../src/lib/dm/item-read-logic.ts");
const { upsertNpc } = await import("../src/lib/db/npcs.ts");
const { test, finish } = suite("test-reader-calls-per-turn");

// Every model call as it goes out. While failClaims counts, a claims read is
// answered with words that hold no answer.
let failClaims = 0;
// The answer to the next streamed story call (slow, below), or the script's.
let nextStory = null;
const sent = [];
const fetchBefore = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (!String(url).endsWith("/chat/completions") || typeof init?.body !== "string") {
    return fetchBefore(url, init);
  }
  const body = JSON.parse(init.body);
  sent.push(body);
  if (failClaims > 0 && kindOf(body) === "claims") {
    failClaims -= 1;
    return new Response(JSON.stringify({ choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "Nichts." } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (nextStory && body.stream && kindOf(body) === "story") {
    const { respond } = nextStory;
    nextStory = null;
    return respond();
  }
  return fetchBefore(url, init);
};
const kindOf = (body) => {
  const job = readerJob(body);
  if (isItemRead(body)) return "item_moves";
  if (isItemLook(body)) return "item_look";
  if (isReaderRequest(body)) return "claims";
  if (job.startsWith("You read what the players at a tabletop RPG table just said")) return "party_split";
  if (job.startsWith("You read what a tabletop RPG player wrote for their own character during a fight")) return "player_word";
  return "story";
};
const calls = () => sent.map(kindOf);
const reads = () => calls().filter((kind) => kind !== "story");
// The kinds a claims read was asked for.
const kindsAsked = (body) => (/(?:^|\n)Ask: ([a-z_, ]+)\n/.exec(askedOf(body))?.[1] ?? "").split(", ");
const claimsReads = () => sent.filter((body) => kindOf(body) === "claims").map(kindsAsked);

const world = await openWorld({ gameSettings: { tableLanguage: "german", narrationGuard: true, ttsEnabled: false } });
const kara = world.addHero({ name: "Kara", class: "fighter", level: 5, features: ["Extra Attack"], currentHp: 40, maxHp: 40, proficiencies: TRAINED, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }, { name: "Rations (1 day)", qty: 10, tags: [] }] });
world.addHero({ name: "Iris", class: "cleric", level: 5 });
const garrick = upsertNpc({ campaignId: world.campaignId, name: "Garrick", trait: "speaks low", location: "Die Mühle" });
const model = await fakeModel();
await model.pointAt(world);

const WORDS = { acts: true, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false };
const TAIL = " Draußen schlägt Wasser gegen das Holz der Mühle, und hinter der Tür knarrt das alte Rad im Takt.";
const play = async (line, script, { items = [], claims = [], words = [WORDS] } = {}) => {
  model.script(script);
  model.claims(claims);
  model.items(items);
  model.words(words);
  sent.length = 0;
  return model.turn(world, line, kara.id, kara.userId);
};
const show = (name) => console.log(`   ${name}: ${reads().length} reads: ${reads().join(", ")}`);

await test("a talk is read once for each thing", async () => {
  await play("Ich setze mich zu Garrick und frage nach der Glocke.", [reply({ text: `"Die hat seit dem Winter keiner läuten hören", sagt Garrick und stellt den Krug ab.${TAIL}` })]);
  show("talk");
  // The players' words are read at the turn's start (r62), beside the parting read, so the first call can be told what kind of turn it is.
  assert.deepEqual(reads(), ["player_word", "party_split", "claims", "item_moves"]);
});

const FINAL = `"Dann beeilt euch", sagt Garrick und schiebt den Riegel zurück. Kalte Luft zieht herein, und der Weg zum Ufer liegt offen vor euch.${TAIL}`;
const grant = (item) => call("grant_item", { characterId: kara.id, items: [{ item, tags: [] }] });
const fourCalls = (text) => [reply({ calls: [grant("Seil")] }), reply({ calls: [grant("Fackel")] }), reply({ calls: [grant("Kreide")] }), reply({ text })];

await test("the last reply of a turn that spends its four calls is read once, for its asides and for all the turn's end holds it to", async () => {
  const note = "Ich trage das gleich noch in die Liste ein.";
  const message = await play("Ich packe Seil und Fackeln zusammen.", fourCalls(`${FINAL} ${note}`), { claims: [[{ kind: "aside", quote: note }, { kind: "speaker", ref: garrick.id, quote: "Dann beeilt euch" }]] });
  show("action, four calls");
  assert.deepEqual(reads(), ["player_word", "party_split", "claims", "item_moves"]);
  const [kinds] = claimsReads();
  for (const kind of ["aside", "cast", "fight_start", "speaker"]) {
    assert.ok(kinds.includes(kind), `${kind} was not asked: ${kinds}`);
  }
  assert.ok(!message.content.includes(note), "the aside reached the table");
  assert.match(message.content, /Dann beeilt euch/);
  assert.deepEqual(message.speech.map((entry) => entry.speaker.name), ["Garrick"], "who speaks is stored from the one read");
});

await test("a claim in the sentence an aside took with it is not held against the story that is left", async () => {
  const note = "Ich wirke gleich Feuerball und trage den Zauber ein.";
  const message = await play("Ich packe noch einmal um.", fourCalls(`Kara schnürt den Rucksack neu und prüft jeden Riemen.${TAIL} ${note}`), {
    claims: [[{ kind: "aside", quote: note }, { kind: "cast", caster: kara.id, spell: "Fireball", quote: "Ich wirke gleich Feuerball" }]],
  });
  assert.equal(calls().filter((kind) => kind === "story").length, 4, "no rewrite was asked for a sentence nobody reads");
  assert.match(message.content, /schnürt den Rucksack/);
});

await test("a last reply whose read failed is read again at the turn's end", async () => {
  model.script(fourCalls(`Kara zählt die Fackeln und legt sie nebeneinander auf den Tisch.${TAIL}`));
  model.claims([]);
  model.items([]);
  sent.length = 0;
  failClaims = 2;
  await model.turn(world, "Ich zähle nach, was wir haben.", kara.id, kara.userId);
  assert.ok(claimsReads().length >= 2 && failClaims === 0, `read ${claimsReads().length} time(s)`);
  assert.ok(claimsReads().at(-1).includes("cast"));
});

const pack = (name) => world.sheet(kara.id).equipment.filter((line) => line.name.toLowerCase() === name.toLowerCase()).reduce((sum, line) => sum + line.qty, 0);
const itemReads = () => sent.filter((body) => kindOf(body) === "item_moves").map((body) => body.messages[1].content);
const GIFT = `Garrick löst einen nassen Schlüssel vom Band und legt ihn dir in die Hand.${TAIL}`;
const AFTER = `Garrick nickt zur Tür. "Geht nach Einbruch der Nacht", sagt er leise, "und nehmt kein Licht mit."`;
const key = { kind: "item", who: kara.id, change: "gains", item: "nasser Schlüssel", quote: "legt ihn dir in die Hand" };

await test("an action told in two replies is read once for the things both move, and the one its tool recorded is not booked twice", async () => {
  const message = await play("Ich nehme den Schlüssel.", [reply({ text: GIFT, calls: [grant("Nasser Schlüssel")] }), reply({ text: AFTER })], { items: [[key]] });
  show("action, item");
  assert.deepEqual(reads(), ["player_word", "party_split", "claims", "claims", "item_moves"]);
  assert.ok(itemReads()[0].includes(GIFT) && itemReads()[0].includes(AFTER), "one read of both passages");
  assert.match(message.content, /legt ihn dir in die Hand/);
  assert.equal(calls().filter((kind) => kind === "story").length, 2);
  assert.equal(pack("Nasser Schlüssel"), 1);
});

await test("a thing the first of two replies hands over with no tool behind it still sends the narrator back, and reaches the pack", async () => {
  const lamp = `Garrick nimmt die Ration entgegen, stellt eine Öllampe vor dir ab, und du steckst sie ein.${TAIL}`;
  const after = `Garrick bricht ein Stück ab, kaut und wünscht euch eine trockene Nacht.${TAIL}`;
  await play(
    "Ich gebe ihm eine Ration und bitte um Licht für den Weg.",
    [reply({ text: lamp, calls: [call("remove_item", { characterId: kara.id, item: "Rations", qty: 1 })] }), reply({ text: after }), reply({ calls: [grant("Öllampe")] }), reply({ text: after.replace("trockene", "ruhige") })],
    { items: [[{ kind: "item", who: kara.id, change: "gives", item: "i2", said: true, quote: "Garrick nimmt die Ration entgegen" }, { kind: "item", who: kara.id, change: "gains", item: "Öllampe", quote: "stellt eine Öllampe vor dir ab" }]] },
  );
  assert.equal(pack("Rations (1 day)"), 9, "the ration its tool took is not taken again");
  assert.ok(calls().includes("item_look"), "the gain was asked about once more");
  assert.match(JSON.stringify(model.requests.at(-2).messages), /no tool moved this turn[\s\S]*Öllampe/);
  assert.equal(pack("Öllampe"), 1);
});

await test("coin the last reply tells is still read and credited", async () => {
  const before = world.sheet(kara.id).gold;
  const paid = `Garrick zählt dir 7 Goldmünzen in die Hand und brummt zufrieden.${TAIL}`;
  await play("Ich nehme den Lohn für die Arbeit an der Mühle.", fourCalls(paid), { items: [[{ kind: "item", who: kara.id, change: "gains", item: "7 gp", quote: "zählt dir 7 Goldmünzen in die Hand" }]] });
  assert.equal(world.sheet(kara.id).gold, before + 7);
});

await test("a passage the guard cut a sentence from keeps what was read of it", async () => {
  const lie = "Mit einem Wink wirkt Kara Feuerball auf den Kamin.";
  const text = `Garrick reicht dir ein Stück Kreide, und du steckst es ein.${TAIL} Der Wind drückt den Rauch in die Stube zurück, und irgendwo oben schlägt ein Laden. ${lie}`;
  const chalk = { kind: "item", who: kara.id, change: "gains", item: "Kreide", quote: "reicht dir ein Stück Kreide" };
  const message = await play("Ich nehme die Kreide.", [reply({ calls: [grant("Kreide")] }), reply({ text }), failure(500)], {
    items: [[chalk], [chalk]],
    claims: [[{ kind: "cast", caster: kara.id, spell: "Fireball", quote: lie }]],
  });
  assert.ok(message.content.includes("Stück Kreide") && !message.content.includes("Feuerball"), message.content);
  assert.equal(itemReads().length, 1);
});

await test("a kept reading covers only what is left of the passage it read", () => {
  const claim = (quote) => ({ kind: "item", character: "k", name: "Kara", change: "gains", item: "x", quote });
  const told = "Er gibt dir den Ring. Du steckst ihn ein. \"Danke\", sagst du. Draußen regnet es.";
  const claims = [claim("Er gibt dir den Ring."), claim("Draußen regnet es.")];
  assert.deepEqual(claimsLeft(claims, told, "Er gibt dir den Ring. Du steckst ihn ein."), [claims[0]]);
  assert.equal(claimsLeft(claims, told, "Er gibt dir den Ring nicht. Du steckst ihn ein."), null, "a rewritten sentence is read");
  assert.equal(claimsLeft([claim("Er gibt dir den Ring. Du steckst ihn ein.")], told, "Du steckst ihn ein. Draußen regnet es."), null, "half of what a claim quotes was cut");
  assert.deepEqual(claimsByPassage(claims, ["Draußen regnet es.", "Er gibt dir den Ring."]), [[claims[1]], [claims[0]]]);
  assert.deepEqual(claimsByPassage([claim("nirgends")], ["a", "b"]).map((list) => list.length), [0, 1]);
});

const kit = await combatKit(world);
await test("in a fight, a hit the last reply tells and the dice missed is still found and cut, in one read", async () => {
  await kit.fight(1);
  kit.giveTurn(kara.id);
  const [foe] = world.enemies();
  kit.place(kara.id, 2, 2);
  kit.place(foe.id, 3, 2);
  world.clearDice();
  world.dice(2, 10, 10);
  const check = () => call("request_roll", { characterId: kara.id, kind: "skill_check", skill: "perception", difficulty: "easy" });
  const lie = "Die Klinge fährt dem Goblin tief in die Seite.";
  const scene = "Regen peitscht über den Hof, und der Goblin umkreist Kara mit erhobener Keule und schmalen gelben Augen.";
  const hit = { kind: "hit", target: normalizeCreatureName(kit.enemy(foe.id).displayName, "german"), quote: lie };
  const message = await play(
    "Ich greife den Goblin mit dem Langschwert an.",
    [
      reply({ calls: [call("pc_attack", { characterId: kara.id, targetEnemyId: foe.id, weapon: "Longsword" })] }),
      reply({ calls: [check()] }),
      reply({ calls: [check()] }),
      reply({ text: `${scene} ${lie}` }),
      failure(500),
    ],
    { claims: [[hit]] },
  );
  world.clearDice();
  show("fight, four calls");
  assert.deepEqual(reads(), ["player_word", "claims"]);
  assert.ok(message.content.includes(scene) && !message.content.includes(lie), message.content);
});

// ---- the read that needs only the players' words ----

// A story reply whose first words are out while the rest is not: it ends once
// the words read has been asked for, or after `ms` without one.
const slow = (text, tools = [], ms = 1500) => {
  const asked = () => calls().filter((kind) => kind === "player_word").length;
  const encoder = new TextEncoder();
  const chunk = (delta, finish = null) => encoder.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
  const seen = { during: 0 };
  const body = () => new ReadableStream({
    async start(controller) {
      controller.enqueue(chunk({ content: text }));
      const until = Date.now() + ms;
      while (asked() === 0 && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      seen.during = asked();
      if (tools.length) {
        controller.enqueue(chunk({ tool_calls: tools.map((entry, index) => ({ index, id: entry.id, type: "function", function: { name: entry.name, arguments: JSON.stringify(entry.args) } })) }));
      }
      controller.enqueue(chunk({}, "stop"));
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  return { seen, respond: () => new Response(body(), { status: 200, headers: { "Content-Type": "text/event-stream" } }) };
};

async function slotTable(slots) {
  const table = await openWorld({ gameSettings: { tableLanguage: "german", narrationGuard: true, ttsEnabled: false } });
  const hero = table.addHero({ name: "Kara", class: "fighter", level: 3 });
  const backend = await fakeModel(slots ? { slots } : {});
  await backend.pointAt(table);
  const go = async (line, reading, first, rest = []) => {
    backend.script(rest);
    backend.words([reading]);
    sent.length = 0;
    nextStory = first;
    const message = await backend.turn(table, line, hero.id, hero.userId);
    await settleQueue(table.campaignId);
    return message;
  };
  return { backend, table, hero, go, close: () => (backend.close(), table.close()) };
}

const TWO = await slotTable(2);
await test("with a slot beside the turn's, the players' words are read while the reply is written, once", async () => {
  const first = slow(`"Die Glocke schweigt seit dem Winter", murmelt der Müller.${TAIL}`);
  await TWO.go("Ich frage den Müller nach der Glocke.", WORDS, first);
  assert.equal(first.seen.during, 1, "the read waited for the reply to end");
  assert.equal(calls().filter((kind) => kind === "player_word").length, 1);
  assert.ok(calls().indexOf("player_word") < calls().indexOf("claims"));
});

await test("an attack those words declare still sends the narrator back to start the fight", async () => {
  const first = slow(`Du stürmst auf den Wegelagerer zu, und er reißt den Knüppel hoch.${TAIL}`);
  await TWO.go("Ich stürme auf den Wegelagerer los und schlage zu.", { ...WORDS, attacks: true }, first, [reply({ text: `Der Wegelagerer weicht zurück und hebt beide Hände.${TAIL}` })]);
  assert.equal(first.seen.during, 1);
  assert.ok(TWO.backend.requests.some((body) => /A player declared an attack/.test(JSON.stringify(body.messages))), "the declared attack went by");
});

await test("a call the reply then makes is held to the same reading, read once", async () => {
  const first = slow("Du zählst die Münzen auf den Tisch.", [call("modify_gold", { characterId: TWO.hero.id, delta: -5, reason: "gezählt" })]);
  const before = TWO.table.sheet(TWO.hero.id).gold;
  await TWO.go("Ich zähle die Münzen in meinem Beutel.", { ...WORDS, acts: false, looks: true }, first, [reply({ text: `Fünf Münzen liegen vor dir, und keine fehlt.${TAIL}` })]);
  assert.equal(calls().filter((kind) => kind === "player_word").length, 1);
  assert.equal(TWO.table.sheet(TWO.hero.id).gold, before, "a look paid nothing");
});
TWO.close();

const ONE = await slotTable(0);
await test("a server with one slot is asked only once the reply is whole, and not at all when it called a tool", async () => {
  const first = slow(`Der Müller schüttelt den Kopf und schweigt eine Weile.${TAIL}`, [], 300);
  await ONE.go("Ich warte auf seine Antwort.", WORDS, first);
  // r62: the one read runs at the turn's start, before the first call, so on a
  // server with one slot it never lands between two calls of the reply; it is
  // already in when the reply begins, and it is still the only one.
  assert.equal(first.seen.during, 1, "the read was made before the reply began");
  assert.equal(calls().filter((kind) => kind === "player_word").length, 1);
  assert.ok(calls().indexOf("player_word") < calls().indexOf("story"), "read before the first call");
  const second = slow(`Du legst Seil und Haken bereit.${TAIL}`, [call("grant_item", { characterId: ONE.hero.id, items: [{ item: "Seil", tags: [] }] })], 300);
  await ONE.go("Ich nehme das Seil vom Haken.", WORDS, second, [reply({ text: `Das Seil liegt schwer über deiner Schulter.${TAIL}` })]);
  assert.equal(calls().filter((kind) => kind === "player_word").length, 1, "one read for the turn, whatever the reply calls");
});
ONE.close();

model.close();
world.close();
finish();
