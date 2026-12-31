// Server table notes are stored in English (the model reads them) and read in
// the table's language at display. r67-r71 showed a handful still English at a
// German table: lowercase "miss" and crit enemy swings, news, an automatic
// failure, a Medicine stabilize, death lines, midnight poison, symptoms.
import assert from "node:assert/strict";
import { register } from "node:module";

register("./lib/register-jsx.mjs", import.meta.url);

const { translateSystemNote } = await import("../src/app/campaigns/[campaignId]/MessageParts.tsx");
const { translate } = await import("../src/lib/i18n/translate.ts");
for (const code of ["fr", "es", "de", "zh", "tr", "ru"]) {
  await import(`../src/lib/i18n/${code}-catalog.ts`);
}
const read = (locale, raw) => translateSystemNote((key, vars) => translate(locale, key, vars), raw);

const CASES = [
  ["Skipped enemy turns resolve automatically: Plague Rat 1 attacks Bjark with Bite (9 vs AC 15: miss).", /^Übersprungene Gegnerzüge werden automatisch abgehandelt: Plague Rat 1 greift Bjark mit Bite an \(9 gegen RK 15: \w+\)\.$/],
  ["Skipped enemy turns resolve automatically: Schattenläufer 2 attacks Kael with Scimitar (24 vs AC 14: HIT for 12 (CRIT)).", /Schattenläufer 2 greift Kael mit Scimitar an \(24 gegen RK 14: .+ für 12 \(KRIT\)\)\./],
  ["Skipped enemy turns resolve automatically: Rat 1 attacks Bjark with Bite (9 vs AC 15: miss). Rat 2 attacks Kael with Bite (18 vs AC 15: HIT for 3). Rat 3 cannot reach Kael this turn.", /Bite an \(9 gegen RK 15: \w+\)\. Rat 2 greift Kael mit Bite an \(18 gegen RK 15: .+ für 3\)\. Rat 3 /],
  ["Skipped enemy turns resolve automatically: Goblin attacks Bjark with Scimitar (9 vs AC 15: miss; 20 vs AC 15: HIT for 5; 3 vs AC 15: miss).", /Scimitar an \(9 gegen RK 15: \w+; 20 gegen RK 15: .+ für 5; 3 gegen RK 15: \w+\)\./],
  ["Bjark's Dexterity save fails automatically, with no dice to roll.", /^Bjarks Geschicklichkeit-Rettungswurf misslingt automatisch, es wird nicht gewürfelt\.$/],
  ["Goblin attacks Bjark with Claw (Claw not made: no reach; 12: strikes a duplicate; 9 vs AC 15: miss).", /^Goblin greift Bjark mit Claw an \(Claw nicht ausgeführt: no reach; 12: .*; 9 gegen RK 15: \w+\)\.$/],
  ["Goblin attacks Bjark with Claw (Claw: out of range).", null],
  ["Skipped enemy turns resolve automatically: Rat attacks Mr. Smith with Bite (9 vs AC 15: miss).", /Rat greift Mr\. Smith mit Bite an \(9 gegen RK 15: \w+\)\./],
  ["Skipped enemy turns resolve automatically: Rat attacks St. Anna with Bite (9 vs AC 15: miss).", /Rat greift St\. Anna mit Bite an/],
  ["Midnight: Spider Venom takes Mr. Smith (5 poison damage).", /^Mitternacht: Spider Venom setzt Mr\. Smith zu \(5 Giftschaden\)\.$/],
  ["The room is free of traps, for now.", null],
  ["The prisoner is free of chains.", null],
  ["Skipped enemy turns resolve automatically: Hydra attacks Bjark with Tentacle Slam, Barbed Tail Lash, Venomous Bite, Rending Claw, Horn Gore, Spit, Constrict, Crush (9 vs AC 15: miss).", /Hydra greift Bjark mit Tentacle Slam, .*Crush an \(9 gegen RK 15: \w+\)\./],
  [`Skipped enemy turns resolve automatically: ${"W".repeat(82)} 3 attacks ${"K".repeat(88)} with Bite (9 vs AC 15: miss).`, /W{82} 3 greift K{88} mit Bite an \(9 gegen RK 15: \w+\)\.$/],
  [`Bjark's Perception check fails automatically, with no dice to roll: ${"darkness, ".repeat(35)}end.`, /^Bjarks Probe auf Wahrnehmung misslingt/],
  ["Word reaches you in Schattengasse: 3 pieces of news.", /^Kunde erreicht dich in Schattengasse: 3 Neuigkeiten\.$/],
  ["Word reaches you in Turm: one piece of news.", /^Kunde erreicht dich in Turm: eine Neuigkeit\.$/],
  ["Bjark's Perception check fails automatically, with no dice to roll: darkness: sees nothing without a light or darkvision.", /^Bjarks Probe auf Wahrnehmung misslingt automatisch, es wird nicht gewürfelt: darkness/],
  ["Kael's Medicine check (14) meets DC 10: Bjark is stable (unconscious at 0 HP).", /^Heilkunde-Probe von Kael \(14\) erreicht SG 10: Bjark ist stabil/],
  ["Kael is killed outright by massive damage.", /^Kael wird durch massiven Schaden auf der Stelle getötet\.$/],
  ["Kael has died of their wounds.", /^Kael ist an den Wunden gestorben\.$/],
  ["Midnight: Spider Venom takes Bjark (5 poison damage).", /^Mitternacht: Spider Venom setzt Bjark zu \(5 Giftschaden\)\.$/],
  ["Bjark is free of Spider Venom.", /^Bjark ist frei von Spider Venom\.$/],
  ["Bjark shows the symptoms of Sewer Plague.", /^Bjark zeigt die Symptome von Sewer Plague\.$/],
  ["Bjark's long-term madness passes.", /^Bjarks langfristiger Wahnsinn vergeht\.$/],
  ["Bjark dismounts.", /^Bjark steigt ab\.$/],
];
for (const [raw, de] of CASES) {
  if (de === null) {
    assert.equal(read("de", raw), raw, raw);
    continue;
  }
  assert.match(read("de", raw), de, raw);
  assert.equal(read("en", raw), raw);
  for (const locale of ["fr", "es", "ru", "tr", "zh"]) {
    assert.notEqual(read(locale, raw), raw, `${locale}: ${raw}`);
  }
}
console.log("ok: frequent server table notes read in the table's language");

// Speed: no input of the sort the table reads may take long to read.
const slow = (raw) => {
  const t0 = performance.now();
  read("de", raw);
  return performance.now() - t0;
};
for (const raw of [
  " ".repeat(4000),
  "\n".repeat(4000),
  "x attacks y with ".repeat(250) + "(9 vs AC 15: miss).",
  "x attacks y with Bite (1 vs AC 2: miss). ".repeat(100),
  "Midnight: a takes ".repeat(250),
  "a is free of ".repeat(300),
  "a. ".repeat(1300),
  "Bjark's ".repeat(500),
]) {
  const runs = [slow(raw), slow(raw), slow(raw), slow(raw), slow(raw)].sort((a, b) => a - b);
  const ms = runs[2];
  assert.ok(ms < 100, `${raw.slice(0, 30)}... took ${Math.round(ms)} ms`);
}
