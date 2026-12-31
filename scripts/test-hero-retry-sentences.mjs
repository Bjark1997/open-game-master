// Jan's rule (goal 0): the hero never acts unasked. After a deed the player
// declared, the story tells that deed and what came of it, nothing more. A
// second try of the hero's own ("Bjark versucht es erneut") after a result, or
// an escalation after a failed deed ("Bjark versucht, sie aufzubrechen"), is a
// new deed no player wrote: the server finds it by shape (the hero is the
// subject, and the sentence is an attempt that follows the first deed or says
// "again"), in the same way as the deeds of a turn of talk. The declared deed
// itself, its result, the companions and what is only offered stay.
import assert from "node:assert/strict";
import { heroRetrySentences } from "../src/lib/dm/pc-speech-logic.ts";

const BJARK = [{ name: "Bjark" }];
// The send-back reads with escalations; the cut only the "again" ones.
const found = (language, text, said = ["Ich tue etwas."]) => heroRetrySentences([text], BJARK, language, said, { escalation: true });
const cutOf = (language, text, said = ["Ich tue etwas."]) => heroRetrySentences([text], BJARK, language, said);

// r65c turn 51: told as written there.
const T51 = [
  "Der schwere Steinriegel rutscht Bjarks Griff, als er ihn gegen die innere Kante stemmt. Statt sich festzuklemmen, gleitet die massive Platte zurück und prallt gegen die Wand.",
  "Kael: \"Was zum Teufel war das?\"",
  "Bjark versucht es erneut, aber der Stein gibt nicht nach. Er ist zu schwer, und die Öffnung zu unregelmäßig. Die Tür bleibt offen.",
  "Was tut ihr?",
].join("\n\n");
// r65c turn 55.
const T55 = [
  "Bjark greift nach dem eisernen Deckel der Truhe. Die schwarzen Adern pulsieren schneller, als er die Beschläge berührt.",
  "Die Truhe ist verschlossen. Bjark versucht, sie mit seinen Händen aufzubrechen, aber das Schloss hält stand. Er könnte es mit seinen Schmiedewerkzeugen versuchen.",
  "Kael bleibt einen Schritt zurück. \"Pass auf\", warnt er leise.",
  "Was tut ihr?",
].join("\n\n");

assert.deepEqual(found("german", T51, ["Ich schiebe den Riegel hinter uns vor die Tür."]), ["Bjark versucht es erneut, aber der Stein gibt nicht nach."]);
assert.deepEqual(found("german", T55, ["Ich öffne die Truhe."]), ["Bjark versucht, sie mit seinen Händen aufzubrechen, aber das Schloss hält stand."]);

// What stays: r65c turns 1 and 18, the declared deed and its result.
assert.deepEqual(
  found(
    "german",
    "Das schwache Licht lässt die Details in Schatten versinken. Bjark tastet die bröckelnde Steinplatte ab, aber sein Blick findet nichts.\n\nBjark wischt sich den Schweiß von der Stirn.\n\nKael seufzt leise.",
    ["Ich sehe mich auf der Plattform um."],
  ),
  [],
);
assert.deepEqual(found("german", "Die Holztür knarrt leise, als Bjark sie vorsichtig zur Seite schiebt. Bevor er das Innere betritt, lauscht er.", ["Ich gehe zur nächsten Tür und öffne sie vorsichtig."]), []);
// The declared try itself, as the first thing the hero does.
assert.deepEqual(found("german", "Bjark versucht die Tür aufzudrücken. Das Holz klemmt.", ["Ich öffne die Tür."]), []);
// A try as a first and only deed after a first sentence of the scene.
assert.deepEqual(found("german", "Der Gang ist dunkel. Bjark versucht das Schloss zu knacken. Es klickt nicht.", ["Ich knacke das Schloss."]), []);
// An offer is the GM giving the choice back, which is what is asked.
assert.deepEqual(found("german", "Bjark greift nach dem Deckel. Er könnte es erneut versuchen. Was tut ihr?", ["Ich öffne die Truhe."]), []);
assert.deepEqual(found("german", "Bjark zieht am Hebel. Du könntest es noch einmal versuchen.", ["Ich ziehe am Hebel."]), []);
// A companion or another person trying again is theirs.
assert.deepEqual(found("german", "Bjark zieht am Hebel. Kael versucht es erneut, aber der Hebel klemmt.", ["Ich ziehe am Hebel."]), []);
// A quotation is never cut.
assert.deepEqual(found("german", "Bjark zieht am Hebel. Kael murmelt: \"Bjark versucht es erneut.\"", ["Ich ziehe am Hebel."]), []);
// The player asked for the second try: it is the declared deed.
assert.deepEqual(found("german", "Bjark versucht es erneut, und der Hebel gibt nach.", ["Ich versuche es noch einmal."]), []);
// Perception of the second kind is no try.
assert.deepEqual(found("german", "Bjark zieht am Hebel. Bjark hört ein dumpfes Knacken.", ["Ich ziehe am Hebel."]), []);

