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

// A player who only looked (r74 Zug 5, "Erst schauen wir uns um").
const looked = (language, text, names = BJARK) => heroDeedSentences([text], names, language, { gestures: false, looks: true });

// The look-only reading (r74 Zug 5, reviewed): what the hero sees, recognizes,
// counts, where he stands and any verb the list of clear deeds does not know
// stays; only a clear deed (or a search of a container or a body) beyond the
// look is the hero's. Gaps left on purpose: a deed whose subject does not open
// the sentence ("Vorsichtig öffnet Bjark die Truhe"), one in a subordinate
// clause ("während er die Taschen durchwühlt"), a pronoun sentence with no
// look before it, Italian "dà un calcio".
const STAY = {
  german: ["Bjark schaut zur Tür.", "Bjark betrachtet das Loch.", "Bjark sieht die Tür.", "Ihr steht in einer Halle.", "Bjark zählt drei Wachen.", "Bjark bemerkt einen Schlüssel.", "Bjark schaut sich in der Halle um.", "Bjark erkennt drei Wachen am Tor.", "Du erkennst eingeritzte Runen an der Wand.", "Bjark lässt den Blick durch die Halle schweifen.", "Bjark erblickt eine Truhe in der Ecke.", "Bjark späht durch das Gitter.", "Bjark und Kael schauen sich in der Halle um.", "Ihr blickt euch in der Halle um.", "Ihr schaut euch um und erkennt zwei Türen.", "Ihr seht eine Tür, die alt und verwittert aussieht.", "Bjark sieht eine Truhe, die verstaubt und verschlossen in der Ecke steht.", "Ihr findet euch in einer Halle wieder.", "Bjark dreht den Kopf zur Tür.", "Bjark bleibt stehen und schaut sich um.", "Bjark steht auf der Schwelle der Halle.", "Ihr steht auf einer Galerie über der Halle.", "Bjark wirft einen kurzen, prüfenden Blick in die Kammer.", "Bjark sieht sich um.", "Bjark schaut genau hin und entdeckt Kratzspuren.", "Bjark nickt."],
  english: ["Bjark looks around the hall.", "You see four guards by the gate.", "You see an altar and four guards by the gate.", "You see old and rusted chains on the wall.", "Bjark sees a table and broken chairs by the wall.", "You scan the room.", "Bjark scans the hall.", "Bjark peers into the dark.", "You observe the hall.", "You survey the hall.", "You make out a door in the gloom.", "You find yourself in a tall hall.", "You carefully look around the hall.", "Bjark's eyes wander over the hall.", "You recognize the crest on the shield.", "Bjark and Kael look around the hall."],
  french: ["Bjark regarde autour de lui.", "Vous vous trouvez dans une haute salle.", "Tu te trouves dans une haute salle.", "Vous voyez une table et deux chaises près du mur.", "Tu aperçois une porte au fond.", "Bjark aperçoit une porte au fond.", "Bjark distingue une porte dans l'ombre.", "Bjark scrute la salle.", "Tu jettes un coup d'œil dans la salle.", "Bjark balaie la salle du regard.", "Tu regardes la porte, lourde et noire de suie."],
  spanish: ["Bjark mira a su alrededor.", "Te encuentras en una sala alta.", "Bjark se encuentra en una sala alta.", "Ves una mesa y dos sillas junto al muro.", "Bjark ve una mesa y dos sillas junto al muro.", "Bjark echa un vistazo a la sala.", "Bjark distingue una puerta al fondo.", "Bjark reconoce el escudo."],
  italian: ["Bjark si guarda intorno.", "Ti guardi intorno.", "Vi guardate intorno nella sala.", "Bjark si trova in una sala alta.", "Bjark vede un tavolo e due sedie vicino al muro.", "Bjark scorge una porta in fondo.", "Bjark dà un'occhiata alla sala.", "Bjark osserva la sala."],
  portuguese: ["Bjark olha em volta.", "Bjark vê uma mesa e duas cadeiras junto à parede.", "Você olha ao redor.", "Você está em um salão alto."],
  russian: ["Бьярк осматривается в зале.", "Бьярк оглядывается вокруг.", "Ты оглядываешься.", "Вы видите стол и два стула у стены.", "Бьярк смотрит на дверь."],
  dutch: ["Bjark kijkt om zich heen.", "Jullie staan in een hoge hal.", "Bjark ziet een tafel en twee stoelen bij de muur."],
};
const DEEDS_BEYOND = {
  german: ["Bjark durchwühlt die Taschen.", "Bjark nimmt den Ring.", "Bjark öffnet die Truhe.", "Bjark tritt näher und hebt den Stein auf.", "Bjark geht zur Tür.", "Bjark untersucht die Taschen der Wachen.", "Bjark untersucht die Leichen und findet einen Schlüssel.", "Bjark untersucht die Leichen, öffnet die Taschen und nimmt den Ring.", "Bjark untersucht die Leichen, nimmt den Ring.", "Bjark schaut sich um, geht zur Truhe und öffnet sie.", "Bjark schaut sich um und hebt den Stein auf.", "Bjark schaut sich um und Kael wartet, dann nimmt er den Ring.", "Bjark entdeckt einen Ring und steckt ihn ein.", "Bjark entdeckt in der Tasche des Wächters einen Schlüssel.", "Ihr schaut euch um und ihr nehmt den Ring.", "Bjark wirft einen Blick in die Kammer und nimmt den Ring.", "Bjark wirft den Stein, den Blick gesenkt.", "Bjark schaut sich um. Er nimmt den Ring.", "Bjark steht schnell auf.", "Bjark untersucht die Truhe mit den Händen.", "Bjark ist zur Truhe gegangen.", "Ihr seid an die Truhe getreten."],
  english: ["Bjark takes a look around and grabs the ring.", "Bjark examines the pockets of the guards.", "You stand up and take the ring.", "Bjark looks around, then opens the chest.", "You spot a ring and pocket it."],
  french: ["Bjark prend l'anneau.", "Bjark examine les poches des gardes.", "Bjark jette un coup d'œil et prend l'anneau.", "Bjark est entré dans la salle."],
  spanish: ["Bjark encuentra un anillo en el bolsillo del guardia.", "Bjark da un paso y coge el anillo.", "Bjark mira alrededor y coge el anillo."],
  italian: ["Bjark trova l'anello nella tasca.", "Bjark guarda la sala e prende l'anello."],
};
for (const [language, texts] of Object.entries(STAY)) {
  const names = language === "russian" ? [{ name: "Бьярк" }] : BJARK;
  for (const text of texts) {
    assert.deepEqual(looked(language, text, names), [], `${language}: stays when only looked: ${text}`);
  }
}
for (const [language, texts] of Object.entries(DEEDS_BEYOND)) {
  for (const text of texts) {
    assert.equal(looked(language, text).length, 1, `${language}: a clear deed beyond the look: ${text}`);
  }
}
assert.deepEqual(looked("german", "Bjark schaut sich um. Er nimmt den Ring."), ["Er nimmt den Ring."], "a pronoun sentence after a spared look counts when its verb is a deed");
assert.deepEqual(looked("german", "Bjark schaut sich um. Er sieht die Wachen."), []);
assert.deepEqual(looked("german", "Kael durchsucht die Taschen. Bjark nickt."), [], "a companion's deed is never the hero's");
for (const text of ["Bjark schaut " + "und ".repeat(50000), "Bjark schaut " + "und wort ".repeat(50000), "Bjark schaut sich um. ".repeat(5000)]) {
  const started = performance.now();
  looked("german", text);
  assert.ok(performance.now() - started < 1000, "a long sentence is read in linear time");
}
// Without the option nothing changes: a look around is the hero's deed.
assert.equal(cut("german", "Bjark schaut sich in der Halle um.").length, 1);

console.log("test-hero-deed-sentences: ok");
