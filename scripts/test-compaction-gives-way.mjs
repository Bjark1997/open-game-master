// The history's compaction waits for a quiet table and gives way to its
// next job (bench r64, turn 56): it started after every job, in a fight in
// the middle of a player's turn with more jobs queued, ran beside the GM's
// calls and halved their prefill, and its facts read evicted the readers'
// cache so the next turn's first read took 39 seconds. Now a compaction asked
// for while the queue has work waits until the queue runs dry; a job that
// starts while one runs stops it, and it runs again at the next quiet moment,
// with nothing it read half written; and one that keeps giving way runs
// through at last.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, held, reply } from "./lib/enforce-narrator.mjs";

// Folded from ten messages on, so the table below is over the line.
process.env.DM_COMPACT_THRESHOLD = "10";
process.env.DM_COMPACT_RETRY_MS = "600000";

const { test, finish } = suite("test-compaction-gives-way");
const { compactHistoryInBackground, COMPACTION_SYSTEM } = await import("../src/lib/dm/compaction.ts");
const compact = (campaignId, options = {}, run = undefined) => compactHistoryInBackground(campaignId, run, Date.now(), options);
const { enqueueDmJob } = await import("../src/lib/dm/queue.ts");
const { currentJobSignal } = await import("../src/lib/dm/job-control.ts");
const { getCampaignSummaryState } = await import("../src/lib/db/campaigns.ts");
const { listActiveFacts } = await import("../src/lib/db/facts.ts");

