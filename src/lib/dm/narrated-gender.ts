// The gender the narration settled for an AI companion or a tracked NPC whose
// record sets none, stored once read (review of 5d4a8ab88): told from the
// sliding history each turn, it could flip as old passages left the window
// and break the prompt the narrator keeps. A player's own hero is never
// written: their gender is their player's to set, so theirs is only read
// (prompt.ts). Only while the record still has none; a gender the table
// chose is never overwritten.
import type { Campaign } from "@/lib/db/campaigns";
import type { CampaignMessage } from "@/lib/db/messages";
import { listCastNpcs, upsertNpc } from "@/lib/db/npcs";
import { settleSheetGender } from "@/lib/db/sheets";
import type { CharacterSheet } from "@/lib/schemas/sheet";
import { narratedGender, narrationWords } from "@/lib/dm/narrated-gender-logic";

export function settleNarratedGenders(campaign: Campaign, sheets: CharacterSheet[], history: readonly CampaignMessage[]): void {
  const companions = sheets.filter((sheet) => sheet.isCompanion && !sheet.gender);
  const npcs = listCastNpcs(campaign.id).filter((npc) => !npc.archived && !npc.gender && !npc.companionSheetId);
  if (!companions.length && !npcs.length) {
    return;
  }
  const narration = narrationWords(history.filter((message) => message.authorType === "dm").map((message) => message.content), campaign.gameSettings.tableLanguage ?? "english");
  const cast = [...sheets.map((sheet) => sheet.name), ...listCastNpcs(campaign.id).map((npc) => npc.name)];
  for (const sheet of companions) {
    const settled = narratedGender(sheet.name, narration, cast);
    if (settled) {
      // The turn's own copy reads it too.
      sheet.gender = settleSheetGender(sheet.id, settled)?.gender ?? sheet.gender;
    }
  }
  for (const npc of npcs) {
    const settled = narratedGender(npc.name, narration, cast);
    if (settled) {
      upsertNpc({ campaignId: campaign.id, name: npc.name, gender: settled });
    }
  }
}
