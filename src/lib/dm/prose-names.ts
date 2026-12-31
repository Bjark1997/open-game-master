// The ids the campaign knows, read as names in what the model wrote
// (prose-names-logic.ts holds the cut): its sheets, its NPCs and the fight's
// combatants and foes.
import { fightIdNames } from "@/lib/db/encounters";
import { listNpcs } from "@/lib/db/npcs";
import { listSheets } from "@/lib/db/sheets";
import { withoutBareIds } from "./prose-names-logic";

// `since` is the start of the turn the prose belongs to (fightIdNames).
export function idsAsNames(campaignId: string, since: string): (text: string) => string {
  const ids = new Map<string, string>();
  for (const sheet of listSheets(campaignId)) {
    ids.set(sheet.id, sheet.name);
  }
  for (const npc of listNpcs(campaignId)) {
    ids.set(npc.id, npc.name);
  }
  for (const [id, name] of fightIdNames(campaignId, since)) {
    ids.set(id, name);
  }
  return (text) => withoutBareIds(text, (id) => ids.get(id) ?? null);
}
