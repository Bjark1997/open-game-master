// The backstop for a turn whose players only talked (r62): whatever the claims
// reader labeled, a sentence of the narration whose grammatical subject is the
// player's hero (their name, or the second person of the table's language) and
// that goes on to say anything is the hero's deed, and no player wrote it. The
// shape is the same in every language: no verb list, only who opens the
// sentence. Companions' and NPCs' sentences, scene descriptions, anything
// inside a quotation, a question and an offer ("du könntest ...") stay.
import assert from "node:assert/strict";
import { heroDeedSentences } from "../src/lib/dm/pc-speech-logic.ts";

const BJARK = [{ name: "Bjark" }];
const cut = (language, text, heroes = BJARK) => heroDeedSentences([text], heroes, language);

const DEEDS = [
  ["german", "Bjark knickt in die Knie und findet den Ring in der Tasche des Wächters. Kael grinst."],
  ["german", "Ihr bewegt euch leise hinter eine Ladewand. Kael atmet aus."],
  ["german", "Du greifst nach dem Ring. Kael wartet."],
  ["german", "Bjark schwingt sein Langschwert gegen eine der Verbindungen. Funken fliegen."],
  ["english", "Bjark kneels and finds the ring in the guard's pocket. Kael grins."],
  ["english", "You slip behind the crates. Kael exhales."],
  ["french", "Bjark s'agenouille et trouve l'anneau dans la poche du garde. Kael sourit."],
  ["french", "Tu te glisses derrière les caisses. Kael soupire."],
  ["french", "Vous avancez vers la porte. Kael sourit."],
  ["spanish", "Bjark se arrodilla y encuentra el anillo en el bolsillo del guardia. Kael sonríe."],
  ["spanish", "Te agachas detrás de las cajas. Kael suspira."],
  ["italian", "Bjark si inginocchia e trova l'anello nella tasca della guardia. Kael sorride."],
  ["italian", "Ti nascondi dietro le casse. Kael sospira."],
  ["russian", "Бьярк опускается на колени и находит кольцо в кармане стражника. Каэл ухмыляется."],
  ["russian", "Ты прячешься за ящиками. Каэл выдыхает."],
];
for (const [language, text] of DEEDS) {
  const names = language === "russian" ? [{ name: "Бьярк" }] : BJARK;
  const found = cut(language, text, names);
  assert.equal(found.length, 1, `${language}: ${text} -> ${JSON.stringify(found)}`);
  assert.ok(text.startsWith(found[0]), `${language}: the first sentence is the deed: ${found[0]}`);
}

const STAYS = [
  // A companion's own deed and a scene description.
  ["german", "Kael schleicht an den Wachen vorbei und tastet nach dem Schlüsselbund. Die Wachen lehnen müde an der Mauer."],
  // A companion speaks to the hero; the hero is only addressed or told of.
  ["german", "„Bjark, die lassen uns nie nah genug ran“, brummt Kael. Er sieht zu den Wachen."],
  ["german", "Kael sieht zu den Wachen. „Wir könnten warten, bis Bjark schleicht, aber das dauert.“ Was tust du?"],
  // The question that ends the turn, and a vocative.
  ["german", "Kael zuckt mit den Schultern. Was meinst du, Bjark? Bjark, was tust du?"],
  // An offer or a possibility is no deed.
  ["german", "Du könntest die Wachen ablenken, sagt Kael. Du könntest auch warten."],
  ["english", "You could slip behind the crates, or you could wait. Kael shrugs."],
  ["french", "Tu pourrais te glisser derrière les caisses. Kael hausse les épaules."],
  ["spanish", "Podrías agacharte detrás de las cajas. Kael se encoge de hombros."],
  ["italian", "Potresti nasconderti dietro le casse. Kael scrolla le spalle."],
  ["russian", "Ты мог бы спрятаться за ящиками. Каэл пожимает плечами."],
  // A possessive that opens like the second person, and a possessive of the name.
  ["german", "Ihr Schwert liegt schwer an der Hüfte. Bjarks Atem geht ruhig."],
  // A quotation across sentences does not hand its middle to the hero.
  ["german", "„Die Wachen sind müde. Bjark soll schleichen“, sagt Kael. Er wartet."],
];
for (const [language, text] of STAYS) {
  const names = language === "russian" ? [{ name: "Бьярк" }] : BJARK;
  assert.deepEqual(cut(language, text, names), [], `${language}: ${text}`);
}

