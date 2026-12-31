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
import { weaponNamed } from "@/lib/srd/weapons";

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
const isFirearm = (name: string) => weaponNamed(name)?.category === "firearm";
const isRounds = (name: string) => key(name) === key(FIREARM_ROUNDS);

type Row = { name: string; qty?: number };

// The rows with every firearm turned into the crossbow and, when one was,
// the plain "Bullets" row into bolts. A row keeps all its other fields (held,
// worn, count). A second crossbow or bolt row folds into the first. Returns
// the same array when nothing changes, so a caller can tell. Idempotent.
export function withoutFirearms<T extends Row>(items: T[], genre: string | null | undefined): T[] {
  if (genreHasFirearms(genre) || !items.some((item) => isFirearm(item.name))) {
    return items;
  }
  const out: T[] = [];
  for (const item of items) {
    const name = isFirearm(item.name) ? FIREARM_REPLACEMENT : isRounds(item.name) ? FIREARM_ROUNDS_REPLACEMENT : item.name;
    const held = name === item.name ? undefined : out.find((entry) => key(entry.name) === key(name));
    if (held) {
      if (name === FIREARM_ROUNDS_REPLACEMENT) {
        held.qty = (held.qty ?? 1) + (item.qty ?? 1);
      }
      continue;
    }
    out.push(name === item.name ? item : { ...item, name });
  }
  return out;
}
