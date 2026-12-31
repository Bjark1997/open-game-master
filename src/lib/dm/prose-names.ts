// The table's language applied to what the model wrote (table-language-logic.ts
// holds the cuts): the ids the campaign knows by name, and the engine's English
// game names in the table's own words, read from the name tables and the
// catalog the interface already uses (src/lib/content/names.ts, i18n).
import { contentName, type FrNamesTable } from "@/lib/content/names";
import { fightIdNames } from "@/lib/db/encounters";
import { listNpcs } from "@/lib/db/npcs";
import { listSheets } from "@/lib/db/sheets";
import { localeOfTableLanguage } from "@/lib/i18n/locale";
import { translate } from "@/lib/i18n/translate";
import type { TableLanguage } from "@/lib/schemas/game-settings-options";
import { withoutBareIds, withoutEnglishGameNames } from "./prose-names-logic";

const GAME_NAME_TABLES: readonly (FrNamesTable | "items")[] = ["classes", "species", "backgrounds", "items", "magicitems", "spells"];

const MIN_LONE_WORD = 5;

export function tableProse(campaignId: string, language: TableLanguage, since: string, kept: readonly string[]): (text: string) => string {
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
  const locale = localeOfTableLanguage(language);
  const protectedNames = new Set(kept.flatMap((name) => name.split(" ").concat(name)));
  const word = (phrase: string) => {
    // A lone short English word is too often a word of the table's own
    // ("Maul" is the German mouth, and a weapon's name): only a phrase of
    // two words, or a word of five letters or more, is read as the game's.
    if (!/\s/.test(phrase) && phrase.length < MIN_LONE_WORD) {
      return phrase;
    }
    for (const table of GAME_NAME_TABLES) {
      const local = contentName(table, phrase, locale);
      if (local !== phrase) {
        return local;
      }
    }
    // The catalog's rule terms ("Hit Dice", "Second Wind"): two words or more.
    return /\s/.test(phrase) ? translate(locale, phrase) : phrase;
  };
  return (text) => {
    const named = withoutBareIds(text, (id) => ids.get(id) ?? null);
    return locale === "en" ? named : withoutEnglishGameNames(named, word, protectedNames);
  };
}
