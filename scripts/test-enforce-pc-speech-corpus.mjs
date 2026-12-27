// The 22 turns of play run 39 (2026-12-26) in which the story spoke for the
// player's hero (Sera) after a deed the player declared, run through the cut
// that takes such a line out of the story: once with the claims reader's
// speaker entry, once without (the reader gave none for some of these turns:
// the story never names a hero it tells in the second person, and a tag with
// "sie" names no one). The cut must close the class, not shrink it: 22 of 22
// both ways, and the lines a person did write, a companion's, an NPC's and
// an NPC's address to the hero stay.
import assert from "node:assert/strict";
import { stopWordsFor } from "../src/lib/language/language.ts";
import { pcLineCuts, secondPersonSpeech, unsaidPlayerLines } from "../src/lib/dm/pc-speech-logic.ts";
import * as logic from "../src/lib/dm/pc-speech-logic.ts";
import { withoutSentences } from "../src/lib/dm/claims-logic.ts";

const SERA = { id: "c-sera", name: "Sera" };
const sheets = [SERA, { id: "c-ogra", name: "Ogra" }];
const NPCS = ["Greta", "Liesel", "Tamsin", "Ellis"];
const stop = stopWordsFor("german");

// What r49 did in turn.ts, so the table shows what the fix changed.
function legacy(parts, spoken, playerWords) {
  const heroes = [SERA];
  const unsaid = unsaidPlayerLines([...spoken, ...secondPersonSpeech(parts, spoken, heroes, new Set([SERA.id]))], new Set([SERA.id]), playerWords, stop);
  return parts.map((part) => {
    let text = part;
    for (const entry of unsaid) {
      const found = pcLineCuts(text, entry.line, ["Sera"], ["Ogra"]);
      if (found) {
        text = `${text.slice(0, found.from)}${found.literal ?? withoutSentences(text.slice(found.from, found.to), found.pieces)}${text.slice(found.to)}`.replace(/[ \t]{2,}/g, " ").trim();
      }
    }
    return text;
  });
}

function current(parts, spoken, playerWords) {
  return logic.cutHeroLines(parts, { spoken, sheets, heroes: new Set([SERA.id]), seats: new Set([SERA.id]), npcs: NPCS, playerWords, stopWords: stop }).parts;
}

const said = (quote) => [{ line: quote, speaker: { kind: "pc", id: SERA.id, name: "Sera" } }];

