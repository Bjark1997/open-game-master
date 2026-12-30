import { withLanguage } from "@/lib/dm/table-language-logic";
import {
  allocateSeq,
  getCampaignById,
  getCampaignSummaryState,
  setCampaignSummaryState,
  type Campaign,
} from "@/lib/db/campaigns";
import {
  hasRecentIdenticalEvent,
  insertCharacterEvent,
  CHARACTER_EVENT_KINDS,
  type CharacterEventKind,
} from "@/lib/db/character-events";
import { getDatabase } from "@/lib/db/core";
import { countMessages, listMessagesPage } from "@/lib/db/messages";
import { recordExtractedFacts, retireFacts } from "@/lib/db/facts";
import { listSheets, sheetNamesById } from "@/lib/db/sheets";
import { publishEphemeral } from "@/lib/events";
import { extractStoryText, stripReasoningArtifacts } from "@/lib/story-prompt";
import { normalizeCandidate, SAID_IS_NOT_SHOWN, type FactCandidate } from "@/lib/dm/fact-logic";
import { CONSOLIDATION_INSTRUCTIONS, consolidationRetirements } from "@/lib/dm/fact-consolidation-logic";
import { factsOnFileFor } from "@/lib/dm/fact-consolidation";
import { transcriptLine, type ChunkableMessage } from "@/lib/dm/scene-logic";
import { requestUtilityMessage } from "@/lib/dm/model";
import { trackUtilityCall } from "@/lib/dm/call-tracker";
import { utilityContextTokens } from "@/lib/model-client";
import { estimateTokens } from "@/lib/dm/context-budget";
import { transcriptBudgetTokens } from "@/lib/dm/chapter-summary-logic";
import { textKey } from "@/lib/language/text-logic";
import { currentJobSignal, runAsUpkeep } from "@/lib/dm/job-control";
import { dmQueueDepth, watchDmQueue } from "@/lib/dm/queue";

// Rolling-summary compaction, mirroring the solo narrator: once the log
// grows past a threshold, fold the oldest passages into the campaign summary.
// It also runs as soon as the turn's prompt starts leaving uncovered lines
// out (the context audit's F05): on a small window that happens long before
// the threshold, and the lines that fell out were in no summary until then.
const COMPACT_THRESHOLD = Number(process.env.DM_COMPACT_THRESHOLD || 120);
const COMPACT_BATCH = 40;
// Lines a turn may leave out before they are folded: a few exchanges, so a
// table on a small window does not pay a utility call for every line.
const EVICTION_MIN = 8;
// The most one run folds, however many fell out: the batch is also bounded
// by what the utility model's window holds (transcriptBudgetTokens).
const COMPACT_BATCH_MAX = 80;
const SUMMARY_REPLY_TOKENS = 900;

// Recorded milestones in a seq range: the kinds a table would still be
// talking about a month later. Routine item pickups are exactly what
// compaction is for and are left out. Chapter close reads them too, for the
// record it keeps when no summary could be written.
export function protectedMoments(
  campaignId: string,
  seqStart: number,
  seqEnd: number,
  limit: number,
): string[] {
  try {
    const rows = getDatabase()
      .prepare(
        `SELECT kind, summary FROM character_events
         WHERE campaign_id = ? AND seq BETWEEN ? AND ?
           AND kind IN ('death','level_up','story','relationship')
         ORDER BY seq DESC LIMIT ?`,
      )
      .all(campaignId, seqStart, seqEnd, limit) as Array<{ kind: string; summary: string }>;
    return rows.reverse().map((row) => `- [${row.kind}] ${row.summary}`);
  } catch (error) {
    // Losing this only costs summary quality; never fail the compaction.
    console.error("[compaction] protected-moment lookup failed", error);
    return [];
  }
}

const SUMMARY_MAX_CHARS = 8_000;

// Headcounts are named among what to keep (issue #1094): a fight's prompt on
// a 64K window holds some sixteen lines of the story, so the camp the party
// had scouted, and how many stood in it, reached the storyteller only through
// this summary, which kept the place and lost the number.
export const COMPACTION_SYSTEM =
  `You maintain the canonical campaign memory for an ongoing D&D 5e game. Merge the existing summary with the new passages into one updated summary. Preserve plot threads, NPCs met, promises, injuries, loot, locations, and party decisions, and who and how many were at each place the party found (a camp of five: a captain, two soldiers, two archers) with what became of each of them. ${SAID_IS_NOT_SHOWN} Compact past-tense prose, at most 500 words. Output only the summary.`;
const MILESTONE_BLOCK_MAX = 1_500;
const MILESTONE_HEADING = "Recorded milestones (verbatim from the server's record):";

