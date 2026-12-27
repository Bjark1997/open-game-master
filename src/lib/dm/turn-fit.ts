import type { Campaign } from "@/lib/db/campaigns";
import type { DmTurn } from "@/lib/db/dm-turns";
import { responseReserveTokens, type CallTrace } from "@/lib/dm/context-budget";
import type { DmCallOptions, DmCallResult } from "@/lib/dm/model";
import { customBackendIsPaid, storyContextTokens } from "@/lib/model-client";

// How each call of a DM turn is fitted and recorded
// (docs/agent-context-efficiency-audit-2026-10-17.md F04, F09). The prompt
// is sized once when the turn opens, then grows by the model's calls and
// their results, a resume's dice and map, a correction, the guard's rewrite.
// Every one of those calls is fitted again to the window before it is sent:
// the transcript gives way oldest first, the turn's own calls and results
// never do (only the long fields of results before the latest call shrink),
// and the reply keeps at least half the turn's reserve.
//
// The cut is the turn's, not the call's (audit 2026-12-06, D7). Near the
// window each call dropped only the lines it needed, so the transcript began
// on another line every call and the server read all of it again each time:
// about 20K tokens a call on a 64K window. Now the first call that has to
// drop leaves room for the calls after it, and what any call left out the
// later ones leave out too (the trace's calls say how many lines).

// The calls kept on a turn's trace; a turn makes four, plus a few rescues.
const CALLS_KEPT = 16;

export function turnCallFit(turn: Pick<DmTurn, "contextTrace">): NonNullable<DmCallOptions["fit"]> {
  const shape = turn.contextTrace?.shape;
  if (shape && shape.promptMessages > 0) {
    const dropped = Math.max(0, ...(turn.contextTrace?.calls ?? []).map((call) => call.dropped));
    return {
      ...(shape.historyEnd > shape.historyStart ? { history: { start: shape.historyStart, end: shape.historyEnd } } : {}),
      protectFrom: shape.promptMessages,
      ...(dropped > 0 ? { dropped } : {}),
    };
  }
  // A turn from before the shape was kept: nothing is dropped, only the long
  // fields of older tool results shrink.
  return { protectFrom: 1 };
}

// The least room a turn's reply keeps: half its reserve, never under 1,024.
// A thinking model reasons inside this before its first tool call.
export function turnMinOutputTokens(campaign: Campaign): number {
  return Math.max(1_024, Math.floor(responseReserveTokens(storyContextTokens(campaign.settings)) / 2));
}

// The most a story call's reply may run to on the host's own narrator. The
// backend's cap is 16,384 tokens there, and a reply that never found its end
// (Qwen3.6-35B, thinking aloud in the story after its reasoning budget ran
// out) wrote all of them: 300 seconds on a one-line "I buy the rope".
//
// What a reply needs: the longest narration a table can ask for is about 300
// words (narration-style-logic.ts), some 600 tokens in German, and the
// largest call the tools take (start_encounter with its eight foes, a quest
// with 3,000 characters of objectives) is about 1,000. So 3,072 holds both
// with room for a second large call.
const STORY_REPLY_TOKENS = 3_072;
// A thinking call's reasoning counts against the same cap. The docs run
// llama-server on a budget of 1,024 to 2,048 (docs/text-backends.md).
const STORY_THOUGHT_TOKENS = 2_048;

// A narrator the host pays nothing for: Ollama, or a server on this machine,
// the LAN or without a key. A paid one keeps the backend's own cap: hosted
// models think far past the budgets a local server is run with.
export function narratorIsOwn(settings: Campaign["settings"]): boolean {
  return settings.textProvider === "local" || (settings.textProvider === "custom" && !customBackendIsPaid(settings.customBaseUrl, settings.customApiKey));
}

// The reply cap a story call is sent with; a smaller one the server's
// variables set still wins (model-client.ts callOutputCap).
export function storyReplyCap(settings: Campaign["settings"], thinking = false): Pick<DmCallOptions, "maxOutputTokens"> {
  return narratorIsOwn(settings) ? { maxOutputTokens: STORY_REPLY_TOKENS + (thinking ? STORY_THOUGHT_TOKENS : 0) } : {};
}

// The room a call that has to drop transcript lines leaves for the turn's
// later calls: a sixteenth of the window, 4,000 tokens at most. A turn's
// call and its result add about 700 tokens, and a turn makes four calls and
// a rescue or two.
export function turnDropHeadroomTokens(windowTokens: number): number {
  return Math.min(4_000, Math.floor(windowTokens / 16));
}

// The time a turn's reply may take, set by the table's own limit: about a
// minute, an exception up to two minutes, anything past that a bug. A story
// call's cap shrinks with the time the turn has left, at the speed this
// server was measured generating on the turn's earlier calls. Run 39: a
// planning loop on the turn's second call ran to its 5,120-token cap, some
// 90 seconds at 57 tokens a second, after 31 seconds spent on the first.
export const TURN_BUDGET_MS = 90_000;
// Kept back for what follows the reply: the claims and item readers.
export const TURN_RESERVE_MS = 20_000;
// A call never gets less than this, so a real tool call still fits.
export const TIMED_CAP_FLOOR_TOKENS = 600;
// The speed assumed when no call of the turn measured one.
export const DEFAULT_TOKENS_PER_SECOND = 40;