// player line, the GM's text, the quote the reader would name, what must stay
const CASES = [
  ["Ich zähle mein Gold.", "Du öffnest den Beutel und lässt die Münzen durch die Finger gleiten. „Ich habe genug dabei“, sagst du zu Greta. Die Münzen klimpern leise.", "Ich habe genug dabei", /Münzen klimpern leise/],
  ["Rucksack durchsehen", "Du wühlst im Rucksack und tastest nach Proviant und Seil. „Ich habe genug dabei“, sagst du. Alles liegt ordentlich verpackt am Boden.", "Ich habe genug dabei", /ordentlich verpackt/],
  ["Ellis, halte Wache und sag mir, was du siehst.", "Ellis nimmt Haltung an und späht in die Dunkelheit. „Ich habe nichts Besonderes entdeckt“, sagst du. Der Wald bleibt still.", "Ich habe nichts Besonderes entdeckt", /Wald bleibt still/],
  ["Boden durchsuchen", "Du gehst in die Hocke und streichst über den Staub. „Ich habe nichts gefunden“, sagst du leise. Nur alte Blätter liegen im Gang.", "Ich habe nichts gefunden", /alte Blätter/],
  ["Karren schieben", "Du stemmst die Schulter gegen den Karren. Das Holz knarrt, dann rollt er zur Seite. „Ich habe den Karren zur Seite geschafft“, rufst du. Der Weg ist frei.", "Ich habe den Karren zur Seite geschafft", /Weg ist frei/],
  ["Stein anheben", "Du packst den Stein mit beiden Händen und ziehst. „Das ist zu schwer“, sagst du. Der Stein bleibt liegen.", "Das ist zu schwer", /Stein bleibt liegen/],
  ["Fackel anzünden", "Du greifst in den Rucksack. „Ich habe keine Fackeln“, sagst du. Es bleibt dunkel.", "Ich habe keine Fackeln", /Es bleibt dunkel/],
  ["Goblin ansehen", "Zwischen den Felsen regt sich etwas. „Da ist er!“ flüstert Sera. Der Goblin duckt sich.", "Da ist er!", /Goblin duckt sich/],
  ["Habseligkeiten durchsuchen", "Sera wühlt in ihren Habseligkeiten. „Schaut mal“, sagt sie und hält das Pergament hoch. Das Siegel ist gebrochen.", "Schaut mal", /Siegel ist gebrochen/],
  ["Tür abschließen", "Du drehst den Schlüssel im Schloss. „Hier sind wir sicher“, sagst du. Das Schloss rastet ein.", "Hier sind wir sicher", /Schloss rastet ein/],
  ["Ich zähle mein Gold", "Die Münzen klimpern in deiner Hand. „Ich habe 14 Goldstücke“, sagst du. Mehr ist es nicht.", "Ich habe 14 Goldstücke", /Mehr ist es nicht/],
  ["Rucksack durchsehen", "Sera öffnet den Rucksack und prüft den Proviant. „Ich habe alles Wichtige dabei“, sagt Sera zu Liesel. Liesel nickt zufrieden.", "Ich habe alles Wichtige dabei", /Liesel nickt zufrieden/],
  ["Boden durchsuchen", "Sera kniet sich hin. „Hier sind Spuren“, sagt Sera zu Tamsin. Der Staub ist aufgewühlt.", "Hier sind Spuren", /Staub ist aufgewühlt/],
  ["Fackel anzünden", "Sera tastet nach ihrer Fackel. „Ich habe keine Fackel… ich kann eine Kerze anzünden“, sagt Sera. Die Kerze flackert auf.", "Ich habe keine Fackel… ich kann eine Kerze anzünden", /Kerze flackert auf/],
  ["Habseligkeiten durchsuchen", "Sera schiebt die Hand tief in den Beutel. „Hier ist etwas“, sagt sie und hält die Münzen hoch. Es sind alte Silbermünzen.", "Hier ist etwas", /alte Silbermünzen/],
  ["Fackel anzünden", "Sera kramt im Rucksack und findet nur Seil. „Ich habe keine Fackeln bei mir“, sagt sie. Es bleibt dunkel.", "Ich habe keine Fackeln bei mir", /Es bleibt dunkel/],
  ["Geldbeutel zählen", "Sera schüttet die Münzen in die Handfläche und zählt. „Wir haben genug“, murmelt sie und verstaut den Beutel. Draußen wird es dunkel.", "Wir haben genug", /Draußen wird es dunkel/],
  ["Boden durchsuchen", "Sera sieht Spuren im Staub. „Ogra“, ruft Sera leise und winkt die Gefährtin heran, um ihr die Spuren zu zeigen. Ogra kommt näher.", "Ogra", /Spuren zu zeigen|Ogra kommt näher/],
  ["Karren schieben", "Sera stemmt sich gegen den Karren… „Er ist zu schwer“, stöhnt sie. Der Karren rührt sich nicht.", "Er ist zu schwer", /Karren rührt sich nicht/],
  ["Fackel anzünden", "Sera greift nach ihrem Feuerzeug und tastet im Dunkeln nach dem Docht, „Ogra, hast du eine Fackel für mich?“ Der Wind pfeift durch den Gang.", "Ogra, hast du eine Fackel für mich?", /Wind pfeift/],
  ["laufe zum Goblin, greife an, beende Zug", "„Ogra, ich brauche Hilfe. Er ist immer noch zu weit weg.“", "Ogra, ich brauche Hilfe. Er ist immer noch zu weit weg.", /^$/],
  ["Gold zählen", "Sera lässt die Münzen durch die Finger rieseln. „Wir haben 14 Goldstücke“, sagt sie. Die Münzen klimpern leise.", "Wir haben 14 Goldstücke", /Münzen klimpern leise/],
];

function caught(run, [player, text, quote, keeps], withClaims) {
  const [out] = run([text], withClaims ? said(quote) : [], [player]);
  const gone = !out.includes(`„${quote}`) && !/sagst du|sagt sie|sagt Sera|stöhnt sie|murmelt sie|flüstert Sera|ruft Sera|rufst du/.test(out);
  return gone && keeps.test(out.trim());
}

