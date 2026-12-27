// How long a story call's reply may run on the host's own narrator
// (src/lib/dm/turn-fit.ts storyReplyCap). It was sent the backend's cap of
// 16,384 tokens, and a reply that never found its end wrote all of them:
// 300 seconds on one line of a player's.
//
// 1. the cap: 3,072 tokens to narrate or call, 2,048 more where the call
//    thinks, on a local narrator; a paid backend keeps its own;
// 2. it is in the requests a turn sends (max_tokens), and holds the largest
//    call the tools take;
// 3. a call whose thought filled the cap is asked again without thinking.
//
// Usage: node scripts/test-story-reply-cap.mjs
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { TRAINED } from "./lib/enforce-combat.mjs";
import { call, fakeModel, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-story-reply-cap");
const world = await openWorld({ gameSettings: { ttsEnabled: false, narrationGuard: false } });
const { storyReplyCap, turnCallOptions } = await import("../src/lib/dm/turn-fit.ts");
const kara = world.addHero({ name: "Kara", class: "fighter", level: 3, abilities: { str: 16 }, proficiencies: TRAINED });
const model = await fakeModel();
await model.pointAt(world);

const send = async (line, replies) => {
  model.script(replies);
  const dm = await model.turn(world, line, kara.id, kara.userId);
  await settleQueue(world.campaignId);
  return { dm, requests: [...model.requests] };
};
const thinks = (request) => request.chat_template_kwargs?.enable_thinking === true;

await test("A local narrator's calls are capped, with room to think on the ones that do; a paid backend's are not.", () => {
  const local = { textProvider: "custom", customBaseUrl: "http://192.168.1.20:8080/v1", customModel: "m", customApiKey: "" };
  assert.deepEqual(storyReplyCap(local), { maxOutputTokens: 3_072 });
  assert.deepEqual(storyReplyCap(local, true), { maxOutputTokens: 5_120 });
  assert.deepEqual(storyReplyCap({ ...local, textProvider: "local" }), { maxOutputTokens: 3_072 });
  assert.deepEqual(storyReplyCap({ ...local, customBaseUrl: "https://api.example.com/v1", customApiKey: "sk-x" }, true), {});
  assert.deepEqual(storyReplyCap({ ...local, textProvider: "harness" }), {});
  assert.equal(turnCallOptions({ settings: local }, { id: "t", callIndex: 0, contextTrace: null }, "turn").maxOutputTokens, 3_072);
});

await test("The largest call the tools take fits the cap with half of it to spare.", () => {
  const foes = Array.from({ length: 8 }, (_, at) => ({ monster: "hobgoblin captain", name: `Hauptmann Grimmzahn der ${at + 1}.`, count: 1, cr: 3, race: "hobgoblin", gender: "male", mount: "worg", controlled: true, hidden: true }));
  // Three characters a token: JSON and German names are dearer than prose.
  assert.ok(JSON.stringify({ enemies: foes }).length / 3 < 3_072 / 2);
});

await test("The cap is in the requests a turn sends.", async () => {
  const { requests } = await send("I look around.", [reply({ text: "Rain drums on the slates, and a lamp swings over the empty yard." })]);
  assert.ok(requests.length >= 1);
  for (const request of requests) {
    // The first call keeps the whole cap; a later one shrinks with the turn's
    // time left (scripts/test-turn-time-cap.mjs), never under the floor.
    const cap = thinks(request) ? 5_120 : 3_072;
    assert.ok(request.max_tokens <= cap && request.max_tokens >= 600);
  }
});

await test("A call that thought until the cap and said nothing is asked again without thinking.", async () => {
  const { dm, requests } = await send("I open the gate.", [reply({ finish: "length" }), reply({ text: "The gate swings open on a silent, moonlit garden." })]);
  assert.equal(requests.length, 2);
  assert.ok(thinks(requests[0]), "the first call thinks");
  assert.ok(!thinks(requests[1]), "the second does not");
  assert.deepEqual(requests[1].messages, requests[0].messages);
  assert.match(dm.content, /moonlit garden/);
});

await test("An empty reply that simply stopped is asked again as it was.", async () => {
  const { requests } = await send("I listen at the door.", [reply({}), reply({ calls: [call("pass_time", { amount: 5, unit: "minutes", reason: "listening" })] }), reply({ text: "Nothing stirs behind the door but a dripping tap." })]);
  assert.ok(thinks(requests[1]), "the second ask still thinks");
});

await test("A tool call cut by the cap is asked again once with the backend's own cap, without telling its prose twice; later calls stay uncapped.", async () => {
  const cut = reply({ text: "Der Wirt wischt den Tresen.", calls: [call("pass_time", { amount: 5, unit: "minutes", reason: "wartet" })], finish: "length" });
  const { dm, requests } = await send("I wait.", [cut, reply({ calls: [call("pass_time", { amount: 5, unit: "minutes", reason: "wartet" })], finish: "length" }), reply({ text: "Fünf Minuten vergehen im Schankraum." })]);
  assert.equal(requests[0].max_tokens, 5_120, "the first call is capped");
  assert.ok(requests[1].max_tokens >= 4_096 && requests[1].max_tokens <= 8_192, "the second asks with more room, bounded by the turn's time");
  assert.ok(requests.slice(1).every((request) => request.max_tokens >= 4_096), "and so does every later call");
  assert.deepEqual(requests[1].messages, requests[0].messages, "asked as it was, nothing of the cut call added");
  assert.doesNotMatch(dm.content, /wischt den Tresen/, "the prose of the call that was taken back is not told");
});

model.close();
world.close();
finish();