// Removes a previously appended milestone block. The stored summary is fed
// back in as "existing summary" on the next compaction, and without this the
// model would fold the block into prose and then have a freshly rebuilt one
// appended after it, saying the same thing twice and growing every round.
export function stripMilestoneBlock(summary: string): string {
  const index = summary.indexOf(MILESTONE_HEADING);
  return index < 0 ? summary : summary.slice(0, index).trimEnd();
}

// The protected tail of the summary, rebuilt from the record on every
// compaction so it never accumulates duplicates.
function milestoneBlock(campaignId: string, coveredThroughSeq: number): string {
  const lines = protectedMoments(campaignId, 0, coveredThroughSeq, 12);
  if (!lines.length) {
    return "";
  }
  let block = `\n\n${MILESTONE_HEADING}\n`;
  for (const line of lines) {
    if (block.length + line.length + 1 > MILESTONE_BLOCK_MAX) {
      break;
    }
    block += `${line}\n`;
  }
  return block.trimEnd();
}

// Compaction is upkeep, not a turn: it runs beside the campaign's DM queue
// rather than on it, so a slow or failing summary never keeps the next turn
// waiting (issue 16: a table sat at "thinking" for the whole model timeout
// after every message once the log passed the threshold). One run per
// campaign at a time, and a run that failed is not tried again for
// COMPACT_RETRY_MS, because every later turn would otherwise start it
// afresh and pay the same wait.
//
// Beside the queue, though, it shared the model with the table (bench r64,
// turn 56): asked for after every job, in a fight it started in the middle
// of a player's turn with the next jobs queued, ran beside the GM's calls and
// halved their prefill, and its facts read pushed the readers' prompts out of
// the server's cache, so the next turn's first read took 39 seconds instead
// of 4. So a compaction asked for while the queue has work waits until the
// queue runs dry; a job that starts while one runs stops it (its model call
// ends at once, src/lib/dm/job-control.ts runAsUpkeep), and it runs again at
// the next quiet moment. A stopped run is no failure: the mark only moves
// once a summary is written, and a facts read that was stopped is read again
// before the next fold. One that gave way MAX_YIELDS times in a row, or that
// has more lines left out than one run folds, runs through the next job
// rather than wait for ever.
const COMPACT_RETRY_MS = Number(process.env.DM_COMPACT_RETRY_MS || 10 * 60_000);
const MAX_YIELDS = 3;
// Asked for this many times while the queue never ran dry: it runs beside it.
const MAX_DEFERRALS = 8;
const YIELD_REASON = "the history's compaction gave way to the table's next job.";

type CompactRun = (campaignId: string, options?: { evicted?: number }) => Promise<boolean>;

type CompactionState = {
  inFlight: boolean;
  failedAt: number;
  // Asked for while the queue had work, or stopped by a job: run when the
  // queue next runs dry.
  pending: { evicted?: number } | null;
  // Stops the run in flight; null when it runs through (or none runs).
  stop: AbortController | null;
  // Runs stopped by a job since the last one that finished.
  yielded: number;
  // Asks put off because the queue had work, since the last start.
  deferred: number;
  // Counts rewinds: a run of an older one writes nothing more.
  generation: number;
  run: CompactRun;
  // A facts read a job stopped, after its summary was written.
  owedFacts: { transcript: string; batch: ChunkableMessage[] } | null;
};

declare global {
  var __odmCompaction: Map<string, CompactionState> | undefined;
}

function compactionState(campaignId: string): CompactionState {
  const map = (globalThis.__odmCompaction ??= new Map<string, CompactionState>());
  let state = map.get(campaignId);
  if (!state) {
    state = { inFlight: false, failedAt: 0, pending: null, stop: null, yielded: 0, deferred: 0, generation: 0, run: maybeCompactHistory, owedFacts: null };
    map.set(campaignId, state);
  }
  return state;
}

function merged(a: { evicted?: number } | null, b: { evicted?: number }): { evicted?: number } {
  const evicted = Math.max(a?.evicted ?? 0, b.evicted ?? 0);
  return evicted ? { evicted } : {};
}