assert.deepEqual(cut("german", "Bjark Eisenfaust tritt vor und hebt die Hand.", [{ name: "Bjark Eisenfaust" }]).length, 1, "a full name opens the sentence too");
assert.equal(cut("german", "Eisenfaust tritt vor.", [{ name: "Bjark Eisenfaust" }]).length, 0, "only the name or its first word, not any part");
assert.equal(cut("german", "Kael nickt. Bjark nickt zurück.", [{ name: "Bjark" }, { name: "Mira" }]).length, 1);
assert.equal(cut("german", "Bjark reißt eine Fackel von der Wand. Er schleudert sie auf die Kisten. Kael schweigt.").length, 2, "the pronoun that goes on with the deed goes with it");
assert.equal(cut("german", "Kael schweigt. Er sieht zu den Wachen. Was tust du?").length, 0, "a pronoun after a companion's sentence is the companion's");
assert.equal(cut("english", "Bjark steps in. He draws the blade. Kael frowns. She is not sure.").length, 2, "a pronoun is only taken straight after a cut sentence");
// What the hero perceives is the GM's voice, never a deed (review of r63): the
// second person or the name with a verb of seeing, hearing, feeling, smelling
// or noticing. A gesture (a nod, a smile) is still the hero's, cut at the
// turn's end, but asks no retelling of its own ({ gestures: false }).
for (const [language, text] of [
  ["german", "Ihr hört Schritte hinter der Tür."],
  ["german", "Bjark spürt die Kälte."],
  ["german", "Du siehst, wie Kael grinst."],
  ["english", "You hear footsteps."],
  ["english", "You notice a glint."],
  ["french", "Vous entendez des pas."],
  ["spanish", "Oyes pasos. Te fijas en un brillo."],
  ["italian", "Senti dei passi. Bjark nota un bagliore."],
  ["russian", "Ты слышишь шаги."],
]) {
  const names = language === "russian" ? [{ name: "Бьярк" }] : BJARK;
  assert.deepEqual(cut(language, text, names), [], `${language}: ${text}`);
}
// A find is no mere perception, a second deed joined to the look is the
// hero's, and so is looking around (second review of r63).
for (const [language, text] of [
  ["german", "Du entdeckst eine Falltür unter dem Teppich."],
  ["german", "Ihr entdeckt in den Taschen der Wachen einen Schlüssel."],
  ["german", "Bjark sieht sich im Raum um."],
  ["german", "Du siehst dich um."],
  ["english", "You spot a key in the guard's pocket."],
  ["english", "You feel along the wall and find a lever."],
  ["spanish", "Tú observas el mecanismo y lo desarmas."],
  ["french", "Tu aperçois une clé dans la poche du garde."],
  ["italian", "Tu scorgi una chiave nella tasca della guardia."],
  ["german", "Du hörst Schritte und ziehst dein Schwert."],
  ["english", "Bjark hears footsteps and draws his blade."],
  ["french", "Vous entendez des pas et tirez votre épée."],
  ["spanish", "Tú oyes pasos y lo sigues hasta la puerta."],
  ["russian", "Вы слышите шаги и достаёте меч."],
  ["russian", "Ты слышишь шаги и оборачиваешься к двери."],
]) {
  const names = language === "russian" ? [{ name: "Бьярк" }] : BJARK;
  assert.equal(cut(language, text, names).length, 1, `${language}: a find or a deed: ${text}`);
  assert.equal(heroDeedSentences([text], names, language, { gestures: false }).length, 1, `${language}: a find or a deed asks a retelling: ${text}`);
}
// A list of things heard or seen, a second subject after the joining word,
// and a reflexive that is no look around stay the GM's voice (third review of
// r63): only a verb carried on by the hero after "and" or "then", or a look
// around (um/around/autour ...), makes the perception a deed.
for (const [language, text] of [
  ["german", "Ihr hört Schritte und Stimmen."],
  ["english", "You hear footsteps and voices."],
  ["english", "You see a door and a torch."],
  ["french", "Vous entendez des pas et des voix."],
  ["russian", "Ты слышишь шаги и голоса."],
  ["german", "Bjark hört ein Knarren, dann Stille."],
  ["english", "You hear footsteps, then silence."],
  ["german", "Ihr hört Schritte und Kael zieht sein Schwert."],
  ["german", "Du fühlst dich beobachtet."],
  ["english", "You feel yourself being watched."],
  ["german", "Ihr seht euch einer Wache gegenüber."],
  ["german", "Ihr seht euch an."],
]) {
  const names = language === "russian" ? [{ name: "Бьярк" }] : BJARK;
  assert.deepEqual(cut(language, text, names), [], `${language}: no deed: ${text}`);
  assert.deepEqual(heroDeedSentences([text], names, language, { gestures: false }), [], `${language}: no deed, no retelling: ${text}`);
}
for (const [language, text] of [
  ["german", "Bjark nickt langsam."],
  ["english", "Bjark nods."],
  ["french", "Bjark hoche la tête."],
  ["spanish", "Bjark asiente."],
  ["italian", "Bjark annuisce."],
  ["russian", "Бьярк кивает."],
]) {
  const names = language === "russian" ? [{ name: "Бьярк" }] : BJARK;
  assert.equal(cut(language, text, names).length, 1, `${language}: a gesture is cut at the end: ${text}`);
  assert.deepEqual(heroDeedSentences([text], names, language, { gestures: false }), [], `${language}: a gesture asks no retelling: ${text}`);
}

