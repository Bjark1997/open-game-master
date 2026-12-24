import type { DmTurn } from "@/lib/db/dm-turns";

// The changes a call of this turn tried that the players' own words held back
// (ai-gate.ts: a look, a question, a count of one's own purse). Kept beside
// the turn in memory, like the refused calls: the engine's own reading of the
// narration (item-claims.ts) must not carry out what the gate just refused.
// A restart forgets them, and the turn is then read as it always was.
const held = new WeakMap<DmTurn, Array<{ name: string; args: Record<string, unknown> }>>();

export function holdChange(turn: DmTurn, name: string, args: Record<string, unknown>): void {
  const list = held.get(turn) ?? [];
  list.push({ name, args });
  held.set(turn, list);
}

export function heldChangesOf(turn: Pick<DmTurn, "id"> | null): ReadonlyArray<{ name: string; args: Record<string, unknown> }> {
  return turn ? (held.get(turn as DmTurn) ?? []) : [];
}
