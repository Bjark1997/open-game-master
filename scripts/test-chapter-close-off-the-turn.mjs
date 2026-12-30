// A chapter closes on the GM queue as its own job, after the turn that
// closed it (bench r64, turn 57): the narration was saved at 55 seconds and
// the table then waited 63 more on the chapter's summary, the arc refresh and
// the course check, all inside the turn's job, with "writing the chapter" on
// the status line. Now the turn ends with its narration: the table is idle
// while the chapter closes behind it, the close ends the chapter where the
// turn ended it (a line posted during the close opens the next one), the
// next turn still waits for the close and reads the closed chapter, and the
// watchdog still ends a close that hangs.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel, held, reply, settleQueue } from "./lib/enforce-narrator.mjs";

// A chapter closes at this many messages whatever its beats, so a plain
// narration closes it and no beat judge asks the model first.
process.env.DM_CHAPTER_MAX = "20";

const { test, finish } = suite("test-chapter-close-off-the-turn");
const { allocateSeq } = await import("../src/lib/db/campaigns.ts");
const { insertCampaignMessage, listRecentMessages } = await import("../src/lib/db/messages.ts");
const { listChapters } = await import("../src/lib/db/chapters.ts");
const { claimNarrationSeq } = await import("../src/lib/dm/narration-slot.ts");
const { requestDmTurn } = await import("../src/lib/dm/loop.ts");
const { runningDmJob, configureDmWatchdog, DM_WATCHDOG_DEFAULTS } = await import("../src/lib/dm/queue.ts");
const { getDmStatus } = await import("../src/lib/dm/status.ts");
const { CHAPTER_SYSTEM } = await import("../src/lib/dm/chapter-summary-logic.ts");

const SUMMARY = JSON.stringify({
  title: "The Rope Bridge",
  summary: "Brom cut the rope bridge and the smugglers fell behind on the far cliff.",
  highlights: ["Brom cut the rope bridge."],
  facts: [],
});

async function table() {
  const world = await openWorld({ gameSettings: { ttsEnabled: false } });
  const model = await fakeModel();
  model.pointAt(world);
  const brom = world.addHero({ name: "Brom", class: "fighter", level: 3, maxHp: 30 });
  for (let i = 0; i < 9; i += 1) {
    world.say("dm", `The road goes on, ${i}.`);
    world.say("player", `We walk on, ${i}.`, brom);
  }
  // What POST /actions does with a line it accepts.
  const send = (content) => {
    claimNarrationSeq(world.campaignId);
    const message = insertCampaignMessage({
      campaignId: world.campaignId,
      seq: allocateSeq(world.campaignId),
      authorType: "player",
      userId: brom.userId,
      characterId: brom.id,
      content,
    });
    requestDmTurn(world.campaignId);
    return message;
  };
  return { world, model, brom, send };
}

async function until(what, check, ms = 10_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) {
      throw new Error(`timed out waiting until ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const isSummary = (request) => String(request.messages?.[0]?.content ?? "").startsWith(CHAPTER_SYSTEM.slice(0, 40));
const closedChapters = (world) => listChapters(world.campaignId).filter((chapter) => chapter.status === "closed");

await test("The table is idle once the narration is saved, while the chapter closes on a job of its own; a line sent then opens the next chapter, and the next turn waits for the close and reads it", async () => {
  const { world, model, send } = await table();
  const summary = held(reply({ text: SUMMARY }));
  model.script([
    reply({ text: "Brom's axe bites through the last rope, and the bridge drops into the gorge." }),
    summary.entry,
    // The table has no arc yet: the close plans one (two reads it cannot use).
    reply({ text: "{}" }),
    reply({ text: "{}" }),
    reply({ text: "On the far cliff the smugglers shout, and then the wind takes their words." }),
  ]);
  send("I cut the ropes of the bridge with my axe.");
  await until("the chapter summary is asked for", () => model.requests.some(isSummary));
  const narration = listRecentMessages(world.campaignId, 5).filter((message) => message.authorType === "dm").at(-1);
  assert.match(narration?.content ?? "", /bridge drops/, "the narration is saved before the chapter closes");
  const job = runningDmJob(world.campaignId);
  assert.equal(job?.kind, "upkeep", `the chapter closes on a job of its own, not inside the turn's (running: ${JSON.stringify(job)})`);
  // Its own stage under the summary call's.
  assert.ok(["closing_chapter", "waiting_model"].includes(job?.stage ?? ""), `stage ${job?.stage}`);
  assert.equal(getDmStatus(world.campaignId), "idle", "the table is not held on 'writing the chapter'");
  assert.equal(closedChapters(world).length, 0, "the close is still waiting on its summary");

  // A line sent while the chapter closes: the next turn queues behind it.
  const late = send("I wave at the smugglers across the gorge.");
  assert.equal(getDmStatus(world.campaignId), "thinking", "the table shows the GM noticed the line");
  summary.release();
  await settleQueue(world.campaignId);

  const [closed] = closedChapters(world);
  assert.ok(closed, "the chapter closed");
  assert.equal(closed.title, "The Rope Bridge");
  assert.ok(closed.seqEnd < late.seq, `the closed chapter ends where the turn ended it (seqEnd ${closed.seqEnd}, line ${late.seq})`);
  assert.ok(closed.seqEnd >= narration.seq, "and holds the narration that closed it");
  const open = listChapters(world.campaignId).find((chapter) => chapter.status === "open");
  assert.ok(open && open.seqStart <= late.seq, "the line sent during the close is in the new chapter");

  const at = model.requests.findIndex(isSummary);
  const next = model.requests.slice(at + 1).find((request) => JSON.stringify(request.messages).includes("I wave at the smugglers"));
  assert.ok(next, "the next turn ran after the close");
  assert.ok(JSON.stringify(next.messages).includes("cut the rope bridge"), "and its prompt reads the closed chapter's summary");
  const answer = listRecentMessages(world.campaignId, 10).filter((message) => message.authorType === "dm").at(-1);
  assert.ok(answer.seq > late.seq && /smugglers shout/.test(answer.content), "the line was answered");
  assert.equal(getDmStatus(world.campaignId), "idle");
  model.close();
  world.close();
});

await test("A chapter close that hangs is still stopped by the watchdog, the chapter closes on the server's own record and the queue moves on", async () => {
  const { world, model, send } = await table();
  const summary = held(reply({ text: SUMMARY }));
  model.script([reply({ text: "The bridge sways, and Brom steps off it onto the far ledge." }), summary.entry]);
  send("I cross the bridge to the far ledge.");
  await until("the chapter summary is asked for", () => model.requests.some(isSummary));
  assert.equal(runningDmJob(world.campaignId)?.kind, "upkeep");
  const warned = console.warn;
  console.warn = () => {};
  try {
    // Every deadline scaled down: the summary call's own runs out at once.
    configureDmWatchdog({ checkMs: 10, graceMs: 2_000, scale: 0.00001 });
    await settleQueue(world.campaignId, 10_000);
  } finally {
    configureDmWatchdog(DM_WATCHDOG_DEFAULTS);
    console.warn = warned;
    summary.release();
  }
  const [closed] = closedChapters(world);
  assert.ok(closed, "the chapter closed without its model summary");
  assert.ok(closed.summary.trim().length > 0, "on the record the server keeps");
  assert.equal(getDmStatus(world.campaignId), "idle");
  assert.equal(runningDmJob(world.campaignId), null);
  model.close();
  world.close();
});

finish();
