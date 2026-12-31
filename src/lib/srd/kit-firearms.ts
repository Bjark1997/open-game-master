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
import { textKey } from "@/lib/language/text-logic";
import { itemTags } from "@/lib/srd/item-tags";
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

const key = (name: string) => textKey(name);

type Row = RowItem & { qty?: number; equipped?: boolean };

const count = (item: Row) => ammoCount({ ...item, qty: item.qty ?? 1 } as never);
const bonusOf = (item: Row) => magicItemBonus(item.name);
const withBonus = (name: string, bonus: number) => (bonus ? `+${bonus} ${name}` : name);

// The row an item is turned into: its own fields kept (held, worn, count),
// its name the plain one with the bonus the old name declared, and no
// srdName left over naming the old row.
function turned(item: Row, name: string): Row {
  // The slug goes too: itemRow reads it before the name.
  const { srdName: _gone, slug: _slug, ...rest } = item;
  return { ...rest, name: withBonus(name, bonusOf(item)) };
}

// Rows of one row and bonus folded into the first when they are the same
// thing (src/lib/dm/mutation-math.ts sameItemRow: marks, pact, enhancements,
// slug, spell) and neither is an opened stack of charges, as addRowMath
// joins them: counts add and a row in hand keeps the fold in hand. An
// enchanted crossbow beside a turned pistol stays its own row.
const tagsKey = (item: Row) => JSON.stringify([...itemTags(item as never)].sort());
const worthOf = (item: Row) => (item as Row & { worth?: number }).worth;
const SPECIAL = ["infusion", "storedSpells", "conjured", "pact", "attuned", "attunedBy", "transmuted", "enhancements", "growth", "spell", "gear", "worth", "charges"];

// A line is plain when it carries no tag beyond its reference row's (a
// silvered or magic line has one more) and no mark of its own. Anything else
// is left exactly as it is.
function plainLike(item: Row, reference: string, ignoreMarks: boolean): boolean {
  const allowed = new Set<string>(itemTags({ name: reference } as never));
  const extra = itemTags(item as never).some((tag) => !allowed.has(tag));
  const own = ignoreMarks ? false : SPECIAL.some((field) => (item as Record<string, unknown>)[field] !== undefined);
  return !extra && !own;
}

function folded(items: Row[], name: string): Row[] {
  const wanted = (item: Row) => !isWorkshopRow(item) && key(rowName(item)) === key(name);
  const used = (item: Row) => (item as Row & { charges?: number }).charges;
  const out: Row[] = [];
  for (const item of items) {
    const held = wanted(item)
      ? out.find((entry) => wanted(entry) && sameItemRow(entry as never, item as never) && tagsKey(entry) === tagsKey(item) && worthOf(entry) === worthOf(item) && (used(entry) === undefined || used(item) === undefined))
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

const firearmRow = (item: Row) => rowWeapon(item)?.category === "firearm";
// A firearm turned only when it is plain for its row: a silvered or
// otherwise tagged one is left alone.
const isFirearm = (item: Row) => firearmRow(item) && plainLike(item, rowWeapon(item)?.name ?? "", true);
// Plain bullets only: the kit's "Bullets", a "Sling Bullets" (a count in
// brackets or a +N in front aside), or an unnamed line tagged bullets and
// nothing else. Flash, silvered or slaying ammunition, magic pack items and
// priced lines are not plain and stay as they are.
const isRounds = (item: Row) => {
  if (isWorkshopRow(item)) return false;
  const bare = key(baseName(rowName(item)));
  const named = bare === key(FIREARM_ROUNDS) || bare === "sling bullets";
  const tagged = ammoKindForItem(item as never) === "bullets" && itemTags(item as never).length === 1;
  return (named || tagged) && plainLike(item, "Sling Bullets", false);
};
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
  // A firearm left as it is (a silvered one) keeps its bullets too.
  if (genreHasFirearms(genre) || !items.some(isFirearm) || items.some((item) => firearmRow(item) && !isFirearm(item))) {
    return items;
  }
  const sling = items.some((item) => rowWeapon(item)?.name === "Sling");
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
