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
  ["Bjark's Perception check fails automatically, with no dice to roll: darkness: sees nothing without a light or darkvision.", /^Bjarks Probe auf Wahrnehmung misslingt automatisch, es wird nicht gewürfelt: Dunkelheit/],
  ["Kael's Medicine check (14) meets DC 10: Bjark is stable (unconscious at 0 HP).", /^Heilkunde-Probe von Kael \(14\) erreicht SG 10: Bjark ist stabil/],
  ["Kael is killed outright by massive damage.", /^Kael wird durch massiven Schaden auf der Stelle getötet\.$/],
  ["Kael has died of their wounds.", /^Kael ist an den Wunden gestorben\.$/],
  ["Midnight: Spider Venom takes Bjark (5 poison damage).", /^Mitternacht: Spider Venom setzt Bjark zu \(5 Giftschaden\)\.$/],
  ["Bjark is free of Spider Venom.", /^Bjark ist frei von Spider Venom\.$/],
  ["Bjark shows the symptoms of Sewer Plague.", /^Bjark zeigt die Symptome von Sewer Plague\.$/],
  ["Bjark's long-term madness passes.", /^Bjarks langfristiger Wahnsinn vergeht\.$/],
  ["Bjark dismounts.", /^Bjark steigt ab\.$/],
  // r75: the flight, morale, stabilize and mount lines that still read English.
  ["Goblin is broken: it takes the Dash action and runs to (4,7).", /^Goblin ist gebrochen: führt die Aktion Spurt aus und rennt nach \(4,7\)\.$/],
  ["Goblin is broken: it takes the Dash action and runs.", /^Goblin ist gebrochen: führt die Aktion Spurt aus und rennt davon\.$/],
  ["Goblin is broken: it runs to (4,7).", /^Goblin ist gebrochen: rennt nach \(4,7\)\.$/],
  ["Goblin is frightened: it takes the Dash action and runs.", null],
  ["Goblin is fleeing: it takes the Dash action and runs to (1,2).", /^Goblin ist auf der Flucht: führt die Aktion Spurt aus/],
  ["Goblin is turned: it takes the Dash action and runs to (1,2).", /^Goblin ist vertrieben: /],
  ["Goblin is falling back: it takes the Dash action and runs to (1,2).", /^Goblin ist auf dem Rückzug: /],
  ["Goblin is broken: it Dashes, but no square takes it farther away.", /^Goblin ist gebrochen: spurtet, doch kein Feld/],
  ["Goblin is broken but has nowhere to run.", /^Goblin ist gebrochen, kann aber nirgends hin\.$/],
  ["Goblin is broken but cannot run: The way is blocked.", /^Goblin ist gebrochen, kann aber nicht rennen: The way is blocked\.$/],
  ["Goblin is turned, cornered with nowhere to run: it takes the Dodge action.", /^Goblin ist vertrieben, in die Enge getrieben .* Ausweichen aus\.$/],
  ["Goblin is cornered and cannot run: no path.", /^Goblin ist in die Enge getrieben und kann nicht rennen: no path\.?$/],
  ["Goblin is broken and held fast: it tries to escape (and breaks free).", /^Goblin ist gebrochen und festgehalten: versucht zu entkommen \(und befreit sich\)\.$/],
  ["Goblin is broken and held fast: it tries to escape (and fails).", /\(und scheitert\)\.$/],
  ["Goblin is broken and held fast: Nothing was spent.", /^Goblin ist gebrochen und festgehalten: Nothing was spent\.$/],
  ["Goblin is broken and flees the fight.", /^Goblin ist gebrochen und flieht aus dem Kampf\.$/],
  ["Goblin is broken and runs for it. Goblin Dashes to (3,4).", /^Goblin ist gebrochen und rennt davon\. /],
  ["Goblin is broken, and goes where Wolf carries it.", /^Goblin ist gebrochen und geht dorthin, wohin Wolf es trägt\.$/],
  ["Goblin is broken but cannot get away: no way out.", /^Goblin ist gebrochen, kann aber nicht entkommen: no way out\.?$/],
  ["Goblin is broken and has nowhere to run: it yields.", /^Goblin ist gebrochen und hat keinen Fluchtweg: es ergibt sich\.$/],
  ["Skipped enemy turns resolve automatically: Goblin is broken: it takes the Dash action and runs to (4,7). Rat attacks Bjark with Bite (9 vs AC 15: miss).", /^Übersprungene Gegnerzüge werden automatisch abgehandelt: Goblin ist gebrochen: .* nach \(4,7\)\. Rat greift Bjark mit Bite an/],
  ["Kael casts Spare the Dying: Bjark is stable (unconscious at 0 HP).", /^Kael wirkt Spare the Dying: Bjark ist stabil \(bewusstlos bei 0 TP\)\.$/],
  ["Kael spends a use of their Healer's Kit (9 left): Bjark is stable (unconscious at 0 HP).", /^Kael verbraucht eine Anwendung von Healer's Kit \(9 übrig\): Bjark ist stabil/],
  ["Kael spends a use of their Healer's Kit (9 left): Bjark is stable and regains 1 hit point.", /Bjark ist stabil und erhält 1 Trefferpunkt zurück\.$/],
  ["Goblin mounts Wolf.", /^Goblin besteigt Wolf\.$/],
  // Free text that merely contains "mounts" or a stabilize-like sentence is never half translated.
  ["10 minutes pass: Tension mounts in the camp.", /^10 Minuten vergehen: Tension mounts in the camp\.$/],
  ["1 hour passes: The guard mounts a patrol.", /^1 Stunde vergeh\w+: The guard mounts a patrol\.$/],
  ["The party waits. Pressure mounts on the gate.", null],
  ["Kael mounts Mr. Smith.", null],
  ["Goblin is broken: it runs.", /^Goblin ist gebrochen: rennt davon\.$/],
  ["Goblin is turned: it runs.", /^Goblin ist vertrieben: /],
  ["Bjark's Investigation check fails automatically, with no dice to roll: darkness: sees nothing without a light or darkvision.", /: Dunkelheit: ohne Licht oder Dunkelsicht ist nichts zu sehen\.$/],
  ["Goblin is broken but cannot run.", null],
  ["Goblin is lost: it takes the Dash action and runs.", null],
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
  "a is broken: it takes the Dash action and runs to ".repeat(200),
  "a is broken and held fast: ".repeat(300),
  "a is broken ".repeat(400) + "but cannot run: ",
  "a casts Spare the Dying: ".repeat(300),
  "a spends a use of their ".repeat(300),
  "a mounts ".repeat(500),
]) {
  const runs = [slow(raw), slow(raw), slow(raw), slow(raw), slow(raw)].sort((a, b) => a - b);
  const ms = runs[2];
  assert.ok(ms < 100, `${raw.slice(0, 30)}... took ${Math.round(ms)} ms`);
}
