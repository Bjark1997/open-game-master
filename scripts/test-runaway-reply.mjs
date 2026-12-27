// A story reply that is no narration, cut while it streams
// (src/lib/dm/runaway-reply-logic.ts). When its reasoning budget ran out,
// Qwen3.6-35B went on thinking in the story itself, in English at a German
// table, to the reply cap: 430 seconds for "Ich kaufe das Seil."
//
// 1. the signs: a stretch of English at a table of another language, any of
//    them, and a length no style asks for; never reasoning a server left in
//    the reply, nor a call written as text;
// 2. on whole turns against the fake model: the runaway is cut early, the
//    call is asked again without thinking, and nothing of the first reply is
//    left in the draft or the story, whichever sign and whichever call;
// 3. what is left alone: a long German narration, a long English one at an
//    English table, prose beside a call; a second long reply is told.
//
// Usage: node scripts/test-runaway-reply.mjs
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { TRAINED } from "./lib/enforce-combat.mjs";
import { call, fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-runaway-reply");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: false } });
const { subscribe } = await import("../src/lib/events.ts");
const { updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const { getDmTurn, getLatestDmTurnId } = await import("../src/lib/db/dm-turns.ts");
const { createRunawayGuard, RUNAWAY_CHARS, toolNamesOf } = await import("../src/lib/dm/runaway-reply-logic.ts");
const kara = world.addHero({ name: "Kara", class: "fighter", level: 3, abilities: { str: 16 }, proficiencies: TRAINED });
const model = await fakeModel();
await model.pointAt(world);

// Prose that never repeats a passage, so the repetition guard has no part in
// it: each sentence is another pick from the lists.
function prose(chars, { who, does, where }, seed = 1) {
  let text = "";
  let state = seed;
  const pick = (list) => list[Math.floor((state = (state * 16_807) % 2_147_483_647) / 8) % list.length];
  for (let at = 0; text.length < chars; at += 1) {
    text += `${pick(who)} ${pick(does)} ${pick(where)}${at % 5 === 4 ? ".\n\n" : ". "}`;
  }
  return text.trim();
}
const META = {
  who: ["The player wants to buy the rope, so I", "Now I", "But wait, the rules say that I", "Actually, I", "Since the purse holds enough, I", "Maybe the merchant would agree, and I", "Okay, let me think about what"],
  does: ["should call the purchase tool", "need to check the price first", "could narrate how the merchant answers", "must not decide for them", "have to keep the reply short", "will look at the inventory again", "am going to write two paragraphs", "might ask whether they haggle"],
  where: ["before anything else happens in the shop", "because the state has not changed yet", "and then end with a question", "as the system message says", "while the companion stays silent", "with the coins they have left", "if there is no other call to make", "so that the table can decide", "after the result comes back"],
};
const GERMAN = {
  who: ["Der Händler", "Die alte Frau am Tresen", "Ein Junge mit rußigem Gesicht", "Der Wind", "Deine Begleiterin", "Ein grauer Hund", "Die Wache am Tor"],
  does: ["wiegt das Seil in den Händen", "blickt langsam zu euch herüber", "murmelt einen halben Fluch", "schiebt die Münzen beiseite", "lacht leise in sich hinein", "zieht die Schultern hoch", "deutet auf den nassen Hof", "lauscht auf die Glocken"],
  where: ["und schweigt für einen Moment", "während draußen der Regen fällt", "als hätte er euch erwartet", "ohne den Blick zu heben", "zwischen den Fässern im Halbdunkel", "bis die Kerze zu flackern beginnt", "mit einem müden Lächeln", "neben der offenen Tür", "wo der Rauch am dichtesten steht"],
};
const ENGLISH = {
  who: ["The merchant", "The old woman at the counter", "A boy with a sooty face", "The wind", "Your companion", "A grey dog", "The guard by the gate"],
  does: ["weighs the rope in both hands", "looks slowly over at you", "mutters half a curse", "pushes the coins aside", "laughs under her breath", "shrugs against the cold", "points at the wet yard", "listens for the bells"],
  where: ["and says nothing for a while", "while rain falls outside", "as if you had been expected", "without looking up", "between the barrels in the gloom", "until the candle starts to gutter", "with a tired smile", "beside the open door", "where the smoke hangs thickest"],
};
const TELLING = "Der Händler rollt das Seil zusammen und schiebt es dir über den Tresen. „Zehn Goldstücke, wie besprochen.“";

const TOOLS = ["purchase", "move_party", "request_roll", "pass_time", "rest"];
function sign(language, text, piece = 12, toolNames = TOOLS) {
  const guard = createRunawayGuard(language, toolNames);
  for (let at = 0; at < text.length; at += piece) {
    const found = guard.push(text.slice(at, at + piece));
    if (found) return { found, at: at + piece };
  }
  return null;
}

// One turn, with the draft a client holds at its end and what it ever read.
async function play(line, replies) {
  let draft = "";
  let resets = 0;
  let streamed = "";
  const stop = subscribe(world.campaignId, (chunk) => {
    const type = /^event: (.+)$/m.exec(chunk)?.[1] ?? "";
    if (type !== "dm_delta" && type !== "dm_draft_reset") return;
    const { text = "" } = JSON.parse(/^data: (.+)$/m.exec(chunk)?.[1] ?? "{}");
    if (type === "dm_delta") streamed += text;
    else resets += 1;
    draft = type === "dm_delta" ? draft + text : text;
  });
  model.script(replies);
  model.claims([]);
  const dm = await model.turn(world, line, kara.id, kara.userId);
  await settleQueue(world.campaignId);
  stop();
  return { dm, draft, resets, streamed, requests: [...model.requests], turn: getDmTurn(getLatestDmTurnId(world.campaignId)) };
}
const thinks = (request) => request.chat_template_kwargs?.enable_thinking === true;
const holdsMeta = (text) => /purchase tool|The player wants/.test(text);

await test("English at a table of another language is told within a few hundred tokens, at every table language.", () => {
  const meta = prose(9_000, META);
  for (const language of ["german", "french", "italian", "dutch", "swedish", "russian"]) {
    const told = sign(language, meta);
    assert.equal(told?.found, "language", language);
    assert.ok(told.at <= 1_500, `${language}: cut at ${told.at}`);
  }
  // After a narration that began as it should, too.
  assert.equal(sign("german", `${prose(1_500, GERMAN)}\n\n${meta}`)?.found, "language");
});

await test("A German narration is no runaway up to three times the longest one asked for, and an English table has the length alone.", () => {
  assert.equal(sign("german", prose(RUNAWAY_CHARS - 200, GERMAN)), null);
  assert.equal(sign("german", prose(9_000, GERMAN))?.found, "length");
  assert.equal(sign("english", prose(RUNAWAY_CHARS - 200, ENGLISH)), null);
  assert.equal(sign("english", prose(9_000, META))?.found, "length");
  // An English line inside a German scene.
  assert.equal(sign("german", `${prose(700, GERMAN)} „You there, what have you brought from the old road, and who sent you to my door?“ ${prose(1_200, GERMAN)}`), null);
});

await test("English names, items and spells inside German narration are no English run, however many there are.", () => {
  const names = "Burglar's Pack, Potion of Healing, Rope (hempen, 50 feet), Cure Wounds, Scroll of Magic Missile, Thieves' Tools, Dungeoneer's Pack, Sword of Sharpness";
  const tale = `${prose(1_400, GERMAN, 3)} Im Rucksack liegen: ${names}. Die Händlerin zählt sie laut auf: „${names}.“ ${prose(1_800, GERMAN, 5)} Auf dem Zettel steht: ${names}; ${names}. ${prose(1_500, GERMAN, 7)}`;
  assert.equal(sign("german", tale), null);
  // Even an English letter of some 600 characters, read aloud in a German scene.
  const letter = "Dear Captain, the road north is closed since the flood, and the miller will not sell us any grain until we have paid what we owe him from the autumn. Send word to the lord and ask him whether the guard may come before the first snow, for the village cannot hold out much longer without help, and the children are already hungry. We will wait at the old bridge until the new moon.";
  assert.equal(sign("german", `${prose(1_300, GERMAN, 9)} Sie liest vor: „${letter}“ ${prose(1_300, GERMAN, 11)}`), null);
});

await test("Reasoning left in the reply and a call written as text are not the story.", () => {
  assert.equal(sign("german", `<think>${prose(9_000, META)}</think>\n\n${TELLING}`), null);
  assert.equal(sign("german", `{"enemies":[{"monster":"goblin","note":"${prose(4_000, META).replace(/\n/g, " ")}"}]}`), null);
});

await test("A German table: the English runaway is cut early, asked again without thinking, and nothing of it stays.", async () => {
  const runaway = reply({ text: prose(40_000, META), piece: 12, finish: "length" });
  const { dm, draft, resets, streamed, requests, turn } = await play("Ich kaufe das Seil.", [runaway, reply({ text: TELLING })]);
  assert.ok(runaway.sent < 6_000, `the server wrote ${runaway.sent} characters before it was cut`);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests.map(thinks), [true, false]);
  assert.deepEqual(requests[1].messages, requests[0].messages, "the same call, so the prompt the server read holds");
  assert.ok(holdsMeta(streamed), "the runaway had reached the draft");
  assert.ok(resets >= 1);
  assert.equal(draft.trim(), TELLING);
  assert.equal(dm.content.trim(), TELLING);
  assert.ok(!holdsMeta(JSON.stringify(turn)), "the turn keeps none of it, so the next call reads none of it");
});

const YARD = "Regen trommelt auf das Vordach. Ein Junge führt zwei Maultiere über den aufgeweichten Hof.";
const LAMP = "Die Lampe über dem Tresen schwankt, und irgendwo im Hinterzimmer fällt eine Kiste um.";

await test("A runaway after a tool call: the draft goes back to what the turn has told.", async () => {
  const runaway = reply({ text: prose(40_000, META), piece: 12 });
  const { dm, draft, requests } = await play("Ich warte auf den Händler.", [reply({ calls: [call("pass_time", { amount: 5, unit: "minutes", reason: "Warten" })] }), runaway, reply({ text: YARD })]);
  assert.equal(requests.length, 3);
  assert.ok(runaway.sent < 6_000);
  assert.equal(draft.trim(), YARD);
  assert.equal(dm.content.trim(), YARD);
});

await test("The rescue of an empty turn is watched as well.", async () => {
  const runaway = reply({ text: prose(40_000, META), piece: 12 });
  const { dm, draft } = await play("Ich nicke.", [...Array.from({ length: 3 }, () => reply({})), runaway, reply({ text: LAMP })]);
  assert.ok(runaway.sent < 6_000);
  assert.equal(draft.trim(), LAMP);
  assert.equal(dm.content.trim(), LAMP);
});

await test("A German narration of 500 tokens is told as it was written, in one call.", async () => {
  const long = prose(2_000, GERMAN);
  const { turn, draft, resets, requests } = await play("Ich sehe mich im Laden um.", [reply({ text: long, piece: 12 })]);
  assert.equal(requests.length, 1);
  assert.equal(resets, 0);
  assert.equal(draft.trim(), long);
  // The turn's own record: finalize drops look-alike paragraphs, which this
  // made-up prose has.
  assert.deepEqual(turn.narrationParts, [long]);
});

// Run 39: German planning text, the thought carried on in the reply, with the
// closing tag inside it and the tool named in backticks.
const PLAN = "Der Spieler möchte das Seil kaufen. Ich muss das Werkzeug `purchase` aufrufen, aber der Laden führt 'Rope, Hempen'. </think> Ich werde purchase aufrufen. * Ich werde purchase aufrufen. * Ich werde purchase aufrufen.";

await test("Planning in the stream is told at once, in any language: a reasoning tag in the reply, or a tool named in backticks.", () => {
  for (const language of ["german", "english", "french"]) {
    assert.equal(sign(language, PLAN)?.found, "planning", language);
    assert.equal(sign(language, `Der Händler nickt. </think>\n\n${TELLING}`)?.found, "planning", `${language}: a closer whose opener was swallowed`);
    assert.equal(sign(language, `Der Händler wiegt das Seil. <antThinking> Wait, the fight ended. </antThinking> ${TELLING}`)?.found, "planning", `${language}: an opener inside the narration`);
    assert.equal(sign(language, `Du kannst jetzt \`move_party\` nutzen.`)?.found, "planning", `${language}: one backticked tool`);
    assert.equal(sign(language, `Der Händler nickt. <think>Okay, so the player buys.</think> ${TELLING}`)?.found, "planning", `${language}: a thought that opens after narration`);
  }
  assert.ok(sign("german", PLAN).at < 200, "cut within the first sentences");
  // The tools are this call's: another call's name is no sign.
  assert.equal(sign("german", "Ich rufe `purchase` auf.", 12, ["move_party"]), null);
  assert.equal(sign("german", "Ich rufe `purchase` auf.", 12, []), null);
});

await test("A quoted tool name counts twice over, a bare one only where it is no German word, and one mention is narration.", () => {
  assert.equal(sign("german", `Der Händler sagt „purchase“ und lacht.`), null);
  assert.equal(sign("german", `Er sagt „purchase“ und später noch einmal „purchase“.`)?.found, "planning");
  assert.equal(sign("german", `Ich rufe 'move_party' auf. Dann 'move_party' nochmal.`)?.found, "planning");
  assert.equal(sign("german", `Ich nutze move_party. Danach wieder move_party.`)?.found, "planning");
  assert.equal(sign("german", `Ich werde purchase aufrufen. Ich werde purchase aufrufen.`), null, "twice is not three");
  assert.equal(sign("german", `Ich werde purchase aufrufen. Ich werde purchase aufrufen. Ich werde purchase aufrufen.`)?.found, "planning");
  // An English table says "rest" and "purchase" in its stories.
  assert.equal(sign("english", `The rest of the purchase is yours. The rest is silence. A purchase, the rest, a purchase.`), null);
});

await test("Normal German narration is never planning: quotes, guillemets, English item names, a tool's word in the story.", () => {
  const items = "Rope, Hempen; Potion of Healing; Thieves' Tools; Burglar's Pack";
  const tale = `${prose(900, GERMAN, 4)} „Das Seil kostet zehn Goldstücke“, sagt der Händler. »Rope, Hempen«, liest er vom Schild, 'Rope' steht darunter. Er zählt auf: ${items}. Die Reise endet nicht, ${prose(700, GERMAN, 8)} Er sagt „rest“ und dann noch „move“. Du kaufst das Seil, ein Kauf (purchase) ist es nicht, ${prose(900, GERMAN, 6)}`;
  assert.equal(sign("german", tale), null);
  assert.equal(sign("german", `Er schreibt <b>purchase</b> nicht auf. Die Ruhe tut gut, der Rest ist Schweigen: rest ruht. ${TELLING}`), null);
});

await test("toolNamesOf reads the names off a call's tool list, whatever shape it has.", () => {
  assert.deepEqual(toolNamesOf([{ type: "function", function: { name: "purchase" } }, { name: "move_party" }, { function: {} }, null, "x"]), ["purchase", "move_party"]);
  assert.deepEqual(toolNamesOf(undefined), []);
});

const NEW = "Im Hof wiehert ein Maultier, und der Händler wischt sich die Hände an der Schürze ab.";

await test("A German planning reply is cut before its call, asked again without thinking, and none of it stays.", async () => {
  const planning = reply({ text: `${PLAN} ${prose(40_000, GERMAN, 21)}`, piece: 12, finish: "length" });
  const { dm, draft, requests, turn } = await play("Ich nicke dem Händler zu.", [planning, reply({ text: NEW })]);
  assert.ok(planning.sent < 1_000, `the server wrote ${planning.sent} characters before it was cut`);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests.map(thinks), [true, false]);
  assert.equal(draft.trim(), NEW);
  assert.equal(dm.content.trim(), NEW);
  assert.ok(!/purchase|think>/.test(JSON.stringify(turn.narrationParts)));
});

await test("An English table is told a long reply whole, and only its length can cut one, once.", async () => {
  updateGameSettings(world.campaignId, { tableLanguage: "english" });
  const long = prose(4_000, ENGLISH);
  const whole = await play("I look around the shop.", [reply({ text: long, piece: 12 })]);
  assert.equal(whole.requests.length, 1);
  assert.equal(whole.resets, 0);
  assert.deepEqual(whole.turn.narrationParts, [long]);

  const first = reply({ text: `FIRST ${prose(12_000, ENGLISH, 100)}`, piece: 12 });
  const second = `SECOND ${prose(7_000, ENGLISH, 300)}`;
  const { dm, draft, turn, requests } = await play("I read the whole ledger.", [first, reply({ text: second, piece: 12 })]);
  assert.ok(first.sent < 12_000);
  assert.equal(requests.length, 2, "the second long reply is told, not cut again");
  assert.deepEqual(turn.narrationParts, [second]);
  assert.ok(!dm.content.includes("FIRST"));
  assert.equal(draft.trim(), second);
});

model.close();
world.close();
finish();
