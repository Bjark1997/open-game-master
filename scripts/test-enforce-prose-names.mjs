// What the table reads when a model copies an id into the story
// ("a75118bc-f44c-4e8b-b49d-8918ec595639 schlägt zu"; play runs r65c and q4b,
// 2026-12-30). An id reads as the figure's name by the campaign's sheets,
// NPCs and fight, and one nobody holds is cut with its brackets; the server's
// own [roll:<id>] marker stays. The same cut holds in every path that writes
// the story the table reads: a turn (its spoken lines too, and after the
// player's echo is cut), a reroll (the new take as well as the parts before
// it) and a continued scene (whose parts must match the stored text).
// The English names of the game in the model's prose are not translated: a
// name table reads no sentence, and "Lance", "Glaive" or a place's name are
// words of the story as well (review of ec0efc963).
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { call, fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";
import { withoutBareIds } from "../src/lib/dm/prose-names-logic.ts";

const { test, finish } = suite("test-enforce-prose-names");
const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const HERO = "a75118bc-f44c-4e8b-b49d-8918ec595639";
const { runRenarrate } = await import("../src/lib/dm/renarrate.ts");
const { runContinueScene } = await import("../src/lib/dm/continue-scene.ts");
const messages = await import("../src/lib/db/messages.ts");

const world = await openWorld({ gameSettings: { ttsEnabled: false, narrationGuard: false, tableLanguage: "german" } });
const model = await fakeModel();
model.pointAt(world);
const kael = world.addHero({ name: "Kael", class: "fighter", level: 1 });
const { createCompanionUser } = await import("../src/lib/db/users.ts");
const { createSheet, markSheetAsCompanion } = await import("../src/lib/db/sheets.ts");
const wix = createSheet(world.campaignId, createCompanionUser("Wix").id, 1, { ...world.sheet(kael.id), name: "Wix", class: "rogue", level: 1 });
markSheetAsCompanion(wix.id, "party", "steady");

async function turn(narration, line = "Ich sehe mich um.", claims = [[]]) {
  model.script([reply({ text: narration })]);
  model.claims(claims);
  const message = await model.turn(world, line, kael.id);
  await settleQueue(world.campaignId);
  return message;
}

await test("An id the model copied into the story reads as the figure's name", async () => {
  const out = (await turn(`Die Klinge von ${kael.id} fährt in die Gestalt. Dann sagt ${kael.id}: „Ruhig.“`))?.content ?? "";
  assert.doesNotMatch(out, ID, `an id reached the table: ${out}`);
  assert.match(out, /Die Klinge von Kael fährt/);
  assert.match(out, /Dann sagt Kael:/);
});

await test("An id nobody holds goes, with its brackets and its space", async () => {
  const out = (await turn(`Der Schattenläufer (${HERO}) taumelt zurück und fällt ${HERO}, ohne einen Laut.`))?.content ?? "";
  assert.doesNotMatch(out, ID, out);
  assert.match(out, /Der Schattenläufer taumelt zurück und fällt, ohne einen Laut\./);
});

await test("A spoken line with an id in it stays the text's own line", async () => {
  const quote = `Seht doch, ${kael.id} ist schon da`;
  const message = await turn(`Wix lehnt sich vor. „${quote}“, flüstert Wix und deutet zur Tür.`, "Ich warte.", [[{ kind: "speaker", ref: wix.id, quote }], [{ kind: "speaker", ref: wix.id, quote }]]);
  assert.doesNotMatch(message?.content ?? "", ID);
  assert.match(message?.content ?? "", /Seht doch, Kael ist schon da/);
  for (const entry of message?.speech ?? []) {
    assert.doesNotMatch(entry.line, ID, "an id stayed in the stored speech");
    assert.ok((message?.content ?? "").includes(entry.line), `the speech line is not in the text: ${entry.line}`);
  }
});

await test("The player's own line copied out is still cut as an echo, whatever id it holds", async () => {
  const said = `Ich trete zu ${kael.id} hinüber und lege ihm die Hand auf die Schulter, damit er ruhig bleibt.`;
  const out = (await turn(`${said}\n\nDer Wind zieht durch die Gassen und wirbelt Asche auf.`, said))?.content ?? "";
  assert.doesNotMatch(out, /lege ihm die Hand/, `the echo stayed: ${out}`);
  assert.match(out, /Der Wind zieht/);
});

// A turn of two parts: a call between two stretches of prose.
async function twoParts() {
  model.script([
    reply({ text: `Die Fackel von ${kael.id} flackert über dem Tor.`, calls: [call("modify_gold", { characterId: kael.id, delta: 1, reason: "ein Fund" })] }),
    reply({ text: "Dahinter liegt der Hof still und leer." }),
  ]);
  model.claims([[]]);
  return model.turn(world, "Ich gehe zum Tor.", kael.id);
}

await test("A continued scene finds the take's start in the cleaned parts: no doubled text, no raw id", async () => {
  const first = await twoParts();
  assert.ok(first && !ID.test(first.content) && /Die Fackel von Kael/.test(first.content), first?.content);
  model.script([reply({ text: `Ein Knirschen kommt von ${kael.id}, dann ist es wieder still.` })]);
  model.claims([[]]);
  const continued = await runContinueScene({ campaignId: world.campaignId, messageId: first.id });
  assert.ok("message" in continued, JSON.stringify(continued));
  const out = continued.message.content;
  assert.doesNotMatch(out, ID, out);
  assert.equal(out.split("Die Fackel von Kael").length - 1, 1, `the first part was told twice: ${out}`);
  assert.match(out, /Ein Knirschen kommt von Kael/);
  assert.match(out, /Dahinter liegt der Hof/);
});

await test("A reroll's new take is cleaned as the parts before it are", async () => {
  const first = await twoParts();
  model.script([reply({ text: `Der Hof schweigt, und ${kael.id} lauscht ins Dunkel.` })]);
  const rerolled = await runRenarrate({ campaignId: world.campaignId, messageId: first.id, guidance: "" });
  assert.ok("message" in rerolled, JSON.stringify(rerolled));
  const out = rerolled.message.content;
  assert.doesNotMatch(out, ID, out);
  assert.match(out, /Die Fackel von Kael/);
  assert.match(out, /Der Hof schweigt, und Kael lauscht/);
  for (const variant of messages.getCampaignMessage(first.id).variants ?? []) {
    assert.doesNotMatch(variant, ID, "a variant kept an id");
  }
});

// A turn whose first part opens on the player's own line, copied out: finalize
// cuts that echo, so the stored text no longer opens on the raw parts.
await test("A scene continued or rerolled after finalize cut an echo from an earlier part keeps the stored text, with nothing set before it", async () => {
  const said = "Ich trete an das schwere Tor und prüfe vorsichtig die rostigen Beschläge und Riegel.";
  model.script([
    reply({ text: `${said}\n\nDie Fackel flackert über dem Tor.`, calls: [call("modify_gold", { characterId: kael.id, delta: 1, reason: "ein Fund" })] }),
    reply({ text: "Dahinter liegt der Hof still und leer." }),
  ]);
  model.claims([[]]);
  const first = await model.turn(world, said, kael.id);
  assert.ok(first && !first.content.includes("prüfe vorsichtig"), `the echo stayed: ${first?.content}`);
  model.script([reply({ text: "Ein Knirschen kommt von den Angeln, dann ist es wieder still." })]);
  model.claims([[]]);
  const continued = await runContinueScene({ campaignId: world.campaignId, messageId: first.id });
  assert.ok("message" in continued, JSON.stringify(continued));
  assert.equal(continued.message.content, `${first.content}\n\nEin Knirschen kommt von den Angeln, dann ist es wieder still.`);
  assert.ok(!continued.message.content.includes("prüfe vorsichtig"), "the echo came back");
  model.script([reply({ text: "Der Hof schweigt." })]);
  const rerolled = await runRenarrate({ campaignId: world.campaignId, messageId: first.id, guidance: "" });
  assert.ok("message" in rerolled, JSON.stringify(rerolled));
  assert.ok(!rerolled.message.content.includes("prüfe vorsichtig"), `the echo came back: ${rerolled.message.content}`);
  assert.ok(rerolled.message.content.startsWith(first.content), rerolled.message.content);
});

await test("The cut: ids by lookup, an unknown id gone, the server's marker kept, other words untouched", () => {
  const known = (id) => (id === HERO ? "Bjark" : null);
  const FOE = "78d7c377-4d86-405b-bc60-641b3a604d38";
  assert.equal(withoutBareIds(`${HERO} hebt das Schwert.`, known), "Bjark hebt das Schwert.");
  assert.equal(withoutBareIds("Nichts davon. Witch Hunter und Lance.", known), "Nichts davon. Witch Hunter und Lance.");
  assert.equal(withoutBareIds(`Die [roll:${FOE}] bleibt.`, () => null), `Die [roll:${FOE}] bleibt.`);
  assert.equal(withoutBareIds(`Er (${FOE}) fällt.`, () => null), "Er fällt.");
});

await test("An id in brackets beside a name goes whole, known or not, and leaves nothing empty behind", () => {
  const known = (id) => (id === HERO ? "Kael" : null);
  const cut = (text) => withoutBareIds(text, known);
  const FOE = "78d7c377-4d86-405b-bc60-641b3a604d38";
  assert.equal(cut(`Kael (${HERO}) lacht.`), "Kael lacht.");
  assert.equal(cut(`Der Goblin (ID: ${FOE}) faucht.`), "Der Goblin faucht.");
  assert.equal(cut(`Kael (Kämpfer, ${FOE}) lacht.`), "Kael (Kämpfer) lacht.");
  assert.equal(cut(`Kael (${FOE}, Kämpfer) lacht.`), "Kael (Kämpfer) lacht.");
  assert.equal(cut(`Kael [${HERO}] lacht.`), "Kael lacht.");
  assert.equal(cut(`**${FOE}** faucht.`), "faucht.");
  assert.equal(cut(`Er sagt „${FOE}“ und geht.`), "Er sagt und geht.");
  assert.equal(cut(`**${HERO}** faucht.`), "**Kael** faucht.");
});

await test("Only the place of an id is tidied: the rest of the text is left as written", () => {
  const FOE = "78d7c377-4d86-405b-bc60-641b3a604d38";
  assert.equal(withoutBareIds(`« Attention ! » crie ${FOE} .`, () => null), "« Attention ! » crie .");
  assert.equal(withoutBareIds(`Wer ?  Hier  ! ${FOE}`, () => null), "Wer ?  Hier  !");
});

model.close();
world.close();
finish();
