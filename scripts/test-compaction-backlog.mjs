// The history's compaction, the cases that go wrong around a stop (audit of
// "waits until the GM queue is empty"): a fold already written is not folded
// again after a stop, a rewind takes a stopped facts read with it for good, a
// run that ignores the stop and finishes is not run again, and a backlog is
// folded even when the queue never runs dry.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, held, reply } from "./lib/enforce-narrator.mjs";

process.env.DM_COMPACT_THRESHOLD = "120";
process.env.DM_COMPACT_RETRY_MS = "600000";

const { test, finish } = suite("test-compaction-backlog");
const { compactHistoryInBackground, maybeCompactHistory } = await import("../src/lib/dm/compaction.ts");
const compact = (campaignId, options = {}, run = undefined) => compactHistoryInBackground(campaignId, run, Date.now(), options);
const { enqueueDmJob } = await import("../src/lib/dm/queue.ts");
const { getCampaignSummaryState } = await import("../src/lib/db/campaigns.ts");
const { listActiveFacts } = await import("../src/lib/db/facts.ts");
const { ensureOpenChapter } = await import("../src/lib/db/chapters.ts");
const { captureBoundarySnapshot } = await import("../src/lib/db/snapshots.ts");
const campaigns = await import("../src/lib/db/campaigns.ts");
const { runAsUpkeep, raceJobStop } = await import("../src/lib/dm/job-control.ts");
const { setCampaignSummaryState } = campaigns;
const { performRollback } = await import("../src/lib/dm/rollback.ts");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(what, check, ms = 10_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) {
      throw new Error(`timed out waiting until ${what}`);
    }
    await sleep(5);
  }
}
const state = (campaignId) => globalThis.__odmCompaction?.get(campaignId);

function busyJob(campaignId) {
  let release = () => {};
  const gate = new Promise((resolve) => (release = resolve));
  let started = false;
  const done = enqueueDmJob(campaignId, async () => {
    started = true;
    await gate;
  });
  return { release, done, started: () => started };
}

const FACTS = JSON.stringify({ events: [], facts: [{ category: "location", subject: "Brom", fact: "Brom walks the north road." }] });
const isFacts = (request) => String(request.messages?.[0]?.content ?? "").startsWith("Extract durable memory");

async function table(pairs = 20) {
  const world = await openWorld({ gameSettings: { ttsEnabled: false } });
  const model = await fakeModel();
  model.pointAt(world);
  const brom = world.addHero({ name: "Brom", class: "fighter", level: 3, maxHp: 30 });
  for (let i = 0; i < pairs; i += 1) {
    world.say("player", `We walk on, mile ${i}.`, brom);
    world.say("dm", `The road goes on past mile ${i}.`);
  }
  return { world, model };
}

await test("A stop after the summary was written only reads the facts again; the lines it folded are not folded twice", async () => {
  const { world, model } = await table();
  const id = world.campaignId;
  const facts = held(reply({ text: FACTS }));
  model.script([reply({ text: "First fold." }), facts.entry, reply({ text: FACTS }), reply({ text: "Second fold." }), reply({ text: FACTS })]);
  try {
    compact(id, { evicted: 12 });
    await until("the facts are asked for", () => model.requests.some(isFacts));
    const job = busyJob(id);
    await until("it let go", () => !state(id).inFlight);
    assert.equal(getCampaignSummaryState(id).coveredCount, 12);
    job.release();
    await job.done;
    await until("the facts are read again", () => model.requests.filter(isFacts).length >= 2 && !state(id).inFlight);
    await sleep(200);
  } finally {
    facts.release();
  }
  assert.equal(getCampaignSummaryState(id).coveredCount, 12, "the 12 lines were folded once");
  model.close();
  world.close();
});

await test("A rewind takes a stopped facts read with it: nothing it read is written, and it is not read again", async () => {
  const { world, model } = await table(10);
  const id = world.campaignId;
  ensureOpenChapter(id);
  captureBoundarySnapshot(id, 1, campaigns.latestSeq(id));
  const facts = held(reply({ text: FACTS }));
  model.script([reply({ text: "First fold." }), facts.entry, reply({ text: FACTS }), reply({ text: "Again." }), reply({ text: FACTS })]);
  try {
    compact(id, { evicted: 12 });
    await until("the facts are asked for", () => model.requests.some(isFacts));
    const rewound = performRollback(id, 1);
    await rewound;
    facts.release();
    await sleep(300);
    await until("quiet", () => !state(id).inFlight);
  } finally {
    facts.release();
  }
  assert.equal(model.requests.filter(isFacts).length, 1, "no second facts read of the rewound passages");
  assert.equal(listActiveFacts(id).length, 0, "nothing of the undone passages is remembered");
  assert.equal(state(id).owedFacts, null);
  model.close();
  world.close();
});