// Starts a compaction for the campaign unless one is running, the last one
// failed too recently, or the campaign's queue has work: then it waits for
// the queue to run dry. Returns whether a run was started. `run` and `now`
// are injectable for scripts/test-compaction-background.mjs.
export function compactHistoryInBackground(
  campaignId: string,
  run: CompactRun = maybeCompactHistory,
  now = Date.now(),
  // Uncovered lines the latest turn's prompt left out (ContextTrace.historyEvicted).
  options: { evicted?: number } = {},
): boolean {
  const state = compactionState(campaignId);
  state.run = run;
  const asked = merged(state.pending, options);
  const backlog = (asked.evicted ?? 0) >= COMPACT_BATCH_MAX;
  // A queue that never runs dry would starve it: a backlog past one run's
  // batch, or enough asks put off, runs beside the jobs.
  const busy = dmQueueDepth(campaignId) > 0;
  if (busy && !backlog && state.deferred < MAX_DEFERRALS) {
    state.pending = asked;
    state.deferred += 1;
    return false;
  }
  if (state.inFlight || now - state.failedAt < COMPACT_RETRY_MS) {
    if (busy) {
      state.pending = asked;
    }
    return false;
  }
  state.pending = null;
  state.deferred = 0;
  state.inFlight = true;
  const stop = new AbortController();
  const firm = busy || state.yielded >= MAX_YIELDS || backlog;
  state.stop = firm ? null : stop;
  const owedBefore = state.owedFacts;
  const gaveWay = () => {
    state.yielded += 1;
    // A summary this run wrote has folded what was asked for: only the facts
    // read it owes are left, not the lines folded again.
    const folded = state.owedFacts !== null && state.owedFacts !== owedBefore;
    state.pending = merged(state.pending, folded ? {} : asked);
    console.log(`[compaction] campaign ${campaignId}: gave way to the table's next job; it runs again once the queue is quiet`);
  };
  let work: Promise<boolean>;
  try {
    work = runAsUpkeep(stop.signal, YIELD_REASON, () => run(campaignId, asked));
  } catch (error) {
    work = Promise.reject(error);
  }
  void work
    .then((ok) => {
      // A run that ignored the stop and finished its work gave nothing way.
      if (stop.signal.aborted && !ok) {
        gaveWay();
        return;
      }
      state.yielded = 0;
      state.failedAt = ok ? 0 : Date.now();
    })
    .catch((error) => {
      if (stop.signal.aborted) {
        gaveWay();
        return;
      }
      console.error(`[compaction] failed for campaign ${campaignId}:`, error);
      state.failedAt = Date.now();
    })
    .finally(() => {
      state.inFlight = false;
      state.stop = null;
      // Stopped while the queue had already run dry again (its model call
      // ended after the job did): the quiet moment is now.
      if (state.pending && dmQueueDepth(campaignId) === 0) {
        compactHistoryInBackground(campaignId, state.run, Date.now(), state.pending);
      }
    });
  return true;
}

// A rewind takes the passages a stopped facts read was reading with it.
export function forgetCompactionOwed(campaignId: string): void {
  const state = globalThis.__odmCompaction?.get(campaignId);
  if (state) {
    state.generation += 1;
    state.owedFacts = null;
    state.pending = null;
  }
}

watchDmQueue("compaction", {
  started: (campaignId) => {
    globalThis.__odmCompaction?.get(campaignId)?.stop?.abort();
  },
  drained: (campaignId) => {
    const state = globalThis.__odmCompaction?.get(campaignId);
    if (state?.pending && !state.inFlight) {
      compactHistoryInBackground(campaignId, state.run, Date.now(), state.pending);
    }
  },
});

