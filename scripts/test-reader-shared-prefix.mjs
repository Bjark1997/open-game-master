// The small reads of a turn (whether the party parts, the players' words, the
// claims, things changing hands, bodies held or down, the ticked steps) go to
// one slot of a local server, one after another. Each had instructions of its
// own ahead of the passage they all read, so the server reused nothing from
// one to the next and read three thousand tokens for each. Held here, on real
// turns against the fake model:
//
// 1. to a local server every read of every turn opens on the same first
//    message, byte for byte, and the reads of one reply share the message
//    after it too, the reply alone;
// 2. what is asked comes last, and says everything the read's own prompt did;
// 3. a hosted backend is sent each read as it was.
//
// A hybrid model's cache resumes only where a message starts, so what is
// shared is counted in whole messages, never in characters of a changed one.
//
// Usage: node scripts/test-reader-shared-prefix.mjs
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { askedOf, isItemRead, isReaderRequest, readerJob } from "./lib/claims-reader.mjs";
import { fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { readerAdditions, readerSystem } = await import("../src/lib/dm/claims-logic.ts");
const { OTHER_JOB } = await import("../src/lib/dm/reader-call-logic.ts");
const { messagesForReader, messagesForStoryReader } = await import("../src/lib/dm/reader-call.ts");
const { readWords } = await import("../src/lib/dm/player-word-read.ts");
const { readCastAsked } = await import("../src/lib/dm/cast-asked.ts");
const { readItemMoves } = await import("../src/lib/dm/item-claims.ts");
const { judgeWaypoints } = await import("../src/lib/dm/waypoint-tick.ts");
const { normalizeStoryArc } = await import("../src/lib/dm/arc-logic.ts");
const { setStoryArc } = await import("../src/lib/db/campaigns.ts");
const { setNpcState, upsertNpc } = await import("../src/lib/db/npcs.ts");
const { parseNpcState } = await import("../src/lib/dm/npc-state-logic.ts");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok: ${name}`);
}

// Every model call in the order it went out: the fake keeps each kind apart.
const sent = [];
const fetchBefore = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith("/chat/completions") && typeof init?.body === "string") {
    sent.push(JSON.parse(init.body));
  }
  return fetchBefore(url, init);
};

const PARTING = "You read what the players at a tabletop RPG table just said";
const WORDS = "You read what a tabletop RPG player wrote for their own character during a fight";
const CAST = "You read what a tabletop RPG player wrote for their own character and tell whether they cast one spell";
const kindOf = (body) => {
  const job = readerJob(body);
  if (isItemRead(body)) return "item_moves";
  if (isReaderRequest(body)) return askedOf(body).startsWith("Ask: taken") || askedOf(body).startsWith("Ask: paid") ? "item_look" : "claims";
  if (job.startsWith(PARTING)) return "party_split";
  if (job.startsWith(WORDS)) return "player_word";
  if (job.startsWith(CAST)) return "cast_asked";
  if (job.startsWith("You compare a game master's narration")) return "npc_state_guard";
  if (job.startsWith("You are checking which steps")) return "waypoint_judge";
  return "story";
};
// A read the fake has no answer for is asked again with the same request: one read.
const reads = () =>
  sent
    .map((body) => ({ kind: kindOf(body), messages: body.messages }))
    .filter((entry, at, every) => entry.kind !== "story" && JSON.stringify(every[at - 1]?.messages) !== JSON.stringify(entry.messages));
const tokens = (messages) => Math.round(messages.reduce((sum, message) => sum + message.content.length, 0) / 4);
// The whole messages two requests open on alike.
const alike = (a, b) => {
  let at = 0;
  while (at < Math.min(a.length, b.length) && a[at].role === b[at].role && a[at].content === b[at].content) at += 1;
  return a.slice(0, at);
};

const world = await openWorld({ gameSettings: { tableLanguage: "german", narrationGuard: true, ttsEnabled: false } });
const hero = world.addHero({ name: "Kara", class: "fighter", level: 3 });
world.addHero({ name: "Iris", class: "cleric", level: 3 });
setStoryArc(world.campaignId, normalizeStoryArc({
  version: 3,
  premise: "A drowned coast.",
  stakes: "The tide.",
  antagonist: "The Reeve",
  beats: Array.from({ length: 6 }, (_, i) => ({ text: `The party learns the ${i + 1}th part of what the bell was cast for`, status: i ? "pending" : "active", act: 1, ...(i ? {} : { waypoints: [{ kind: "npc", text: "Speak with Garrick", done: false }] }) })),
  acts: 1,
  finale: "The wheel is stopped.",
  saga: null,
  cast: [],
  events: [],
  subArcs: [],
  worldArcs: [],
  updatedAt: "2026-10-13T00:00:00.000Z",
}));
const garrick = upsertNpc({ campaignId: world.campaignId, name: "Garrick", trait: "speaks low", location: "The mill" });
// On record as held, so the narration naming him is compared with it.
setNpcState(garrick.id, parseNpcState(JSON.stringify({ custody: "captive", heldBy: "Kara", restraint: "bound" })));

const model = await fakeModel();
await model.pointAt(world);
const words = { acts: true, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false };
model.words([words, words, words]);
const TOLD = [
  "Garrick hebt den Kopf und stellt den Krug ab. \"Die Glocke? Die hat seit dem Winter keiner mehr läuten hören\", sagt Garrick und reicht dir einen Schlüssel an einem nassen Band. Hinter ihm knarrt das Mühlrad.",
  "Garrick wischt den Tisch und nickt zur Tür. \"Geht nach Einbruch der Nacht\", sagt Garrick leise, \"und nehmt kein Licht mit.\" Draußen schlägt Wasser gegen das Holz.",
];
const turns = [];
for (const [at, line] of ["Ich setze mich zu Garrick und frage nach der Glocke.", "Ich nehme den Schlüssel und frage, wann wir gehen sollen."].entries()) {
  sent.length = 0;
  model.script([reply({ text: TOLD[at] })]);
  await model.turn(world, line, hero.id, hero.userId);
  await settleQueue(world.campaignId);
  turns.push(reads());
}
sent.length = 0;
const CAST_LINE = "Ich lege Garrick die Hände auf und wirke Wunden heilen.";
await readWords(world.campaign(), CAST_LINE);
model.castAsked([{ casts: true, on: "Garrick" }]);
await readCastAsked(world.campaign(), { caster: "Iris", spell: "Cure Wounds" }, [{ content: CAST_LINE, intent: null }], ["Kara", "Garrick"]);
await judgeWaypoints(world.campaignId, 0);
const small = reads();

const all = [...turns.flat(), ...small];
let last = null;
for (const entry of all) {
  const kept = last ? tokens(alike(last.messages, entry.messages)) : 0;
  console.log(`   ${entry.kind}: ${tokens(entry.messages)} tokens, ${kept} of them the read before it left (${Math.round((kept / tokens(entry.messages)) * 100)}%)`);
  last = entry;
}

await test("every read of every turn opens on the same first message, and the longest part of it", () => {
  const kinds = new Set(all.map((entry) => entry.kind));
  for (const kind of ["party_split", "claims", "item_moves", "npc_state_guard", "player_word", "cast_asked", "waypoint_judge"]) {
    assert.ok(kinds.has(kind), `the turns made the ${kind} read`);
  }
  const standing = all[0].messages[0].content;
  assert.ok(standing.length > 8_000, "the shared start is a long one");
  for (const entry of all) {
    assert.equal(entry.messages.length, 3, `${entry.kind}: instructions, passage, question`);
    assert.equal(entry.messages[0].content, standing, `${entry.kind}: the first message is another`);
    assert.ok(entry.messages[0].content.length > entry.messages[2].content.length, `${entry.kind}: more is asked than shared`);
  }
});

await test("the reads of one reply share it, and run one after another", () => {
  turns.forEach((entries, at) => {
    assert.deepEqual(entries.map((entry) => entry.kind), ["party_split", "player_word", "claims", "item_moves", "npc_state_guard"]);
    for (const entry of entries.slice(2)) {
      assert.equal(entry.messages[1].content, `Narration:\n<<<\n${TOLD[at]}\n>>>`, `${entry.kind}: the reply, and nothing of the read's own`);
    }
  });
});

