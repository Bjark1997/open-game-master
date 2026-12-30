// Who is dying out of a fight, and which AI companion is at hand to tend
// them (dying-cue-logic.ts holds the words). The dying: a hero or a party
// companion at 0 HP whose death saves still run. The helpers: a party
// companion the GM plays who can act (canAct: not down, dead, asleep,
// stunned, paralyzed, petrified or otherwise incapacitated), with the party.
// `talked`: the turn's one reading says the players only talked
// (talkTurnCue); `lines`: what each player wrote this turn, under the
// character it is theirs for.
import type { Campaign } from "@/lib/db/campaigns";
import { canAct } from "@/lib/dm/can-act";
import { aiPlaysSheet } from "@/lib/dm/companion-command";
import { dyingCue } from "@/lib/dm/dying-cue-logic";
import { elsewhereBySheet } from "@/lib/dm/party-split";
import { containsPhrase } from "@/lib/language/text-logic";
import type { CharacterSheet } from "@/lib/schemas/sheet";

const stillDying = (sheet: CharacterSheet) => sheet.currentHp <= 0 && Boolean(sheet.deathSaves) && !sheet.deathSaves?.stable && !sheet.deathSaves?.dead;

export function dyingPartyCue(
  campaign: Campaign,
  sheets: readonly CharacterSheet[],
  turn: { talked: boolean; lines: ReadonlyArray<{ characterId: string | null; content: string }> } = { talked: false, lines: [] },
): string {
  const party = sheets.filter((sheet) => !sheet.summon);
  const away = elsewhereBySheet(campaign.id, sheets);
  const dying = party.filter((sheet) => stillDying(sheet) && !away.has(sheet.id));
  if (!dying.length) {
    return "";
  }
  // A deed a player declared for the dying one is theirs to do first.
  if (!turn.talked && turn.lines.some((line) => dying.some((sheet) => containsPhrase(line.content, sheet.name)))) {
    return "";
  }
  const helpers = party.filter((sheet) => sheet.isCompanion && !away.has(sheet.id) && aiPlaysSheet(campaign, sheet) && canAct({ sheet, encounter: null, kind: "action" }).ok);
  const byId = new Map(party.map((sheet) => [sheet.id, sheet]));
  const talkers = turn.talked
    ? [...new Set(turn.lines.flatMap((line) => {
        const sheet = line.characterId ? byId.get(line.characterId) : undefined;
        return sheet && !sheet.isCompanion && sheet.currentHp > 0 && !away.has(sheet.id) ? [sheet.name] : [];
      }))]
    : [];
  return dyingCue(
    dying.map((sheet) => ({ name: sheet.name, hero: !sheet.isCompanion })),
    helpers.map((sheet) => ({ name: sheet.name, id: sheet.id })),
    { talkers, acted: !turn.talked },
  );
}
