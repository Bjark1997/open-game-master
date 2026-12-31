// Interactive work first on a shared backend
// (docs/agent-context-efficiency-audit-2026-10-17.md F10). The DM queue
// serializes by campaign, so a table's background upkeep (rolling
// compaction, fact extraction, world ticks) could start on the same local
// server while another table's turn was mid-call, and a single-slot local
// server answers one request at a time: the player waited on the upkeep.
//
// Background calls now wait while any interactive call is in flight on the
// same backend, for a bounded time, then go anyway: upkeep is delayed, never
// starved. Interactive calls never wait here.

const MAX_BACKGROUND_WAIT_MS = 90_000;
const POLL_MS = 250;
// A turn calls in a row, with only the engine's own work between two calls (a
// tool run, a reader's start): no call is in flight then, and upkeep let in
// at that moment ran beside the turn's next calls (r68 turn 106: a 31 s facts
// read beside the GM's calls, whose prompt took 11.6 s instead of 1.4 s).
// Upkeep therefore also waits this long after the last interactive call on
// its backend ended. A pause longer than that is the table's own.
export const INTERACTIVE_GRACE_MS = 1_500;

type GateState = { interactive: Map<string, number>; lastEnd?: Map<string, number> };

declare global {
  var __odmInferenceGate: GateState | undefined;
}

function gate(): GateState {
  return (globalThis.__odmInferenceGate ??= { interactive: new Map() });
}

export function interactiveInFlight(key: string): number {
  return gate().interactive.get(key) ?? 0;
}

function lastEnds(): Map<string, number> {
  const state = gate();
  return (state.lastEnd ??= new Map());
}

// Whether upkeep still has to hold off: a call in flight, or one that ended
// within the grace.
function holding(key: string, now: number): boolean {
  if (interactiveInFlight(key) > 0) {
    return true;
  }
  const ended = lastEnds().get(key);
  return ended !== undefined && now - ended < INTERACTIVE_GRACE_MS;
}

export async function asInteractive<T>(key: string, run: () => Promise<T>): Promise<T> {
  const map = gate().interactive;
  map.set(key, (map.get(key) ?? 0) + 1);
  try {
    return await run();
  } finally {
    lastEnds().set(key, Date.now());
    const left = (map.get(key) ?? 1) - 1;
    if (left > 0) map.set(key, left);
    else map.delete(key);
  }
}

// Resolves with how long the call waited. A call stopped while it waits
// (the job or the upkeep it runs in, src/lib/dm/job-control.ts) waits no
// longer: it goes on to be refused as stopped.
export async function waitForInteractive(key: string, maxWaitMs = MAX_BACKGROUND_WAIT_MS, signal?: AbortSignal): Promise<number> {
  const started = Date.now();
  while (holding(key, Date.now()) && Date.now() - started < maxWaitMs && !signal?.aborted) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return Date.now() - started;
}
