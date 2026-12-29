import type { Campaign } from "@/lib/db/campaigns";
import { listSheets } from "@/lib/db/sheets";
import { fieldedSheets } from "@/lib/dm/roster";
import { sheetFoeIds, turnedFoes } from "@/lib/dm/sheet-foes";
import type { ResolvedEnemyRequest } from "@/lib/dm/encounter-spawn";
import type { CharacterSheet } from "@/lib/schemas/sheet";
import { encounterCeiling, evaluateEncounter, type EncounterEvaluation } from "@/lib/srd/encounter-math";
import { isWorkshop, targetPartyLevels } from "@/lib/workshop/kind";
import { ceilingHoldsCompanion, settingOf } from "@/lib/dm/conscience-logic";

// The party every difficulty number is measured against, in one place.
//
// A campaign answers with its real roster. A workshop has no roster and
// answers with the stand-in party it declares (src/lib/workshop/kind.ts),
// which is the whole reason that declaration exists.
//
// This was worth extracting rather than repeating: before it, the prepared
// encounter readout fell back to a list of ONE level in a workshop, so every
// prepared fight there was costed against a solo adventurer and read far
// deadlier than it is. Two callers reading the same answer is how that stops
// happening again. Issue 520 found the same split once more: the readout
// left companions out while start_encounter counted them, and
// start_encounter counted the dead and a player's benched characters, so a
// fight the readout called deadly ran and one it passed was refused.

// The characters a fight is measured against: the ones in play (a player
// with several fights with the one at the table), alive, and on the party's
// side (a companion that turned on it is a foe). Companions with the party
// count: they fight beside it.
export function fightingParty(campaign: Campaign, sheets: CharacterSheet[] = listSheets(campaign.id)): CharacterSheet[] {
  const against = sheetFoeIds(turnedFoes(campaign.id));
  return fieldedSheets(campaign, sheets).filter((sheet) => !sheet.deathSaves?.dead && !against.has(sheet.id));
}

export function partyLevelsFor(campaign: Campaign): number[] {
  const sheets = fightingParty(campaign).map((sheet) => sheet.level);
  if (sheets.length) {
    return sheets;
  }
  if (isWorkshop(campaign)) {
    return targetPartyLevels(campaign.gameSettings.targetParty);
  }
  // A campaign whose players have not rolled up yet: one character at the
  // level the campaign starts at, which is what this has always answered.
  return [campaign.startingLevel];
}

// The most combatants a fight takes.
export const MAX_COMBATANTS = 8;

export type RosterBudget = {
  evaluation: EncounterEvaluation;
  // The adjusted XP the table's difficulty allows, and what the roster
  // spends of it. A companion that fights the party where the table chose
  // Turn, turned on the spot or come back for it, is never held to the
  // ceiling; only what is added beside it answers to it (conscience-logic.ts
  // ceilingHoldsCompanion, issue 563).
  ceiling: number;
  stagedXp: number;
  tooMany: boolean;
  tooDeadly: boolean;
};

// Who a roster refused as too deadly must not lose (issue 1567): "use fewer
// enemies" was answered by leaving out the boss and keeping the servants.
// "" when it names nobody of the Cast, or they alone are past the party.
// `standing`: others are in the fight already, whom no call can leave out.
export function keepThePeople(campaign: Pick<Campaign, "difficulty" | "gameSettings">, partyLevels: number[], resolved: readonly ResolvedEnemyRequest[], standing = false): string {
  const people = resolved.filter((entry) => entry.npcId);
  if (!people.length || rosterBudget(campaign, partyLevels, people).tooDeadly) {
    return "";
  }
  const names = people.map((entry) => entry.name).join(" and ");
  return people.length < resolved.length
    ? ` Keep ${names} in it: the ones to leave out are the others.`
    : standing
      ? ` ${names} can join once some of those standing have fallen: hold them back in the story, and send this again then.`
      : "";
}

// start_encounter's two rails for a resolved roster against these levels:
// no more than MAX_COMBATANTS, and no more adjusted XP than the table's
// difficulty allows. The fight itself, the prep readout and a prepared
// fight scaled to the party all ask here.
// `hpLeft`: the share of the fighting party's hit points still standing (0 to
// 1). The thresholds are for a party at full strength, so a party at 5/12 and
// 12/12 was handed the same ceiling as a rested one and lost the fight (r56:
// two goblins, defeat). The ceiling shrinks with what is left, no further than
// half, so a wounded party is offered a smaller fight, never none.
export function woundedCeiling(ceiling: number, hpLeft: number): number {
  return Math.round(ceiling * Math.min(1, Math.max(0.5, hpLeft)));
}

export function rosterBudget(campaign: Pick<Campaign, "difficulty" | "gameSettings">, partyLevels: number[], resolved: Array<Pick<ResolvedEnemyRequest, "stats" | "sheetFoe" | "led">>, hpLeft = 1): RosterBudget {
  // A controlled mount takes no turn: its XP counts, and it is no combatant
  // under the cap nor in the multiplier (issue 1055, ruling 3).
  const crs = (entries: typeof resolved): [number[], number[]] => [entries.filter((entry) => !entry.led).map((entry) => entry.stats.cr), entries.filter((entry) => entry.led).map((entry) => entry.stats.cr)];
  const evaluation = evaluateEncounter(partyLevels, ...crs(resolved));
  const ceiling = woundedCeiling(encounterCeiling(campaign.difficulty, evaluation.thresholds.deadly), hpLeft);
  const companionsWhole = !ceilingHoldsCompanion(settingOf(campaign.gameSettings));
  const staged = resolved.filter((entry) => !(entry.sheetFoe?.kind === "turned" || (entry.sheetFoe?.kind === "returning" && companionsWhole)));
  const stagedXp = staged.length === resolved.length ? evaluation.adjustedXp : evaluateEncounter(partyLevels, ...crs(staged)).adjustedXp;
  return { evaluation, ceiling, stagedXp, tooMany: resolved.filter((entry) => !entry.led).length > MAX_COMBATANTS, tooDeadly: stagedXp > ceiling };
}

// Whether the GM may not start a fight of this verdict on its own: "deadly for
// this party" with a warning the engine then ignored ended both fresh level 1
// campaigns of r57 in a party defeat. Refused unless the table chose the deadly
// difficulty; what lets it through anyway is the caller's (the players' own
// declared attack, foes springing it, a prepared fight, a person at the console).
const DEADLY_VERDICTS: ReadonlySet<string> = new Set(["deadly", "beyond_deadly"]);
const DEADLY_TABLES: ReadonlySet<string> = new Set(["deadly"]);
export function gmMayNotStart(difficulty: string, verdict: string): boolean {
  return !DEADLY_TABLES.has(difficulty) && DEADLY_VERDICTS.has(verdict);
}