// Tokens a second the turn's own calls generated at: the newest call that
// wrote enough to be read (a short reply is mostly the prompt's time).
export function measuredTokensPerSecond(calls: readonly CallTrace[] | undefined): number {
  for (const call of [...(calls ?? [])].reverse()) {
    const tokens = call.outputTokensUsed ?? 0;
    const seconds = ((call.durationMs ?? 0) - (call.firstTokenMs ?? 0)) / 1000;
    if (tokens >= 100 && seconds >= 1) {
      return Math.min(300, Math.max(5, tokens / seconds));
    }
  }
  return DEFAULT_TOKENS_PER_SECOND;
}

// The cap a call may run to with the turn's time in mind, never over the
// cap it would have had and never under the floor. The turn's first call has
// no measurement and keeps its cap.
export function timedReplyCap(
  turn: Pick<DmTurn, "createdAt" | "contextTrace">,
  cap: number | undefined,
  bounds: { floor?: number; now?: number } = {},
): number | undefined {
  const calls = turn.contextTrace?.calls;
  const started = Date.parse(turn.createdAt);
  if (cap === undefined || !calls?.length || !Number.isFinite(started)) {
    return cap;
  }
  const leftSeconds = (TURN_BUDGET_MS - TURN_RESERVE_MS - ((bounds.now ?? Date.now()) - started)) / 1000;
  const timed = Math.floor(leftSeconds * measuredTokensPerSecond(calls));
  return Math.min(cap, Math.max(bounds.floor ?? TIMED_CAP_FLOOR_TOKENS, timed));
}

// A call asked again after it ran into the story cap: a tool call too big
// for 3,072 tokens, given the backend's room up to what the turn's time lets
// it write, and never less than twice what it was just cut at.
const LIFTED_REPLY_TOKENS = 8_192;
const LIFTED_FLOOR_TOKENS = 4_096;

export function liftedReplyCap(turn: Pick<DmTurn, "createdAt" | "contextTrace">): number {
  return timedReplyCap(turn, LIFTED_REPLY_TOKENS, { floor: LIFTED_FLOOR_TOKENS }) ?? LIFTED_REPLY_TOKENS;
}

export function turnCallOptions(
  campaign: Campaign,
  turn: Pick<DmTurn, "id" | "callIndex" | "contextTrace" | "createdAt">,
  task: string,
  thinking = false,
): Pick<DmCallOptions, "fit" | "minOutputTokens" | "maxOutputTokens" | "meta"> {
  return {
    fit: { ...turnCallFit(turn), headroomTokens: turnDropHeadroomTokens(storyContextTokens(campaign.settings)) },
    minOutputTokens: turnMinOutputTokens(campaign),
    ...timedStoryCap(campaign, turn, thinking),
    meta: { task, turnId: turn.id, callIndex: turn.callIndex },
  };
}

function timedStoryCap(campaign: Campaign, turn: Pick<DmTurn, "createdAt" | "contextTrace">, thinking: boolean): Pick<DmCallOptions, "maxOutputTokens"> {
  const cap = storyReplyCap(campaign.settings, thinking).maxOutputTokens;
  return cap === undefined ? {} : { maxOutputTokens: timedReplyCap(turn, cap) };
}

// The call as it was sized and as the backend reported it, on the turn's
// trace for the Context panel.
export function noteTurnCall(
  turn: Pick<DmTurn, "callIndex" | "contextTrace">,
  task: string,
  tools: readonly unknown[] | undefined,
  result: DmCallResult,
  error?: string,
): void {
  if (!turn.contextTrace) {
    return;
  }
  const sizing = result.sizing;
  const call: CallTrace = {
    index: turn.callIndex,
    task,
    windowTokens: sizing?.windowTokens ?? 0,
    promptTokens: sizing?.promptTokens ?? 0,
    toolTokens: sizing?.toolTokens ?? 0,
    toolCount: tools?.length ?? 0,
    outputTokens: sizing?.outputTokens ?? 0,
    dropped: sizing?.dropped ?? 0,
    clipped: sizing?.clipped ?? 0,
    ...(sizing?.windowAssumed ? { windowAssumed: true as const } : {}),
    ...(result.usage?.inputTokens !== undefined ? { reportedInputTokens: result.usage.inputTokens } : {}),
    ...(result.usage?.cachedInputTokens !== undefined ? { cachedInputTokens: result.usage.cachedInputTokens } : {}),
    ...(result.usage?.outputTokens !== undefined ? { outputTokensUsed: result.usage.outputTokens } : {}),
    ...(result.usage?.reasoningTokens !== undefined ? { reasoningTokens: result.usage.reasoningTokens } : {}),
    ...(result.durationMs !== undefined ? { durationMs: result.durationMs } : {}),
    ...(result.firstTokenMs !== undefined ? { firstTokenMs: result.firstTokenMs } : {}),
    ...(result.finishReason ? { finishReason: result.finishReason } : {}),
    ...(error ? { error: error.slice(0, 300) } : {}),
  };
  turn.contextTrace.calls = [...(turn.contextTrace.calls ?? []), call].slice(-CALLS_KEPT);
}
