// Who is dying out of a fight, and which AI companion is at hand to tend
// them (dying-cue-logic.ts holds the words). The dying: a hero or a party
// companion at 0 HP whose death saves still run. The helpers: a party
// companion the GM plays, up and not dead, with the party (not split off).
import type { Campaign } from "@/lib/db/campaigns";
import { aiPlaysSheet } from "@/lib/dm/companion-command";
import { dyingCue } from "@/lib/dm/dying-cue-logic";
import { elsewhereBySheet } from "@/lib/dm/party-split";
import type { CharacterSheet } from "@/lib/schemas/sheet";

const stillDying = (sheet: CharacterSheet) => sheet.currentHp <= 0 && Boolean(sheet.deathSaves) && !sheet.deathSaves?.stable && !sheet.deathSaves?.dead;

export function dyingPartyCue(campaign: Campaign, sheets: readonly CharacterSheet[]): string {
  const party = sheets.filter((sheet) => !sheet.summon);
  const dying = party.filter(stillDying);
  if (!dying.length) {
    return "";
  }
  const away = elsewhereBySheet(campaign.id, sheets);
  const helpers = party.filter((sheet) => sheet.isCompanion && sheet.currentHp > 0 && !sheet.deathSaves?.dead && !away.has(sheet.id) && aiPlaysSheet(campaign, sheet));
  return dyingCue(dying.filter((sheet) => !away.has(sheet.id)).map((sheet) => sheet.name), helpers.map((sheet) => sheet.name));
}
