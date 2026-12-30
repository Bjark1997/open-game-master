// A refusal that says to ask the player, about a character the GM plays
// (bench r64: stabilize told the GM to "Ask the player whether to try it"
// with Kael, the AI companion, as healer; the narrator had Kael ask the
// unconscious hero for nine turns and nobody tended him). An AI companion or
// a dominated hero has no player to answer for them: the GM decides as they
// would and calls again. Read at the one door the GM's calls share
// (invoke-dispatch.ts), so every tool's "Ask the player" is held to it, in
// the words it already wrote; a player's own character keeps the ask.
import type { Campaign } from "@/lib/db/campaigns";
import { aiPlaysSheet } from "@/lib/dm/companion-command";
import type { ToolResult } from "@/lib/dm/tool-errors";
import type { CharacterSheet } from "@/lib/schemas/sheet";

// The fields that name who does the deed, the one acting before the one
// acted on: stabilize's healerId before the dying characterId.
const ACTOR_FIELDS = ["healerId", "casterCharacterId", "casterId", "attackerId", "actorId", "characterId"] as const;

const ASKS_THE_PLAYER = /\bask (?:the|their) player\b/i;

export function aiActorAsk(campaign: Campaign, result: ToolResult, rawArguments: string, sheetsById: ReadonlyMap<string, CharacterSheet>): ToolResult {
  if (typeof result.error !== "string" || !ASKS_THE_PLAYER.test(result.error)) {
    return result;
  }
  let args: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawArguments || "{}");
    args = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return result;
  }
  const field = ACTOR_FIELDS.find((name) => typeof args[name] === "string" && sheetsById.has(args[name] as string));
  const actor = field ? sheetsById.get(args[field] as string) : undefined;
  if (!actor || !aiPlaysSheet(campaign, actor)) {
    return result;
  }
  return {
    ...result,
    error: `${result.error} ${actor.name} is yours to play: no player answers for them. Where this says to ask the player, decide it yourself as ${actor.name} would and call again now; never ask the table.`,
  };
}
