// How many small reads a turn waits on once its story is on screen. They run
// one after another on a local server, so each is one to five seconds the
// table looks at a finished story and cannot answer (run 35/36 on
// Qwen3.6-35B, 2026-12-24: 16 to 23 seconds a turn). Held here, on real turns
// at a German table against the fake model: no passage is read twice for the
// same thing, and what a read is for is still found.
//
// Usage: node scripts/test-reader-calls-per-turn.mjs
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { TRAINED, combatKit } from "./lib/enforce-combat.mjs";
import { askedOf, isItemLook, isItemRead, isReaderRequest, readerJob } from "./lib/claims-reader.mjs";
import { call, failure, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { normalizeCreatureName } = await import("../src/lib/dm/engine-boundary.ts");
const { upsertNpc } = await import("../src/lib/db/npcs.ts");
const { test, finish } = suite("test-reader-calls-per-turn");

// Every model call as it goes out. While failClaims counts, a claims read is
// answered with words that hold no answer.
let failClaims = 0;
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
  assert.deepEqual(reads(), ["party_split", "player_word", "claims", "item_moves"]);
});

const FINAL = `"Dann beeilt euch", sagt Garrick und schiebt den Riegel zurück. Kalte Luft zieht herein, und der Weg zum Ufer liegt offen vor euch.${TAIL}`;
const grant = (item) => call("grant_item", { characterId: kara.id, items: [{ item, tags: [] }] });
const fourCalls = (text) => [reply({ calls: [grant("Seil")] }), reply({ calls: [grant("Fackel")] }), reply({ calls: [grant("Kreide")] }), reply({ text })];

await test("the last reply of a turn that spends its four calls is read once, for its asides and for all the turn's end holds it to", async () => {
  const note = "Ich trage das gleich noch in die Liste ein.";
  const message = await play("Ich packe Seil und Fackeln zusammen.", fourCalls(`${FINAL} ${note}`), { claims: [[{ kind: "aside", quote: note }, { kind: "speaker", ref: garrick.id, quote: "Dann beeilt euch" }]] });
  show("action, four calls");
  assert.deepEqual(reads(), ["party_split", "claims", "item_moves"]);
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

model.close();
world.close();
finish();
