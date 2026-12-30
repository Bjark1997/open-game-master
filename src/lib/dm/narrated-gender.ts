// The gender the narration settled for an AI companion or a tracked NPC whose
// record sets none, stored once read (review of 5d4a8ab88): told from the
// sliding history each turn, it could flip as old passages left the window
// and break the prompt the narrator keeps. A player's own hero is never
// written: their gender is their player's to set, so theirs is only read
// (prompt.ts), and so is a companion a player commands. Only while the record still has none; a gender the table
// chose is never overwritten.
import type { Campaign } from "@/lib/db/campaigns";
import type { CampaignMessage } from "@/lib/db/messages";
import { listDmMessagesSince } from "@/lib/db/messages";
import { listCastNpcs, listNpcs, upsertNpc } from "@/lib/db/npcs";
import { pickedGender } from "@/lib/actor-sex-logic";
import { listSheets, settleSheetGender } from "@/lib/db/sheets";
import type { CharacterSheet } from "@/lib/schemas/sheet";
import { textKey } from "@/lib/language/text-logic";
import { aiPlaysSheet } from "@/lib/dm/companion-command";
import { companionNarratedGender, narratedGender, narrationWords } from "@/lib/dm/narrated-gender-logic";

export function settleNarratedGenders(campaign: Campaign, sheets: CharacterSheet[], history: readonly CampaignMessage[]): void {
  settlePartyCompanionGenders(campaign, sheets);
  const companions = sheets.filter((sheet) => sheet.isCompanion && !sheet.gender && aiPlaysSheet(campaign, sheet));
  const castNpcs = listCastNpcs(campaign.id);
  const npcs = castNpcs.filter((npc) => !npc.archived && !npc.gender && !npc.companionSheetId);
  if (!companions.length && !npcs.length) {
    return;
  }
  const narration = narrationWords(history.filter((message) => message.authorType === "dm").map((message) => message.content), campaign.gameSettings.tableLanguage ?? "english");
  const cast = [...sheets.map((sheet) => sheet.name), ...castNpcs.map((npc) => npc.name)];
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

// The narration read for a party companion's gender: the GM's newest stored
// messages, far past the prompt's window, read once per companion.
const STORED_NARRATION = 2000;

// Every AI party companion has a gender the narrator reads (owner's ask: "bei
// den Begleitern explizit beisteht Mann oder Frau"; r63: Kael, whose sheet set
// none, was "er" for 54 turns and "sie" after a fight, and the narrator never
// called the set_npc it was asked to). Set by the server when a turn opens,
// once, and stored on the sheet, so their line says "Gender: ..." plainly:
// the stored narration's clear majority (companionNarratedGender), else the
// gender on their own Cast row, else a stable pick from the sheet id, so it
// never stays empty and never moves from one turn to the next. Not a summon
// or a scene's guest (add_companion lets a guest stay Unknown), and never one
// a player commands or plays: theirs is their player's to set, as a hero's is.
// The party lead changes it on the companion's card (companions/[id] PATCH).
function settlePartyCompanionGenders(campaign: Campaign, sheets: CharacterSheet[]): void {
  const unset = sheets.filter((sheet) => sheet.isCompanion && !sheet.summon && sheet.companionKind !== "guest" && !sheet.gender && aiPlaysSheet(campaign, sheet));
  if (!unset.length) {
    return;
  }
  const npcs = listNpcs(campaign.id);
  const narration = narrationWords(
    listDmMessagesSince(campaign.id, 0, STORED_NARRATION).map((message) => message.content),
    campaign.gameSettings.tableLanguage ?? "english",
  );
  const cast = [...sheets.map((sheet) => sheet.name), ...npcs.map((npc) => npc.name)];
  for (const sheet of unset) {
    const gender = companionNarratedGender(sheet.name, narration, cast) || npcs.find((npc) => npc.companionSheetId === sheet.id)?.gender || pickedGender(sheet.id);
    // The turn's own copy reads it too.
    sheet.gender = settleSheetGender(sheet.id, gender)?.gender ?? sheet.gender;
  }
}

// The gender a set_npc gives an AI party companion whose sheet sets none
// (review of 4edf344e2). The prompt no longer asks for it (the server stores
// one as the turn opens, settlePartyCompanionGenders), so this only lands
// when a set_npc names one first. Once, like the reading: a gender the sheet holds
// is never overwritten, and a companion a player commands is theirs to set.
// The sheet as stored, or null when none was written.
export function settleCompanionGender(campaign: Campaign, name: string, gender: "Female" | "Male" | "Nonbinary"): CharacterSheet | null {
  const sheet = listSheets(campaign.id).find(
    (entry) => entry.isCompanion && !entry.summon && !entry.gender && textKey(entry.name) === textKey(name) && aiPlaysSheet(campaign, entry),
  );
  return sheet ? settleSheetGender(sheet.id, gender) : null;
}
