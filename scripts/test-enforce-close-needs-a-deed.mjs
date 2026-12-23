// The server's own closing paths need a turn that did something (play test
// r33, German table: a shop line, a look and a count each closed the chapter
// and paid its XP). The beat judge (a yes/no read of the last messages) and
// the close at the message floor run after the GM's turn, on no call of the
// model, so the model-side gates never saw them. The rule is general: when
// every player line the turn answered only asked or looked (read at another
// table's language by the utility model), no beat is judged and no chapter
// closes; the next turn that does something closes it.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-close-needs-a-deed");
const { setStoryArc } = await import("../src/lib/db/campaigns.ts");
const { normalizeStoryArc } = await import("../src/lib/dm/arc-logic.ts");
const { listChapters } = await import("../src/lib/db/chapters.ts");
const { maybeCloseChapter } = await import("../src/lib/dm/chapter-close.ts");
const { wordsSnapshot, snapshotAsksOnly } = await import("../src/lib/dm/player-word.ts");
const { getCampaignById } = await import("../src/lib/db/campaigns.ts");

async function table(language) {
  const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: language } });
  const ai = await aiEngine(world);
  const brom = world.addHero({ name: "Brom", class: "fighter", level: 3, maxHp: 30 });
  setStoryArc(world.campaignId, normalizeStoryArc({
    version: 3,
    premise: "A coast of smugglers.",
    beats: [{ text: "Buy the rope", status: "pending", act: 1 }, { text: "Cross the marsh", status: "done", act: 1 }],
    acts: 1, finale: "", saga: null, cast: [], events: [], subArcs: [], worldArcs: [],
    updatedAt: "2026-10-31T00:00:00.000Z",
  }));
  for (let i = 0; i < 9; i += 1) {
    world.say("dm", `The road goes on, ${i}.`);
    world.say("player", `We walk on, ${i}.`, brom);
  }
  // The turn under test: the GM spoke, a player answered, the GM replies.
  const SENTENCE = "The shopkeeper names a price and waits.";
  const turn = async (line, model, answer = JSON.stringify({ done: true, quote: SENTENCE })) => {
    world.say("dm", "The shopkeeper waves at a coil of rope.");
    world.say("player", line, brom);
    const snapshot = wordsSnapshot(world.campaignId, { actor: "ai" });
    world.say("dm", SENTENCE);
    const campaign = getCampaignById(world.campaignId);
    model?.script([reply({ text: answer })]);
    await maybeCloseChapter(world.campaignId, { beatCompleted: false, askedOnly: () => snapshotAsksOnly(campaign, snapshot) });
  };
  const closed = () => listChapters(world.campaignId).filter((chapter) => chapter.status === "closed").length;
  const xp0 = world.sheet(brom.id).xp ?? 0;
  const xp = () => (world.sheet(brom.id).xp ?? 0) - xp0;
  const beat = () => getCampaignById(world.campaignId).storyArc.beats[0].status;
  return { world, ai, brom, turn, closed, xp, beat };
}

await test("English: a question or a look is not judged as a beat and closes nothing; a deed does.", async () => {
  for (const line of ["How much is the rope?", "I look at the rope.", "Can I count my coins?"]) {
    const model = await fakeModel();
    const t = await table("english");
    model.pointAt(t.world);
    await t.turn(line, model);
    assert.equal(t.beat(), "active", `${line}: the beat was judged done`);
    assert.equal(t.closed(), 0, `${line}: the chapter closed`);
    assert.equal(t.xp(), 0, `${line}: XP was paid`);
    t.world.close();
  }
  const model = await fakeModel();
  const t = await table("english");
  model.pointAt(t.world);
  await t.turn("I buy the rope and shake on it.", model);
  assert.equal(t.beat(), "done", "a deed's beat is judged");
  assert.equal(t.closed(), 1, "the deed closes the chapter");
  assert.ok(t.xp() > 0, "and pays its milestone");
  t.world.close();
});

await test("A judge's YES needs the narration's own sentence: a loot line past the floor with a bare or invented YES ticks, closes and pays nothing.", async () => {
  const loot = "Ich durchsuche die toten Goblins und nehme ihre Beute.";
  for (const answer of ["YES", '{"done": true}', 'YES: "Die Goblins tragen goldene Kronen."', '{"done": true, "quote": "invented line that nobody said"}']) {
    const model = await fakeModel();
    const t = await table("german");
    model.pointAt(t.world);
    model.words([{ acts: true, holds: false, looks: false }]);
    await t.turn(loot, model, answer);
    assert.equal(t.beat(), "active", `${answer}: the beat was ticked`);
    assert.equal(t.closed(), 0, `${answer}: the chapter closed`);
    assert.equal(t.xp(), 0, `${answer}: XP was paid`);
    t.world.close();
  }
  for (const answer of ['YES: "The shopkeeper   names a price\nand waits."', JSON.stringify({ done: true, quote: "The shopkeeper names a price and waits." })]) {
    const model = await fakeModel();
    const t = await table("german");
    model.pointAt(t.world);
    model.words([{ acts: true, holds: false, looks: false }]);
    await t.turn(loot, model, answer);
    assert.equal(t.beat(), "done", `${answer}: a verified quote ticks`);
    assert.equal(t.closed(), 1);
    assert.ok(t.xp() > 0);
    t.world.close();
  }
});

await test("German: the reader's reading decides; a question stays open, a deed closes.", async () => {
  const model = await fakeModel();
  const t = await table("german");
  model.pointAt(t.world);
  model.words([{ acts: false, holds: false, looks: false }]);
  await t.turn("Was kostet das Seil", model);
  assert.equal(t.beat(), "active", "judged on a German question");
  assert.equal(t.closed(), 0);
  model.words([{ acts: true, holds: false, looks: false }]);
  await t.turn("Ich kaufe das Seil.", model);
  assert.equal(t.beat(), "done", "a German deed is judged");
  assert.equal(t.closed(), 1);
  t.world.close();
});

await finish();
