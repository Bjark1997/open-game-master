// Gunpowder is a property of the world, not of the class. ODM's setting
// classes (src/lib/srd/genre-kits.ts) carry a pistol and its rounds because
// they are written for worlds with firearms, but a witch hunter in a plain
// fantasy world drew a pistol all the time. Where the genre has no
// firearms, a kit's firearm becomes the crossbow of the same weight class
// and the rounds become bolts; where it has them, nothing changes.
//
// Pure: no "@/" imports besides the weapon table, so
// scripts/test-companion-firearms.mjs can import it directly.
import type { Genre } from "@/lib/schemas/game-settings-options";
import { baseName, isWorkshopRow, magicItemBonus, rowName, type RowItem } from "@/lib/srd/item-row";
import { ammoCount, ammoKindForItem } from "@/lib/srd/ammunition";
import { sameItemRow } from "@/lib/dm/mutation-math";
import { rowWeapon } from "@/lib/srd/weapons";

// The genres whose worlds have no gunpowder. Every other genre (mystery,
// horror, cyberpunk, steampunk, post-apocalyptic) keeps its firearms, and
// "custom" is left alone: nothing says what a custom world holds.
const FIREARM_FREE_GENRES: readonly Genre[] = ["high_fantasy", "dark_fantasy"];

export function genreHasFirearms(genre: string | null | undefined): boolean {
  return !FIREARM_FREE_GENRES.includes(genre as Genre);
}

export const FIREARM_REPLACEMENT = "Light Crossbow";
export const FIREARM_ROUNDS = "Bullets";
export const FIREARM_ROUNDS_REPLACEMENT = "Crossbow Bolts";

const key = (name: string) => name.trim().toLowerCase();

type Row = RowItem & { qty?: number; equipped?: boolean };

const count = (item: Row) => ammoCount({ ...item, qty: item.qty ?? 1 } as never);
const bonusOf = (item: Row) => magicItemBonus(item.name);
const withBonus = (name: string, bonus: number) => (bonus ? `+${bonus} ${name}` : name);

// The row an item is turned into: its own fields kept (held, worn, count),
// its name the plain one with the bonus the old name declared, and no
// srdName left over naming the old row.
function turned(item: Row, name: string): Row {
  const { srdName: _gone, ...rest } = item;
  return { ...rest, name: withBonus(name, bonusOf(item)) };
}

// Rows of one row and bonus folded into the first when they are the same
// thing (src/lib/dm/mutation-math.ts sameItemRow: marks, pact, enhancements,
// slug, spell) and neither is an opened stack of charges, as addRowMath
// joins them: counts add and a row in hand keeps the fold in hand. An
// enchanted crossbow beside a turned pistol stays its own row.
function folded(items: Row[], name: string): Row[] {
  const wanted = (item: Row) => !isWorkshopRow(item) && key(rowName(item)) === key(name);
  const used = (item: Row) => (item as Row & { charges?: number }).charges;
  const out: Row[] = [];
  for (const item of items) {
    const held = wanted(item)
      ? out.find((entry) => wanted(entry) && sameItemRow(entry as never, item as never) && (used(entry) === undefined || used(item) === undefined))
      : undefined;
    if (held) {
      held.qty = (held.qty ?? 1) + (item.qty ?? 1);
      held.equipped = held.equipped || item.equipped || undefined;
      if (held.equipped === undefined) delete held.equipped;
    } else {
      out.push({ ...item });
    }
  }
  return out;
}

const isFirearm = (item: Row) => rowWeapon(item)?.category === "firearm";
// The kit's plain "Bullets" carries no tag of its own, so the kind is read
// from the tag first and from the row's name (a count in brackets aside) next.
const isRounds = (item: Row) =>
  !isWorkshopRow(item) && (ammoKindForItem(item as never) === "bullets" || key(baseName(rowName(item))) === key(FIREARM_ROUNDS));
const isBolts = (item: Row) =>
  !isWorkshopRow(item) && (ammoKindForItem(item as never) === "bolts" || key(baseName(rowName(item))) === key(FIREARM_ROUNDS_REPLACEMENT));

// A line of bullets turned into bolts: its count read as ammunition counts
// ("Bullets (20)" is 20), its bullets tag taken off.
function turnedRounds(item: Row): Row {
  const { tags, ...rest } = turned(item, FIREARM_ROUNDS_REPLACEMENT) as Row & { tags?: string[] };
  const left = (tags ?? []).filter((tag) => tag !== "bullets");
  return { ...rest, qty: count(item), ...(left.length ? { tags: left } : {}) } as Row;
}

// The rows with every firearm turned into the crossbow and the plain
// "Bullets" into bolts. Bullets of a sling stay (a Sling in the rows is
// theirs): the bolts are added beside them instead. Several firearms become
// one crossbow row with their counts added, a bonus in the name is kept, and
// rows are matched by their row (srdName) as well as their name. A workshop
// entry is never touched. Returns the same array when nothing changes, so a
// caller can tell. Idempotent.
export function withoutFirearms<T extends Row>(items: T[], genre: string | null | undefined): T[] {
  if (genreHasFirearms(genre)) {
    return items;
  }
  const sling = items.some((item) => rowWeapon(item)?.name === "Sling");
  const firearms = items.some(isFirearm);
  // A companion already turned to a crossbow whose bullets were left behind
  // (saved by the first version of this swap): bullets and a crossbow but no
  // bolts, no sling and no firearm.
  const stranded =
    !firearms && !sling && items.some(isRounds) && !items.some(isBolts) && items.some((item) => rowWeapon(item)?.name === FIREARM_REPLACEMENT);
  if (!firearms && !stranded) {
    return items;
  }
  let rows: Row[] = items.map((item) => (isFirearm(item) ? turned(item, FIREARM_REPLACEMENT) : item));
  rows = folded(rows, FIREARM_REPLACEMENT);
  if (sling) {
    // The sling's bullets stay as they are; bolts come beside them.
    for (const row of rows.filter(isRounds)) {
      rows.push({ name: withBonus(FIREARM_ROUNDS_REPLACEMENT, bonusOf(row)), qty: count(row) });
    }
  } else {
    rows = rows.map((item) => (isRounds(item) ? turnedRounds(item) : item));
  }
  return folded(rows, FIREARM_ROUNDS_REPLACEMENT) as T[];
}
