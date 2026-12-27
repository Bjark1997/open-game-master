// A shelf line asked for by the name its row has in the table's language.
// A shelf lists the English SRD rows ("Rope, Hempen (50 feet)"); a German
// table's players and model say "Hanfseil" or only "Seil" (play test
// 2026-12-27: "Silas hat kein Seil" with a rope on the shelf). The whole
// German name the catalog gives the row (names-de.ts) names the row, as a
// line's srdName does; a word of a name never does, but it points at the
// lines it could mean, so the refusal lists them and the call can be sent
// again with the exact name.
//
// The language is the table's own (its menu locale where the game has a name
// catalog for it: French, German, Russian, Turkish); a table without one
// (Spanish, Italian, ...) gets no catalog name, and the refusal's shelf list
// with a retry hint lets the model map "cuerda" to "Rope, Hempen" itself,
// with no word list per language (shop-tools.ts).
import { contentName } from "@/lib/content/names";
import type { Locale } from "@/lib/i18n/translate";
import { textKey } from "@/lib/language/text-logic";
import { baseName } from "@/lib/srd/item-row";

type Line = { itemName: string; srdName?: string };

// The names a line answers to besides its own: the table language's catalog
// name for its row, with and without the size or note it is listed with.
// None without a locale (a table whose language has no name catalog).
function localNames(line: Line, locale: Locale | null): string[] {
  if (!locale || locale === "en") {
    return [];
  }
  const row = line.srdName ?? line.itemName;
  const local = contentName("items", baseName(row), locale);
  const sized = contentName("items", row, locale);
  return [...new Set([local, sized].filter((name) => name !== row && name !== baseName(row)))];
}

// The one line whose whole catalog name is the asked one, or null (two
// lines of one catalog name, a hempen and a silk rope both "Seil", name none).
export function stockLineByLocalName<T extends Line>(stock: readonly T[], name: string, locale: Locale | null = null): T | null {
  const wanted = textKey(name);
  if (!wanted) {
    return null;
  }
  const hits = stock.filter((line) => localNames(line, locale).some((local) => textKey(local) === wanted || textKey(baseName(local)) === wanted));
  return hits.length === 1 ? hits[0] : null;
}

// The lines a word of the asked name points at, by their own names, their
// rows' and the catalog's ("Seil" in "Hanfseil", "rope" in "Rope, Hempen").
// A shortlist for a refusal; it never picks a line.
export function stockLinesNear<T extends Line>(stock: readonly T[], name: string, locale: Locale | null = null): T[] {
  const words = textKey(name).split(" ").filter((word) => word.length >= 3);
  if (!words.length) {
    return [];
  }
  return stock.filter((line) => {
    const keys = [line.itemName, line.srdName ?? "", ...localNames(line, locale)].map((each) => textKey(each));
    return words.some((word) => keys.some((key) => key.includes(word)));
  });
}
