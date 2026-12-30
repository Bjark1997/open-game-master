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
import { resolveSheetRef } from "@/lib/dm/rolls";
import type { ToolResult } from "@/lib/dm/tool-errors";
import type { CharacterSheet } from "@/lib/schemas/sheet";

// The fields that name who does the deed, the one acting before the one
// acted on: stabilize's healerId before the dying characterId.
const ACTOR_FIELDS = ["healerId", "casterCharacterId", "casterId", "attackerId", "actorId", "characterId"] as const;

// A tool whose doer has a field of its own: its characterId is the one acted
// on (the dying, the healed), never the doer (review of 6963ae6f1).
const OWN_ACTOR: Record<string, string> = { stabilize: "healerId", heal: "casterId" };

const ASKS_THE_PLAYER = /\bask (?:the|their) player\b/i;

export function aiActorAsk(campaign: Campaign, result: ToolResult, rawArguments: string, sheetsById: ReadonlyMap<string, CharacterSheet>, tool = ""): ToolResult {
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
  // The doer as the tools find a character: by id or by name.
  const sheets = [...sheetsById.values()];
  const byId = new Map(sheetsById);
  const fields = OWN_ACTOR[tool] ? [OWN_ACTOR[tool]] : ACTOR_FIELDS;
  const field = fields.find((name) => typeof args[name] === "string" && (args[name] as string).trim());
  const actor = field ? (resolveSheetRef(args[field] as string, sheets, byId) ?? undefined) : undefined;
  if (!actor || !aiPlaysSheet(campaign, actor)) {
    return result;
  }
  return {
    ...result,
    error: `${result.error} ${actor.name} is yours to play: no player answers for them. Where this says to ask the player, decide it yourself as ${actor.name} would and call again now; never ask the table.`,
  };
}
