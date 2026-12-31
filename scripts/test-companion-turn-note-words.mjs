// r70: the note a companion's server-played turn posts ("Kael's turn resolves
// automatically: Kael attacks X with Y and hits for N damage.") and the dying
// line of a turn pass read English at a German table: no key, no pattern.
// The stored text stays English; the table reads it in its language.
import assert from "node:assert/strict";
import { register } from "node:module";

register("./lib/register-jsx.mjs", import.meta.url);

const { translateSystemNote } = await import("../src/app/campaigns/[campaignId]/MessageParts.tsx");
const { translate } = await import("../src/lib/i18n/translate.ts");
for (const code of ["fr", "es", "de", "zh", "tr", "ru"]) {
  await import(`../src/lib/i18n/${code}-catalog.ts`);
}
const read = (locale, raw) => translateSystemNote((key, vars) => translate(locale, key, vars), raw);

const LINES = [
  "Kael's turn resolves automatically: Kael attacks Plague Thrall with Light Crossbow and hits for 7 damage.",
  "Kael's turn resolves automatically: Kael attacks Schattenläufer 2 with Light Crossbow and hits for 9 damage, slaying Schattenläufer 2!",
  "Kael's turn resolves automatically: Kael moves toward Schattenläufer 1. Kael attacks Schattenläufer 1 but misses.",
  "Kael's turn resolves automatically: Kael closes in on Schattenläufer 3 but cannot reach them this turn.",
  "Bjark is dying: their turn is a death save. It is now Kael's turn (round 3).",
  "Bjark and Kael are dying: each of their turns is a death save. It is now Kael's turn (round 3).",
  "The fight is over. Bjark is still dying: their death saves roll as time passes until they are stabilized.",
];

for (const locale of ["de", "fr", "es", "ru", "tr", "zh"]) {
  for (const line of LINES) {
    const out = read(locale, line);
    assert.doesNotMatch(out, /resolves automatically|and hits for|but misses|moves toward|is dying|are dying|It is now|still dying|The fight is over/, `${locale}: ${out}`);
  }
}
assert.equal(
  read("de", LINES[0]),
  "Der Zug von Kael wird automatisch abgehandelt: Kael greift Plague Thrall mit Light Crossbow an und trifft für 7 Schaden.",
);
assert.match(read("de", LINES[1]), /erschlägt Schattenläufer 2!/);
assert.match(read("de", LINES[2]), /Kael bewegt sich auf Schattenläufer 1 zu\. Kael greift Schattenläufer 1 an, verfehlt aber\./);
assert.match(read("de", LINES[4]), /Bjark liegt im Sterben/);
assert.match(read("de", LINES[5]), /Bjark und Kael liegen im Sterben/);
assert.match(read("de", LINES[6]), /^Der Kampf ist vorbei\. Bjark liegt noch im Sterben/);
// English reads as written.
assert.equal(read("en", LINES[0]), LINES[0]);
console.log("ok: companion turn notes and the dying line read in the table's language");
