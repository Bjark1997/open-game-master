// A story call's reply cap shrinks with the time the turn has left
// (src/lib/dm/turn-fit.ts timedReplyCap). Run 39 ("Ich kaufe das Seil.",
// 159 seconds): after 31 seconds a planning loop ran to its 5,120-token cap,
// about 90 seconds at 57 tokens a second. The table's limit is a minute,
// an exception up to two; past that is a bug.
//
// 1. the first call of a turn keeps its cap;
// 2. later calls get (90 s - 20 s - elapsed) at the measured speed (40 a
//    second when none), never over the cap and never under 600;
// 3. the speed is read off the newest call that wrote enough to read;
// 4. a cut tool call asked again gets room (4,096 to 8,192), bounded by time.
//
// Usage: node scripts/test-turn-time-cap.mjs
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";

const { test, finish } = suite("test-turn-time-cap");
const world = await openWorld({ gameSettings: { ttsEnabled: false, narrationGuard: false } });
const { timedReplyCap, liftedReplyCap, measuredTokensPerSecond, turnCallOptions } = await import("../src/lib/dm/turn-fit.ts");

const START = Date.parse("2026-12-27T10:00:00Z");
const turnWith = (calls) => ({ createdAt: new Date(START).toISOString(), contextTrace: { limitTokens: 0, promptTokens: 0, blocks: [], calls } });
// Run 39's first call: 1,255 tokens in 31 seconds, the first token after 9.
const RUN_39 = { index: 0, task: "turn", outputTokensUsed: 1_255, durationMs: 31_000, firstTokenMs: 9_000 };
const at = (seconds) => ({ now: START + seconds * 1000 });

await test("The first call of a turn keeps its cap, whatever the time.", () => {
  assert.equal(timedReplyCap(turnWith([]), 5_120, at(40)), 5_120);
  assert.equal(timedReplyCap({ createdAt: new Date(START).toISOString(), contextTrace: null }, 3_072, at(40)), 3_072);
  assert.equal(timedReplyCap(turnWith([RUN_39]), undefined, at(40)), undefined);
});

await test("Run 39's second call, 31 seconds in at about 57 tokens a second, gets about 2,200 tokens, not 5,120.", () => {
  assert.ok(Math.abs(measuredTokensPerSecond([RUN_39]) - 57) < 1);
  const cap = timedReplyCap(turnWith([RUN_39]), 5_120, at(31));
  assert.ok(cap >= 2_100 && cap <= 2_300, String(cap));
});

await test("It never goes over the cap or under the floor.", () => {
  assert.equal(timedReplyCap(turnWith([RUN_39]), 3_072, at(1)), 3_072);
  assert.equal(timedReplyCap(turnWith([RUN_39]), 5_120, at(80)), 600);
  assert.equal(timedReplyCap(turnWith([RUN_39]), 5_120, at(500)), 600);
});

await test("With no measurement it assumes 40 tokens a second, and a short reply is no measurement.", () => {
  assert.equal(measuredTokensPerSecond(undefined), 40);
  assert.equal(measuredTokensPerSecond([{ index: 0, task: "turn", outputTokensUsed: 20, durationMs: 4_000, firstTokenMs: 3_900 }]), 40);
  assert.equal(timedReplyCap(turnWith([{ index: 0, task: "turn" }]), 5_120, at(30)), 1_600);
});

await test("A normal long German answer still fits a second call early in the turn.", () => {
  // 1,700 tokens is the longest scene (about 2,200 characters).
  assert.ok(timedReplyCap(turnWith([RUN_39]), 3_072, at(15)) >= 1_700);
});

await test("Turn options carry it; a paid backend stays uncapped.", () => {
  const local = { settings: { textProvider: "custom", customBaseUrl: "http://192.168.1.20:8080/v1", customModel: "m", customApiKey: "" } };
  const turn = { id: "t", callIndex: 1, ...turnWith([RUN_39]), createdAt: new Date(Date.now() - 31_000).toISOString() };
  const cap = turnCallOptions(local, turn, "turn", true).maxOutputTokens;
  assert.ok(cap < 2_600 && cap >= 600, String(cap));
  const paid = { settings: { ...local.settings, customBaseUrl: "https://api.example.com/v1", customApiKey: "sk-x" } };
  assert.equal(turnCallOptions(paid, turn, "turn", true).maxOutputTokens, undefined);
});

await test("A cut tool call asked again gets 4,096 to 8,192 tokens, by the time left.", () => {
  const old = { ...turnWith([RUN_39]), createdAt: new Date(Date.now() - 3_600_000).toISOString() };
  assert.equal(liftedReplyCap(old), 4_096, "an old turn gets the floor");
  const fresh = { ...turnWith([{ index: 0, task: "turn", outputTokensUsed: 5_000, durationMs: 20_000, firstTokenMs: 0 }]), createdAt: new Date().toISOString() };
  assert.equal(liftedReplyCap(fresh), 8_192, "a fast server early in the turn gets the whole of it");
});

world.close();
finish();
