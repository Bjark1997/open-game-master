// A recap never seeds a deed the hero did not do (r63). The real request for
// "ich würde sagen wir schauen erstmal ob die wachen einen schlüssel haben,
// oder?" held, right before the player's line, "[Table note] Previously: Ihr
// wartet darauf, dass der Kämpfer die toten Wachen am Boden durchsucht ...":
// the hero never did that, and the narrator went on with it ("Bjark geht zu
// den vier toten Wachen hinab ... Ihr durchsucht die Leichen").
//
// Two holds, in every table language:
// 1. every call that writes play into memory or a recap (the "Previously, on..."
//    recap, a session's recap, the rolling summary, a chapter's close) is told
//    that an act a player only proposed, asked about or was offered is still
//    open, never done, under way or about to happen (fact-logic.ts
//    SAID_IS_NOT_SHOWN);
// 2. the recap a turn's prompt carries says it settles nothing now: the
//    player's character does what their player says next. The recap's own
//    sentences are told in the second person and in the past, so no cut by
//    their opening could tell a deed it invented from one that happened, and
//    "der Kämpfer" names no one the cutter knows.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-recap-no-hero-deed");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
await aiEngine(world);
const { SAID_IS_NOT_SHOWN } = await import("../src/lib/dm/fact-logic.ts");
const { RECAP_PREFIX } = await import("../src/lib/campaign-types.ts");
const { runResumeRecap } = await import("../src/lib/dm/recap.ts");
const { partyRecapSystem } = await import("../src/lib/dm/session-recap-logic.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);

const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: true };

await test("the memory and recap rule says an act only proposed, asked about or offered is still open", () => {
  assert.match(SAID_IS_NOT_SHOWN, /proposed, asked about or (?:was )?offered/);
  assert.match(SAID_IS_NOT_SHOWN, /never as done, under way or about to happen/);
  assert.ok(partyRecapSystem(2).includes(SAID_IS_NOT_SHOWN), "a session's recap carries it");
});

await test("the 'Previously, on...' recap call is told the rule", async () => {
  world.say("dm", "Vier tote Wachen liegen vor dem Tor. Durchsuchst du sie, Bjark?");
  world.say("player", "vielleicht später", hero);
  model.script([reply({ text: "Ihr habt die Wachen am Tor besiegt. Vor euch liegt das pulsierende Tor." })]);
  await runResumeRecap(world.campaignId);
  const asked = model.requests.find((request) => String(request.messages?.[0]?.content ?? "").includes("Previously, on"));
  assert.ok(asked, "no recap was asked for");
  assert.ok(String(asked.messages[0].content).includes(SAID_IS_NOT_SHOWN), String(asked.messages[0].content));
});

await test("a recap in the turn's prompt says it settles nothing the hero does now", async () => {
  const recap = "Ihr wartet darauf, dass der Kämpfer die toten Wachen am Boden durchsucht.";
  world.say("system", `${RECAP_PREFIX}${recap}`);
  model.words([TALK]);
  model.script([reply({ text: 'Kael zuckt mit den Schultern: "Kann nicht schaden." Was entscheidest du, Bjark?' })]);
  await model.turn(world, "ich würde sagen wir schauen erstmal ob die wachen einen schlüssel haben, oder?", hero.id, hero.userId);
  const first = model.requests[0];
  const told = first.messages.map((message) => String(message.content ?? "")).find((content) => content.includes(recap));
  assert.ok(told, "the recap is in the prompt");
  assert.match(told, /settles nothing/, told);
  assert.match(told, /their player says/, told);
});

model.close();
world.close();
finish();
