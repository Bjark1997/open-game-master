// The inference gate (src/lib/dm/inference-gate.ts): background upkeep waits
// while a table's turn calls the same backend. A turn calls in a row, with
// only the engine's own work between two calls (a tool run, a reader's
// start): at that moment no call is in flight, and upkeep let in there ran
// beside the turn's next calls (r68 turn 106: a 31 s facts read beside the
// GM's calls, whose prompt took 11.6 s instead of 1.4 s). What these cases
// hold it to:
//   - upkeep asked right after an interactive call ended waits out a short
//     grace, so the next call of the same turn is not met by it;
//   - when that next call does start inside the grace, upkeep waits for it;
//   - upkeep on a quiet backend is delayed by nothing, and by no more than
//     the grace after a call; other backends are not held;
//   - it is never starved: the wait stays bounded.
import assert from "node:assert/strict";
import { suite } from "./lib/enforce-harness.mjs";

const { test, finish } = suite("test-inference-gate-grace");
const gate = await import("../src/lib/dm/inference-gate.ts");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let counter = 0;
const key = () => `grace-test-${++counter}`;

await test("upkeep asked on a quiet backend is not delayed", async () => {
  const waited = await gate.waitForInteractive(key());
  assert.ok(waited < 100, `waited ${waited} ms`);
});

await test("upkeep asked right after a call ended waits out the grace", async () => {
  const k = key();
  await gate.asInteractive(k, async () => {});
  const waited = await gate.waitForInteractive(k);
  assert.ok(waited >= gate.INTERACTIVE_GRACE_MS - 50, `waited only ${waited} ms`);
  assert.ok(waited < gate.INTERACTIVE_GRACE_MS + 500, `waited ${waited} ms`);
});

await test("the turn's next call inside the grace keeps upkeep waiting until it ends", async () => {
  const k = key();
  await gate.asInteractive(k, async () => {});
  let released = 0;
  const upkeep = gate.waitForInteractive(k).then(() => {
    released = Date.now();
  });
  await sleep(200);
  let ended = 0;
  await gate.asInteractive(k, async () => {
    await sleep(300);
    ended = Date.now();
  });
  await upkeep;
  assert.ok(released >= ended, "upkeep went on while the next call ran");
});

await test("another backend's calls do not hold it", async () => {
  const mine = key();
  await gate.asInteractive(key(), async () => {});
  const waited = await gate.waitForInteractive(mine);
  assert.ok(waited < 100, `waited ${waited} ms`);
});

await test("the wait stays bounded while calls keep coming", async () => {
  const k = key();
  let stop = false;
  const busy = (async () => {
    while (!stop) {
      await gate.asInteractive(k, () => sleep(50));
      await sleep(20);
    }
  })();
  const waited = await gate.waitForInteractive(k, 600);
  stop = true;
  await busy;
  assert.ok(waited >= 550 && waited < 1000, `waited ${waited} ms`);
});

finish();