// Folds the oldest uncovered passages into the summary when the log is
// long enough. False only when the model gave nothing back, or the run was
// stopped by the table's next job (compactHistoryInBackground tells the two
// apart); a log that is still short is not a failure.
export async function maybeCompactHistory(campaignId: string, options: { evicted?: number } = {}): Promise<boolean> {
  const campaign = getCampaignById(campaignId);
  if (!campaign) {
    return true;
  }
  // A facts read a job stopped is read before anything new is folded.
  const state = compactionState(campaignId);
  const generation = state.generation;
  const current = () => state.generation === generation;
  const owed = state.owedFacts;
  if (owed) {
    if (!(await extractCharacterEvents(campaign, owed.transcript, owed.batch, current))) {
      return false;
    }
    if (current()) {
      state.owedFacts = null;
    }
  }
  if (!current()) {
    return true;
  }
  const total = countMessages(campaignId);
  const { summary, coveredCount } = getCampaignSummaryState(campaignId);
  const evicted = Math.max(0, Math.floor(options.evicted ?? 0));
  const overThreshold = total >= COMPACT_THRESHOLD && total - coveredCount >= COMPACT_THRESHOLD;
  if (!overThreshold && evicted < EVICTION_MIN) {
    return true;
  }

  // As many as fell out (or the usual batch at the threshold), bounded by
  // what the utility model can read in one call beside the summary.
  const wanted = Math.min(COMPACT_BATCH_MAX, overThreshold ? Math.max(COMPACT_BATCH, evicted) : evicted);
  const page = listMessagesPage(campaignId, coveredCount, wanted);
  const existing = stripMilestoneBlock(summary);
  const window = await utilityContextTokens(campaign.settings);
  const budget = transcriptBudgetTokens(window, estimateTokens(COMPACTION_SYSTEM) + estimateTokens(existing) + 450, SUMMARY_REPLY_TOKENS);
  // Each line under who wrote it, a table note as one (scene-logic.ts).
  const names = sheetNamesById(campaignId);
  const line = (message: (typeof page)[number]) => transcriptLine(message, names);
  const batch: typeof page = [];
  let spent = 0;
  for (const message of page) {
    const cost = estimateTokens(line(message)) + 1;
    if (batch.length && spent + cost > budget) {
      break;
    }
    batch.push(message);
    spent += cost;
  }
  if (!batch.length) {
    return true;
  }
  const transcript = batch.map(line).join("\n\n");

  // Compaction is lossy by design, so tell the summarizer which moments the
  // server already knows were memorable. These come off the record
  // (character_events), not from re-reading the prose. The prompt hint helps
  // the model weave them in; the block appended after the call is what
  // actually guarantees they survive.
  const mustKeep = protectedMoments(
    campaignId,
    batch[0]?.seq ?? 0,
    batch[batch.length - 1]?.seq ?? 0,
    12,
  ).join("\n");

  const { message, finishReason } = await trackUtilityCall(campaign.id, "compaction", () =>
    requestUtilityMessage(
      campaign.settings,
      [
        {
          role: "system",
          content: withLanguage(COMPACTION_SYSTEM, campaign.gameSettings.tableLanguage),
        },
        {
          role: "user",
          content: [
            `Existing summary:\n${existing || "(none yet)"}`,
            mustKeep
              ? `These moments are recorded milestones and MUST appear in the updated summary, named explicitly:\n${mustKeep}`
              : "",
            `New passages to fold in:\n${transcript}`,
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ],
      { meta: { task: "compaction" } },
    ),
  );

  const updated = extractStoryText(message?.content);
  // A summary cut at its reply cap is no summary: it stops mid-sentence,
  // with the end of the one before it and the newest passages not yet in
  // it. Kept, it replaced the whole one and moved the mark past lines
  // nothing then covered (audit 2026-12-06, D4). Left as an empty reply is:
  // the summary and the mark stay, and the fold is tried again later.
  if (!current()) {
    return true;
  }
  if (!updated || finishReason === "length") {
    return false;
  }
  // A chapter close (or anything else) moved the summary while the model
  // wrote: this one was built on the old state and would put it back.
  const now = getCampaignSummaryState(campaignId);
  if (now.summary !== summary || now.coveredCount !== coveredCount) {
    return true;
  }
  {
    // Structural protection, not a request: the milestone block is appended
    // to the stored summary after the model has spoken, so a summarizer that
    // ignored the hint (or a small utility model that paraphrased a death
    // into "the party moved on") still cannot lose it. Rebuilt from the
    // record each time rather than accumulated, and budgeted so it can never
    // be the thing that gets clipped.
    const block = milestoneBlock(campaignId, batch[batch.length - 1]?.seq ?? 0);
    const body = updated.slice(0, Math.max(0, SUMMARY_MAX_CHARS - block.length));
    setCampaignSummaryState(campaignId, `${body}${block}`, coveredCount + batch.length);
    // The lines are folded now, so what was asked for before is spent; only
    // the facts read can still be owed.
    state.pending = null;
    state.owedFacts = { transcript, batch };
    let read = false;
    try {
      read = await extractCharacterEvents(campaign, transcript, batch, current);
    } catch (error) {
      if (!currentJobSignal()?.aborted && current()) {
        state.owedFacts = null;
      }
      throw error;
    }
    if (!read) {
      return false;
    }
    if (current()) {
      state.owedFacts = null;
    }
  }
  return true;
}

// Second pass: mine the compacted transcript for lasting per-character
// milestones the DM did not record explicitly with record_event, plus
// durable world-state facts. This is the fallback fact extractor for the
// stretch before a campaign's first chapter closes (chapter close is the
// primary heartbeat and usually fires well before the compaction threshold).
// False only when the read was stopped before it answered (the table's next
// job, compactHistoryInBackground): nothing of it was written, and it is
// read again. A read that failed or could not be parsed is done with.
async function extractCharacterEvents(
  campaign: Campaign,
  transcript: string,
  batch: ChunkableMessage[],
  current: () => boolean = () => true,
): Promise<boolean> {
  const sheets = listSheets(campaign.id);
  if (!sheets.length) {
    return true;
  }
  const onFile = await factsOnFileFor(campaign.id, batch);
  const { message, error } = await trackUtilityCall(campaign.id, "compaction", () =>
    requestUtilityMessage(
      campaign.settings,
      [
        {
          role: "system",
          content: withLanguage(
            'Extract durable memory from this D&D transcript as JSON only, shaped: {"events": [{"characterName": string, "kind": "achievement"|"item"|"relationship"|"death"|"level_up"|"story", "summary": string}], "facts": [{"category": "location"|"npc"|"promise"|"world"|"party"|"lore", "subject": string, "fact": string}]}. events: lasting per-character milestones worth remembering months later (victories, treasures, bonds, deaths, oaths), one past-tense sentence each. facts: up to 6 world-state facts the passages showed (who is where, who holds what, alliances, deaths, promises, debts); subject names who or what each fact is about. Empty arrays if none. No code fences. ' +
              SAID_IS_NOT_SHOWN +
            (onFile.shown.length ? ` ${CONSOLIDATION_INSTRUCTIONS}` : ""),
            campaign.gameSettings.tableLanguage,
          ),
        },
        {
          role: "user",
          content: `Characters: ${sheets.map((sheet) => sheet.name).join(", ")}${
            onFile.text ? `\n\nFacts already on file:\n${onFile.text}` : ""
          }\n\nTranscript:\n${transcript}`,
        },
      ],
      { meta: { task: "facts" } },
    ),
  );
  if (!current()) {
    // A rewind took the passages this read: nothing of it is written.
    return true;
  }
  if (error) {
    return !currentJobSignal()?.aborted;
  }
  const raw = stripReasoningArtifacts(
    typeof message?.content === "string" ? message.content : "",
  )
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();
  // Accept both the object shape and the legacy bare events array a model
  // trained on the old prompt might still emit.
  let parsed: Array<{ characterName?: unknown; kind?: unknown; summary?: unknown }>;
  let factEntries: Array<Record<string, unknown>> = [];
  try {
    const objStart = raw.indexOf("{");
    const arrStart = raw.indexOf("[");
    if (objStart >= 0 && (arrStart < 0 || objStart < arrStart)) {
      const end = raw.lastIndexOf("}");
      const wrapper = JSON.parse(raw.slice(objStart, end + 1)) as {
        events?: unknown;
        facts?: unknown;
      };
      parsed = Array.isArray(wrapper.events) ? wrapper.events : [];
      factEntries = Array.isArray(wrapper.facts)
        ? (wrapper.facts as Array<Record<string, unknown>>)
        : [];
    } else {
      const end = raw.lastIndexOf("]");
      parsed = JSON.parse(raw.slice(arrStart, end + 1));
    }
  } catch {
    return true;
  }
  if (!Array.isArray(parsed)) {
    return true;
  }
  const candidates = factEntries
    .slice(0, 6)
    .map((entry) => normalizeCandidate(entry ?? {}))
    .filter((entry): entry is FactCandidate => entry !== null);
  if (candidates.length) {
    try {
      const inserted = recordExtractedFacts(campaign.id, candidates, "compaction", {
        shownIds: onFile.shown.map((fact) => fact.id),
      });
      if (inserted.length) {
        publishEphemeral(campaign.id, "facts_updated", {});
      }
    } catch (factError) {
      console.error("[facts] compaction extraction failed", factError);
    }
  }
  try {
    if (retireFacts(campaign.id, consolidationRetirements(raw, onFile.shown))) {
      publishEphemeral(campaign.id, "facts_updated", {});
    }
  } catch (factError) {
    console.error("[facts] compaction consolidation failed", factError);
  }
  for (const entry of parsed.slice(0, 10)) {
    const name = textKey(String(entry.characterName ?? ""));
    const sheet = sheets.find((candidate) => textKey(candidate.name) === name);
    const kind = String(entry.kind ?? "story") as CharacterEventKind;
    const summary = String(entry.summary ?? "").trim().slice(0, 300);
    if (!sheet || !summary || !CHARACTER_EVENT_KINDS.includes(kind)) {
      continue;
    }
    if (hasRecentIdenticalEvent(sheet.id, summary)) {
      continue;
    }
    insertCharacterEvent({
      libraryCharacterId: sheet.libraryCharacterId,
      campaignCharacterId: sheet.id,
      campaignId: campaign.id,
      seq: allocateSeq(campaign.id),
      kind,
      summary,
    });
  }
  return true;
}
