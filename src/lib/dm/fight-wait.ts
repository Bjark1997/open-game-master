// The fight waits for the table (r71 Z25 274 s, r72 Z102 163 s): every hero a
// person plays is at 0 hit points or dead while an AI companion still stands.
// The hold comes one to two rounds after the fall (the count starts at the first
// wake with them down, not at the fall): that round is played out with every turn in
// it (Kael's, the foes', Bjark's death save), and the server then waits for
// the table's "Next round" instead of going round after round in one player
// turn. Read fresh from the sheets; a companion a player commands is a person's
// (dmPlaysTurn is the GM's only), so it keeps the fight going as before.
import type { Campaign } from "@/lib/db/campaigns";
import type { Encounter } from "@/lib/db/encounters";
import { getSheetById } from "@/lib/db/sheets";
import { dmPlaysTurn } from "@/lib/dm/companion-command";

export const FIGHT_WAIT_LINE = "Every hero is down, and the fight waits for the table: press Next round to play one more round.";

// A person's hero, and one the GM plays, among the party's entries.
function partyEntries(campaign: Campaign, encounter: Encounter) {
  const entries = encounter.order.flatMap((entry) => (entry.kind === "pc" ? [entry] : []));
  return {
    people: entries.filter((entry) => !dmPlaysTurn(campaign, entry)),
    gm: entries.filter((entry) => dmPlaysTurn(campaign, entry)),
  };
}

// Every person's hero is at 0 hit points (dying, stable or dead) and a
// character the GM plays is still on its feet.
export function heroesDownCompanionUp(campaign: Campaign, encounter: Encounter): boolean {
  const { people, gm } = partyEntries(campaign, encounter);
  return (
    people.length > 0 &&
    people.every((entry) => (getSheetById(entry.characterId)?.currentHp ?? 1) <= 0) &&
    gm.some((entry) => (getSheetById(entry.characterId)?.currentHp ?? 0) > 0)
  );
}

// The hold is up: the round it stopped after is over and the table was told.
export function fightWaitsForTable(campaign: Campaign, encounter: Encounter): boolean {
  return Boolean(encounter.legendary.idle?.waits) && heroesDownCompanionUp(campaign, encounter);
}