async function until(what, check, ms = 10_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) {
      throw new Error(`timed out waiting until ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const state = (campaignId) => globalThis.__odmCompaction?.get(campaignId);

// A DM job that runs until released.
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

// A compaction that runs until finished or stopped, counting its starts.
function fakeRuns() {
  const runs = [];
  const run = () =>
    new Promise((resolve) => {
      const signal = currentJobSignal();
      const entry = { signal, finish: resolve, stopped: false };
      signal?.addEventListener("abort", () => {
        entry.stopped = true;
        resolve(false);
      });
      runs.push(entry);
    });
  return { runs, run };
}

await test("A compaction asked for while the queue has work waits until it runs dry", async () => {
  const id = "c-wait";
  const { runs, run } = fakeRuns();
  const job = busyJob(id);
  await until("the job runs", job.started);
  assert.equal(compact(id, { evicted: 12 }, run), false);
  const queued = busyJob(id);
  job.release();
  await job.done;
  assert.equal(runs.length, 0, "it started while a job was still queued");
  queued.release();
  await queued.done;
  await until("it starts", () => runs.length === 1);
  runs[0].finish(true);
  await until("it is done", () => !state(id).inFlight);
});

await test("A job that starts stops the running compaction, which runs again once the queue is quiet, without waiting out the retry window", async () => {
  const id = "c-yield";
  const { runs, run } = fakeRuns();
  assert.equal(compact(id, {}, run), true, "a quiet table compacts at once");
  assert.equal(runs.length, 1);
  const job = busyJob(id);
  await until("the job runs", job.started);
  assert.equal(runs[0].stopped, true, "the job's start stopped it");
  await until("it let go", () => !state(id).inFlight);
  assert.equal(runs.length, 1, "it does not start again beside the job");
  job.release();
  await job.done;
  await until("it starts again", () => runs.length === 2);
  assert.equal(runs[1].stopped, false);
  runs[1].finish(true);
  await until("it is done", () => !state(id).inFlight);
});

await test("A compaction that gave way three times runs through the next job, and one with many lines left out does at once", async () => {
  const id = "c-starve";
  const { runs, run } = fakeRuns();
  compact(id, {}, run);
  for (let round = 0; round < 3; round += 1) {
    const job = busyJob(id);
    await until("the job runs", job.started);
    assert.equal(runs[round].stopped, true, `round ${round}: it gave way`);
    job.release();
    await job.done;
    await until("it starts again", () => runs.length === round + 2);
  }
  const job = busyJob(id);
  await until("the job runs", job.started);
  assert.equal(runs[3].stopped, false, "the fourth run is not stopped");
  runs[3].finish(true);
  job.release();
  await job.done;
  await until("it is done", () => !state(id).inFlight);

  const far = "c-far";
  const other = fakeRuns();
  compact(far, { evicted: 200 }, other.run);
  const busy = busyJob(far);
  await until("the job runs", busy.started);
  assert.equal(other.runs[0].stopped, false, "a backlog past one run's batch is folded without giving way");
  other.runs[0].finish(true);
  busy.release();
  await busy.done;
});

async function table() {
  const world = await openWorld({ gameSettings: { ttsEnabled: false } });
  const model = await fakeModel();
  model.pointAt(world);
  const brom = world.addHero({ name: "Brom", class: "fighter", level: 3, maxHp: 30 });
  for (let i = 0; i < 15; i += 1) {
    // The GM's line last: a player's line left waiting would wake a turn
    // when the queue runs dry (loop.ts), and it would take the script.
    world.say("player", `We walk on, mile ${i}.`, brom);
    world.say("dm", `The road goes on past mile ${i}.`);
  }
  return { world, model };
}

const FACTS = JSON.stringify({ events: [], facts: [{ category: "location", subject: "Brom", fact: "Brom walks the north road." }] });
const isSummary = (request) => String(request.messages?.[0]?.content ?? "").startsWith(COMPACTION_SYSTEM.slice(0, 40));
const isFacts = (request) => String(request.messages?.[0]?.content ?? "").startsWith("Extract durable memory");

function quietErrors() {
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.map(String).join(" "));
  return { errors, restore: () => (console.error = original) };
}

await test("A summary stopped by the table's job writes nothing and moves no mark; the next quiet moment folds it", async () => {
  const { world, model } = await table();
  const first = held(reply({ text: "Brom walked the north road for fifteen miles." }));
  model.script([first.entry, reply({ text: "Brom walked the north road for fifteen miles, mile by mile." }), reply({ text: FACTS })]);
  const log = quietErrors();
  try {
    assert.equal(compact(world.campaignId), true);
    await until("the summary is asked for", () => model.requests.some(isSummary));
    const job = busyJob(world.campaignId);
    await until("it let go", () => !state(world.campaignId).inFlight);
    assert.deepEqual(getCampaignSummaryState(world.campaignId), { summary: "", coveredCount: 0 }, "nothing was written");
    job.release();
    await job.done;
    await until("it folded the passages", () => getCampaignSummaryState(world.campaignId).coveredCount > 0 && !state(world.campaignId).inFlight);
  } finally {
    log.restore();
    first.release();
  }
  assert.match(getCampaignSummaryState(world.campaignId).summary, /mile by mile/);
  assert.equal(getCampaignSummaryState(world.campaignId).coveredCount, 30);
  assert.deepEqual(log.errors, [], "a stop is not an error");
  assert.equal(state(world.campaignId).failedAt, 0, "nor a failure that waits out the retry window");
  model.close();
  world.close();
});

await test("A facts read stopped by the table's job keeps the summary and is read again at the next quiet moment", async () => {
  const { world, model } = await table();
  const facts = held(reply({ text: FACTS }));
  model.script([reply({ text: "Brom walked the north road for fifteen miles." }), facts.entry, reply({ text: FACTS })]);
  const log = quietErrors();
  try {
    compact(world.campaignId);
    await until("the facts are asked for", () => model.requests.some(isFacts));
    const job = busyJob(world.campaignId);
    await until("it let go", () => !state(world.campaignId).inFlight);
    assert.equal(getCampaignSummaryState(world.campaignId).coveredCount, 30, "the summary that came back is kept");
    assert.equal(listActiveFacts(world.campaignId).length, 0);
    job.release();
    await job.done;
    await until("the facts are read again", () => model.requests.filter(isFacts).length === 2 && !state(world.campaignId).inFlight);
  } finally {
    log.restore();
    facts.release();
  }
  assert.ok(listActiveFacts(world.campaignId).some((fact) => /north road/.test(fact.fact)), "the facts were recorded");
  assert.equal(model.requests.filter(isSummary).length, 1, "the summary was not asked for twice");
  assert.deepEqual(log.errors, []);
  model.close();
  world.close();
});

finish();