// The same shape in other languages.
assert.equal(found("english", "Bjark pulls the lever. The stone does not move. Bjark tries again, but the lever holds.", ["I pull the lever."]).length, 1);
assert.equal(found("english", "Bjark pulls the lever. The stone does not move. You try to break it with your bare hands.", ["I pull the lever."]).length, 1);
assert.equal(found("english", "Bjark tries to pull the lever. It holds.", ["I pull the lever."]).length, 0);
assert.equal(found("french", "Bjark tire le levier. Rien ne bouge. Bjark essaie de nouveau, mais le levier résiste.", ["Je tire le levier."]).length, 1);
assert.equal(found("spanish", "Bjark tira de la palanca. Nada se mueve. Bjark lo intenta de nuevo, pero la palanca resiste.", ["Tiro de la palanca."]).length, 1);
assert.equal(found("italian", "Bjark tira la leva. Niente si muove. Bjark prova di nuovo, ma la leva resiste.", ["Tiro la leva."]).length, 1);
assert.equal(found("german", "Du ziehst am Hebel. Nichts rührt sich. Du versuchst es erneut, doch der Hebel hält.", ["Ich ziehe am Hebel."]).length, 1);

// ---- review of 366de9066 --------------------------------------------------
const MIRA = [{ name: "Bjark" }, { name: "Mira" }];
const two = (text) => heroRetrySentences([text], MIRA, "german", ["Wir ziehen."], { escalation: true });
// A repeat as the first thing told is the declared deed's own result.
assert.deepEqual(found("german", "Bjark zieht erneut am Hebel und er gibt nach.", ["Ich ziehe am Hebel."]), []);
assert.deepEqual(found("german", "Bjark versucht es erneut und der Hebel gibt nach.", ["Ich ziehe am Hebel."]), []);
// "again" with no try is no retry; a combat blow is left to the caller.
assert.deepEqual(found("english", "Bjark pulls the lever. The stone moves. Bjark pulls again.", ["I pull."]), []);
assert.deepEqual(found("german", "Bjark schlägt zu. Der Goblin taumelt. Bjark greift erneut an und verfehlt.", ["Ich greife an."]), []);
// A gesture before, and a run-up that belongs to the one deed.
assert.deepEqual(found("german", "Bjark nickt. Bjark versucht die Tür aufzudrücken. Das Holz klemmt.", ["Ich öffne die Tür."]), []);
assert.deepEqual(found("german", "Bjark tritt an die Truhe. Er versucht, sie zu öffnen, doch das Schloss hält.", ["Ich öffne die Truhe."]), []);
// Each hero is counted alone.
assert.deepEqual(two("Bjark zieht am Hebel. Mira versucht, die Tür aufzudrücken."), []);
assert.deepEqual(two("Bjark zieht den Hebel. Die Truhe klemmt. Mira versucht, sie zu öffnen."), []);
assert.deepEqual(two("Bjark zieht den Hebel. Die Truhe klemmt. Bjark versucht, sie aufzubrechen."), ["Bjark versucht, sie aufzubrechen."]);
// The result of a roll between two parts of the telling is a new beginning.
assert.deepEqual(heroRetrySentences(["Bjark packt die Truhe.", "Die Truhe ist verschlossen. Bjark versucht, sie aufzubrechen."], BJARK, "german", ["Ich öffne die Truhe."]), []);
// The player's own words ask for it: "noch mal" apart, "wieder".
assert.deepEqual(found("german", "Bjark zieht am Hebel. Es klemmt. Bjark versucht es erneut.", ["Ich ziehe noch mal am Hebel."]), []);
assert.deepEqual(found("german", "Bjark zieht am Hebel. Es klemmt. Bjark versucht es erneut.", ["Ich probiere es wieder."]), []);
// Only the verb right after the subject counts, and ambiguous verbs need their preposition.
assert.deepEqual(found("german", "Bjark zieht am Hebel. Nichts rührt sich. Bjark zieht am Seil und versucht dabei, die Balance zu halten.", ["Ich ziehe."]), []);
assert.deepEqual(found("german", "Bjark sagt, dass er es erneut versucht. Es klemmt. Bjark zieht.", ["Ich ziehe."]), []);
assert.deepEqual(found("french", "Bjark tire le levier. Rien ne bouge. Bjark tente le levier du coin.", ["Je tire."]), []);
assert.deepEqual(found("italian", "Bjark tira la leva. Niente si muove. Bjark prova la leva accanto.", ["Tiro."]), []);
assert.deepEqual(found("spanish", "Bjark tira de la palanca. Nada se mueve. Bjark trata la herida de Kael.", ["Tiro."]), []);
assert.equal(found("spanish", "Bjark tira de la palanca. Nada se mueve. Bjark trata de abrirla de nuevo.", ["Tiro."]).length, 1);
assert.equal(found("french", "Bjark tire le levier. Rien ne bouge. Bjark tente de le tirer à nouveau.", ["Je tire."]).length, 1);