await test("A run that ignores the stop and finishes is no run given way: it does not start again", async () => {
  const id = "c-ignores";
  let starts = 0;
  let finishRun = () => {};
  const run = () => {
    starts += 1;
    return new Promise((resolve) => (finishRun = resolve));
  };
  assert.equal(compact(id, {}, run), true);
  const job = busyJob(id);
  await until("the job runs", job.started);
  finishRun(true);
  await until("it is done", () => !state(id).inFlight);
  job.release();
  await job.done;
  await sleep(50);
  assert.equal(starts, 1);
});

await test("A backlog is folded although the queue never runs dry", async () => {
  const id = "c-never-dry";
  let runs = 0;
  const run = async () => {
    runs += 1;
    return true;
  };
  let prev = busyJob(id);
  await until("the first job runs", prev.started);
  for (let i = 0; i < 10; i += 1) {
    compact(id, { evicted: 200 }, run);
    const next = busyJob(id);
    prev.release();
    await prev.done;
    prev = next;
  }
  await sleep(50);
  const ran = runs;
  prev.release();
  await prev.done;
  assert.ok(ran >= 1, "the backlog waited for ever");
});

await test("Even a small backlog is folded after enough deferrals with a queue that never runs dry", async () => {
  const id = "c-small-never-dry";
  let runs = 0;
  const run = async () => {
    runs += 1;
    return true;
  };
  let prev = busyJob(id);
  await until("the first job runs", prev.started);
  for (let i = 0; i < 20; i += 1) {
    compact(id, { evicted: 12 }, run);
    const next = busyJob(id);
    prev.release();
    await prev.done;
    prev = next;
  }
  await sleep(50);
  const ran = runs;
  prev.release();
  await prev.done;
  assert.ok(ran >= 1, "it waited for ever");
});

await test("A new ask made while a facts read from an earlier run was owed is kept when that run is stopped again", async () => {
  const { world, model } = await table();
  const id = world.campaignId;
  const first = held(reply({ text: FACTS }));
  const second = held(reply({ text: FACTS }));
  model.script([reply({ text: "First fold." }), first.entry, second.entry, reply({ text: FACTS }), reply({ text: "Second fold." }), reply({ text: FACTS })]);
  try {
    compact(id, { evicted: 12 });
    await until("the facts are asked for", () => model.requests.some(isFacts));
    const job = busyJob(id);
    await until("it let go", () => !state(id).inFlight);
    compact(id, { evicted: 12 });
    job.release();
    await job.done;
    await until("the owed facts are asked for again", () => model.requests.filter(isFacts).length === 2);
    const again = busyJob(id);
    await until("it let go again", () => !state(id).inFlight);
    again.release();
    await again.done;
    await until("the second fold", () => getCampaignSummaryState(id).coveredCount === 24 && !state(id).inFlight);
  } finally {
    first.release();
    second.release();
  }
  assert.equal(getCampaignSummaryState(id).coveredCount, 24, "the new ask was lost");
  model.close();
  world.close();
});

await test("A summary written for a mark that a chapter close has moved since is not written over it", async () => {
  const { world, model } = await table();
  const id = world.campaignId;
  const answer = held(reply({ text: "A stale fold." }));
  model.script([answer.entry, reply({ text: FACTS })]);
  const run = maybeCompactHistory(id, { evicted: 12 });
  await until("the summary is asked for", () => model.requests.length >= 1);
  setCampaignSummaryState(id, "", 38);
  answer.release();
  await run;
  assert.deepEqual(getCampaignSummaryState(id), { summary: "", coveredCount: 38 }, "the chapter's summary and mark were overwritten");
  model.close();
  world.close();
});

await test("An upkeep's stop ends a wait that cannot be cancelled itself", async () => {
  const stop = new AbortController();
  let stopped = null;
  const waiting = runAsUpkeep(stop.signal, "gave way.", () => raceJobStop(new Promise(() => {}), (reason) => (stopped = reason)));
  stop.abort();
  await Promise.race([waiting, sleep(500)]);
  assert.equal(stopped, "gave way.");
});

finish();