let before = 0;
let after = 0;
const rows = [];
for (const [at, entry] of CASES.entries()) {
  const row = { n: at + 1 };
  for (const withClaims of [true, false]) {
    let old = false;
    try {
      old = caught(legacy, entry, withClaims);
    } catch {
      old = false;
    }
    let now = false;
    try {
      now = caught(current, entry, withClaims);
    } catch (error) {
      now = false;
    }
    row[withClaims ? "claims" : "alone"] = { old, now };
  }
  rows.push(row);
}
const yes = (value) => (value ? "yes" : "no ");
console.log("case | r49 claims | r49 alone | r50 claims | r50 alone");
for (const row of rows) {
  console.log(`${String(row.n).padStart(4)} | ${yes(row.claims.old)}         | ${yes(row.alone.old)}       | ${yes(row.claims.now)}         | ${yes(row.alone.now)}`);
}
const count = (key, which) => rows.filter((row) => row[key][which]).length;
console.log(`r49: ${count("claims", "old")} of 22 caught with the reader's entry, ${count("alone", "old")} of 22 alone`);
console.log(`r50: ${count("claims", "now")} of 22 caught with the reader's entry, ${count("alone", "now")} of 22 alone`);
before = count("alone", "old");
after = Math.min(count("claims", "now"), count("alone", "now"));
assert.equal(count("claims", "now"), 22, `${22 - count("claims", "now")} turns still give the hero an unwritten line (with the reader's entry)`);
assert.equal(count("alone", "now"), 22, `${22 - count("alone", "now")} turns still give the hero an unwritten line (the deterministic path alone)`);
assert.ok(after >= before);

// Lines that must stay: each is run with and without a reader entry for the hero.
const KEEPS = [
  ["a person wrote it", 'Ich sage: "Wir müssen los."', "Der Wirt hebt den Kopf. „Wir müssen los“, sagst du. Die Tür knarrt.", "Wir müssen los", "Wir müssen los"],
  ["a person asked it", 'Ich frage den Händler: "Was kostet eine Fackel?"', "Du trittst an den Stand. „Was kostet eine Fackel?“, fragst du den Händler. „Zwei Silber“, sagt er.", "Was kostet eine Fackel?", "Was kostet eine Fackel?"],
  ["a person wrote it, told with a long tag", 'Sera sagt: "Ich bleibe bei den Verwundeten."', "„Ich bleibe bei den Verwundeten“, sagt sie und verbindet dem Mann den Arm.", "Ich bleibe bei den Verwundeten", "Ich bleibe bei den Verwundeten"],
  ["the hero's quote repeats the player's content words", "Ich frage die Wirtin nach Arbeit.", "Sera lehnt sich vor. „Habt Ihr Arbeit für mich?“, fragt sie.", "Habt Ihr Arbeit für mich?", "Habt Ihr Arbeit für mich"],
  ["a companion, by name", "Ich zähle mein Gold.", "Ogra späht in den Gang. „Ich habe nichts gesehen“, sagt Ogra. Der Gang bleibt still.", "Ich habe nichts gesehen", "Ich habe nichts gesehen"],
  ["a companion, as 'sie'", "Ich zähle mein Gold.", "Ogra späht in den Gang. „Ich habe nichts gesehen“, sagt sie. Der Gang bleibt still.", "Ich habe nichts gesehen", "Ich habe nichts gesehen"],
  ["a companion, as 'sie' with the hero named before her", "Ich zähle mein Gold.", "Sera zählt die Münzen. Ogra späht in den Gang. „Ich habe nichts gesehen“, murmelt sie und hebt die Hand.", "Ich habe nichts gesehen", "Ich habe nichts gesehen"],
  ["an NPC, as 'sie'", "Ich zähle mein Gold.", "Sera zählt die Münzen. Greta lächelt. „Das macht zwei Silber“, sagt sie und streckt die Hand aus.", "Das macht zwei Silber", "Das macht zwei Silber"],
  ["an NPC the story only describes, as 'sie'", "Ich zähle mein Gold.", "Sera zählt die Münzen. Die Händlerin beugt sich vor. „Zwei Silber“, sagt sie.", "Zwei Silber", "Zwei Silber"],
  ["an NPC addressing the hero", "Tür öffnen", "Du trittst ein. „Willkommen“, sagt Greta zu dir. Die Tür fällt zu.", "Willkommen", "Willkommen"],
  ["an NPC addressing the hero, as 'sie'", "Tür öffnen", "Sera tritt ein. Greta steht an der Theke. „Willkommen“, sagt sie zu dir.", "Willkommen", "Willkommen"],
];
for (const [what, player, text, quote, kept] of KEEPS) {
  for (const withClaims of [true, false]) {
    const [out] = current([text], withClaims ? said(quote) : [], [player]);
    // The companion's and NPC's lines are never the reader's hero lines in
    // truth, but a reader that mistook them for the hero's must not cost them.
    assert.ok(out.includes(kept), `${what} (${withClaims ? "with" : "without"} the reader's entry) was cut: ${out}`);
  }
}
console.log(`ok: ${KEEPS.length} lines kept`);