await test("what a claims read asks besides the standing instructions is told in its message, word for word", () => {
  const claims = turns[0].find((entry) => entry.kind === "claims");
  const asked = claims.messages[2].content;
  assert.match(asked, /^Claim kinds besides those above, for this message:\n- /);
  assert.match(asked, /\n- \{"kind":"speaker"/);
  assert.match(asked, /\nAsk: [a-z_, ]*speaker/);
  // Every line of the prompt this read had is in one of the two.
  for (const extras of [
    { speakers: true, alongside: true, bonds: "romance", attempts: true, arrivals: true, clock: true },
    { speakers: true, alongside: false, bonds: null, attempts: false, arrivals: false, clock: false },
    { speakers: false, alongside: true, bonds: "kindness", attempts: false, arrivals: true, clock: false },
  ]) {
    const told = new Set(`${readerSystem(["stealth"], false)}\n${readerAdditions(extras)}`.split("\n"));
    const own = readerSystem(["stealth"], extras.speakers, extras.alongside, extras.bonds, extras.attempts, extras.arrivals, extras.clock);
    assert.deepEqual(own.split("\n").filter((line) => !told.has(line)), []);
  }
  assert.equal(readerAdditions({ speakers: false, alongside: true, bonds: null, attempts: false, arrivals: false, clock: false }), "");
});

await test("a small read sets the standing instructions aside before its own", () => {
  for (const entry of all.filter((read) => ["party_split", "player_word", "cast_asked", "npc_state_guard", "waypoint_judge"].includes(read.kind))) {
    assert.ok(entry.messages[2].content.startsWith(`${OTHER_JOB}\n\n`), entry.kind);
  }
});

await test("the cast a player asked for is read behind the same words another read of them had, and says all its own prompt did", () => {
  const [word, cast] = ["player_word", "cast_asked"].map((kind) => small.find((entry) => entry.kind === kind));
  assert.equal(alike(word.messages, cast.messages).length, 2, "the instructions and the words are read again");
  for (const part of [CAST, '{"casts":true|false,"on":NAME|"self"|null}', "Character: Iris", "Spell: Cure Wounds", "Listed creatures: Kara, Garrick"]) {
    assert.ok(cast.messages[2].content.includes(part), part);
  }
});

await test("the same reply asked about another turn's words is another reading, not a kept one", async () => {
  const text = "Garrick reicht dir den Schlüssel und nickt.";
  const before = model.itemRequests.length;
  for (const said of ["Ich nehme den Schlüssel.", "Ich lehne den Schlüssel ab.", "Ich lehne den Schlüssel ab."]) {
    await readItemMoves(world.campaign(), { label: "test", text, words: [{ name: "Kara", text: said }], sheets: [world.sheet(hero.id)] });
  }
  assert.equal(model.itemRequests.length - before, 2);
});

await test("a hosted backend, an agent program and a judge on another model than the readers' are sent what they were", () => {
  const own = [{ role: "system", content: "Its own." }, { role: "user", content: "Narration: x" }];
  const ask = { own, heading: "Narration", passage: "x", question: "Its own." };
  const local = world.campaign().settings;
  assert.equal(messagesForReader(local, ask).length, 3);
  assert.equal(messagesForStoryReader(local, ask).length, 3);
  for (const base of ["https://api.openai.com/v1", "https://openrouter.ai/api/v1"]) {
    assert.equal(messagesForReader({ ...local, customBaseUrl: base }, ask), own, base);
  }
  assert.equal(messagesForReader({ ...local, textProvider: "harness" }, ask), own);
  assert.equal(messagesForReader({ ...local, utilityProvider: "custom", utilityBaseUrl: "https://openrouter.ai/api/v1", utilityModel: "a-model" }, ask), own);
  assert.equal(messagesForStoryReader({ ...local, utilityModel: "another-model" }, ask), own);
});

model.close();
world.close();
console.log(`${passed} checks passed`);
