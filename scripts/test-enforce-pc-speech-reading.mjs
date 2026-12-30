// A Spanish table: the player asked for work in words no speech-verb list of
// ours holds ("le pide trabajo"). The player-word reader, already read once
// this turn, says the words are the character's speech (speaks), so the line
// the story puts into Sera's mouth is hers and stays; with no such reading
// (a small reader that left the field out) the old stems decide and the line
// is cut as before. No read is added for it.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-pc-speech-reading");
const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: "spanish" } });
const model = await fakeModel();
model.pointAt(world);
const sera = world.addHero({ name: "Sera", class: "cleric", level: 3 });

async function turn(line, text, speaker, words) {
  // Twice: the reading finds no deed in the line, so the story's "Sera se
  // acerca al mostrador" is sent back once (turn.ts heroActed) and told again.
  model.script([reply({ text }), reply({ text })]);
  model.claims([[{ kind: "speaker", ref: sera.id, quote: speaker }], [{ kind: "speaker", ref: sera.id, quote: speaker }]]);
  model.words(words);
  const message = await model.turn(world, line, sera.id, sera.userId);
  await settleQueue(world.campaignId);
  return message;
}

const STORY = "El posadero levanta la vista. Sera se acerca al mostrador. «¿Tiene trabajo para una clériga?» Él se rasca la barba.";

await test("The reader's speaks keeps the line the story gave Sera for what her player asked", async () => {
  const message = await turn("Sera le pide trabajo al posadero número uno.", STORY, "¿Tiene trabajo para una clériga?", [{ acts: false, holds: false, speaks: true }]);
  assert.match(message?.content ?? "", /Tiene trabajo para una clériga/, `the line was cut: ${message?.content}`);
});

await test("A reading without speaks leaves the stems to decide, as before", async () => {
  const message = await turn("Sera le pide trabajo al posadero número dos.", STORY, "¿Tiene trabajo para una clériga?", [{ acts: false, holds: false }]);
  assert.doesNotMatch(message?.content ?? "", /Tiene trabajo para una clériga/, `the old behavior changed: ${message?.content}`);
});

await finish();