// A player who only looked (r74 Zug 5, "Erst schauen wir uns um"): what the
// hero sees, counts, examines or where he stands is the look itself; what he
// does beyond it (searching, taking, opening, moving a thing) is a deed, and a
// second verb joined to a look is one too. Only with { looks: true }.
const looked = (language, text, names = BJARK) => heroDeedSentences([text], names, language, { gestures: false, looks: true });
for (const [language, text] of [
  ["german", "Bjark schaut sich in der Halle um."],
  ["german", "Bjark betrachtet das Loch in der Wand."],
  ["german", "Ihr steht in einer hohen Halle."],
  ["german", "Bjark zählt vier Tote am Tor."],
  ["german", "Bjark entdeckt eine Falltür unter dem Teppich."],
  ["german", "Bjark wirft einen Blick in die Kammer."],
  ["german", "Bjark sieht sich um und sieht zwei Wachen."],
  ["english", "Bjark looks around the hall."],
  ["english", "You stand in a tall hall."],
  ["english", "Bjark takes a look at the hole in the wall."],
  ["french", "Bjark regarde autour de lui."],
  ["french", "Vous êtes dans une haute salle."],
  ["spanish", "Bjark observa la sala."],
  ["italian", "Bjark guarda la stanza."],
  ["russian", "Бьярк осматривает зал."],
]) {
  const names = language === "russian" ? [{ name: "Бьярк" }] : BJARK;
  assert.deepEqual(looked(language, text, names), [], `${language}: a look is no deed when only looked: ${text}`);
}
for (const [language, text] of [
  ["german", "Bjark knickt vor den Toten hin und durchwühlt die Taschen der Wachen."],
  ["german", "Bjark schaut sich um und nimmt den Ring."],
  ["german", "Bjark öffnet die Truhe."],
  ["german", "Bjark steht auf und tritt an die Truhe."],
  ["german", "Bjark schiebt die Kiste beiseite."],
  ["english", "Bjark looks around and takes the ring."],
  ["english", "Bjark rifles through the guards' pockets."],
  ["french", "Bjark regarde autour de lui et prend l'anneau."],
  ["french", "Bjark fouille les poches des gardes."],
  ["spanish", "Bjark registra los bolsillos de los guardias."],
]) {
  assert.equal(looked(language, text).length, 1, `${language}: a deed beyond the look stays a deed: ${text}`);
}
// Without the option nothing changes: a look around is the hero's deed.
assert.equal(cut("german", "Bjark schaut sich in der Halle um.").length, 1);

console.log("test-hero-deed-sentences: ok");