console.log("test-hero-retry-sentences: review ok");

// ---- second review ---------------------------------------------------------
// The declared deed and its result are never an escalation: the try shares a
// stem with what the player said, and an escalation is never cut anyway.
assert.deepEqual(found("german", "Bjark kniet sich vor die Truhe. Das Schloss ist alt und rostig. Bjark versucht, es zu knacken, aber der Dietrich bricht ab.", ["Ich knacke das Schloss der Truhe."]), []);
assert.deepEqual(found("german", "Bjark zieht am Hebel. Ein Klicken ertönt. Bjark versucht, die Tür zu öffnen, doch sie klemmt.", ["Ich ziehe am Hebel und öffne dann die Tür."]), []);
assert.deepEqual(found("german", "Bjark zieht am Hebel. Er hört nichts. Bjark versucht, die Tür zu öffnen, doch sie klemmt.", ["Ich ziehe am Hebel und öffne dann die Tür."]), []);
assert.deepEqual(found("german", "Bjark zieht am Hebel. Kael murmelt: \"Na los.\" Bjark versucht, die Tür zu öffnen, doch sie klemmt.", ["Ich ziehe am Hebel und öffne dann die Tür."]), []);
assert.deepEqual(found("english", "Bjark kneels by the chest. The lock is old. Bjark tries to pick it, but the pick snaps.", ["I pick the lock."]), []);
// Zug 55 is still sent back (escalation), and never cut.
assert.equal(found("german", T55, ["Ich öffne die Truhe."]).length, 1);
assert.deepEqual(cutOf("german", T55, ["Ich öffne die Truhe."]), []);
// A bare name before is no deed told; a genitive and a deed are.
assert.deepEqual(found("german", "Kael nickt Bjark zu. Bjark versucht es erneut, und der Hebel gibt nach.", ["Ich ziehe am Hebel."]), []);
assert.deepEqual(cutOf("german", T51, ["Ich schiebe den Riegel vor."]), ["Bjark versucht es erneut, aber der Stein gibt nicht nach."]);

console.log("test-hero-retry-sentences: second review ok");

// ---- third review ----------------------------------------------------------
const AGAIN = "Bjark zieht am Hebel. Es klemmt. Bjark versucht es erneut, und diesmal gibt der Hebel nach.";
for (const said of ["Ich versuche es nochmals.", "Ich mache einen zweiten Versuch am Hebel.", "Noch ein Versuch am Hebel!", "Ich wiederhole das.", "Ich rüttle am Hebel, bis er nachgibt.", "Ich ziehe immer wieder.", "I keep trying the lever.", "One more try at the lever.", "I pull until it moves.", "I try the lever again."]) {
  assert.deepEqual(found("german", AGAIN, [said]), [], said);
  assert.deepEqual(cutOf("german", AGAIN, [said]), [], said);
}
assert.equal(cutOf("german", AGAIN, ["Ich ziehe am Hebel."]).length, 1);
// English at a German table: the try stem is read in English too.
assert.deepEqual(found("german", "Bjark kniet vor der Truhe. Das Schloss ist alt. Bjark versucht, es zu picken.", ["I try to pick the lock of the chest with my tools."]), []);
// A full name is one subject.
assert.deepEqual(heroRetrySentences(["Bjark Eisenfaust zieht am Hebel. Es klemmt. Bjark Eisenfaust versucht es erneut, aber er klemmt."], [{ name: "Bjark Eisenfaust" }], "german", ["Ich ziehe."]), ["Bjark Eisenfaust versucht es erneut, aber er klemmt."]);

console.log("test-hero-retry-sentences: third review ok");
