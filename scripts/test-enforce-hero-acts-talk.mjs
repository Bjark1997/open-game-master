// The players only proposed, and the tool gate refused the hero's deed, but
// the narration told the deed anyway (r59 Lauf 5, 5 of 48 turns): "wir könnten
// schauen ob die Wachen einen Schlüssel haben" -> "Bjark knickt in die Knie ...
// findet den Ring"; "ring in den mechanismus?" -> "Bjark greift nach dem Ring
// ... Klick"; "verstecken, was hältst du?" -> "Ihr bewegt euch leise hinter eine
// Ladewand"; "lass uns alles anzünden" -> "Bjark reißt eine Fackel ...
// schleudert sie"; a fight told with no tool after a suggestion to talk.
// The claims reader's hero_acts kind (asked only of a turn whose one reading of
// the players' lines found no deed) sends the narrator back once, in every
// language, to tell it without the deed. Companions' own deeds, a declared
// deed and a plain description stand; a retelling that keeps the deed is cut.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, call, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-hero-acts-talk");
const world = await openWorld({ gameSettings: { tableLanguage: "german", ttsEnabled: false, narrationGuard: true } });
const model = await fakeModel();
model.pointAt(world);
const ai = await aiEngine(world);
const { updateGameSettings } = await import("../src/lib/db/campaigns.ts");
const { spokenLine } = await import("../src/lib/dm/speech.ts");
const { talkedOnlyPrompt } = await import("../src/lib/dm/engine-boundary.ts");
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
const joined = await world.invoke("add_companion", { name: "Kael", class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
assert.equal(joined.ok, true, joined.error);
const kael = world.sheets?.().find?.((sheet) => sheet.name === "Kael") ?? null;
const { listSheets } = await import("../src/lib/db/sheets.ts").then((m) => ({ listSheets: m.listSheetsForCampaign ?? m.listSheets }));
const companion = (listSheets?.(world.campaignId) ?? []).find((sheet) => sheet.name === "Kael") ?? kael;
assert.ok(companion, "Kael is on the party");

const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: true, asks: false };
const DO = { ...TALK, acts: true, speaks: false };

// Per language: what the player proposes, the telling that does the deed for
// the hero (its first sentence is the quote), and the telling that answers.
const CASES = {
  german: { line: "wir könnten schauen ob die Wachen einen Schlüssel haben, was meinst du?", deed: "Bjark knickt in die Knie und findet den Ring in der Tasche des Wächters", more: "Kael grinst.", retold: "Kael sieht zu den Wachen. \"Die lassen uns nie nah genug ran\", brummt er. \"Was meinst du, Bjark?\"" },
  french: { line: "on pourrait voir si les gardes ont une clé, qu'en penses-tu ?", deed: "Bjark s'agenouille et trouve l'anneau dans la poche du garde", more: "Kael sourit.", retold: "Kael observe les gardes. \"Ils ne nous laisseront jamais approcher\", grogne-t-il. \"Qu'en dis-tu, Bjark ?\"" },
  spanish: { line: "podríamos ver si los guardias tienen una llave, ¿qué opinas?", deed: "Bjark se arrodilla y encuentra el anillo en el bolsillo del guardia", more: "Kael sonríe.", retold: "Kael mira a los guardias. \"Nunca nos dejarán acercarnos\", gruñe. \"¿Qué dices, Bjark?\"" },
  italian: { line: "potremmo vedere se le guardie hanno una chiave, che ne pensi?", deed: "Bjark si inginocchia e trova l'anello nella tasca della guardia", more: "Kael sorride.", retold: "Kael osserva le guardie. \"Non ci lasceranno mai avvicinare\", borbotta. \"Tu che dici, Bjark?\"" },
  russian: { line: "мы могли бы проверить, нет ли у стражи ключа, что скажешь?", deed: "Бьярк опускается на колени и находит кольцо в кармане стражника", more: "Каэл ухмыляется.", retold: "Каэл смотрит на стражу. \"Нас к ним близко не подпустят\", ворчит он. \"Что скажешь, Бьярк?\"" },
  english: { line: "we could see whether the guards have a key, what do you think?", deed: "Bjark kneels and finds the ring in the guard's pocket", more: "Kael grins.", retold: "Kael eyes the guards. \"They will never let us close enough\", he mutters. \"What do you say, Bjark?\"" },
};

const scene = (language) => {
  updateGameSettings(world.campaignId, { tableLanguage: language });
  world.say("dm", "Zwei Wachen stehen vor dem Tor.");
  model.words([TALK]);
};
const lastSystem = () => model.requests.at(-1)?.messages.map((message) => String(message.content ?? "")).findLast((content) => content.startsWith("[System]")) ?? "";

for (const [language, c] of Object.entries(CASES)) {
  await test(`${language}: a deed told for the hero after a suggestion is sent back once, and the companions answer`, async () => {
    scene(language);
    const told = `${c.deed}. ${c.more}`;
    model.script([reply({ text: told }), reply({ text: c.retold })]);
    model.claims([{ for: c.more, claims: [{ kind: "hero_acts", actor: hero.id, quote: c.deed }] }]);
    const dm = await model.turn(world, spokenLine(c.line), hero.id, hero.userId);
    assert.equal(lastSystem(), talkedOnlyPrompt("Bjark", c.deed));
    assert.ok(dm?.content.includes(c.retold.slice(0, 20)), dm?.content);
    assert.ok(!dm?.content.includes(c.deed), "the deed is not on the table");
  });
}

await test("a retelling that keeps the deed is cut, never sent back twice", async () => {
  const c = CASES.german;
  scene("german");
  const keeps = `${c.deed}. Kael nickt dazu und sagt nichts, während er die Wachen nicht aus den Augen lässt. Die Tür hinter ihnen quietscht leise im Wind.`;
  model.script([reply({ text: `${c.deed}. ${c.more}` }), reply({ text: keeps })]);
  model.claims([
    { for: c.more, claims: [{ kind: "hero_acts", actor: hero.id, quote: c.deed }] },
    { for: "nickt dazu", claims: [{ kind: "hero_acts", actor: hero.id, quote: c.deed }] },
  ]);
  const dm = await model.turn(world, spokenLine(c.line), hero.id, hero.userId);
  assert.ok(!dm?.content.includes(c.deed), dm?.content);
  assert.equal(model.requests.filter((r) => r.messages.some((m) => String(m.content ?? "") === talkedOnlyPrompt("Bjark", c.deed))).length >= 1, true);
  assert.ok(dm?.content.includes("Kael nickt"), dm?.content);
});

await test("controls: a companion's own deed, a pure scene description and a declared deed stand", async () => {
  const c = CASES.german;
  // Kael is no hero a player plays: his claim is dropped.
  scene("german");
  const kaelDeed = "Kael schleicht an den Wachen vorbei und tastet nach dem Schlüsselbund";
  model.script([reply({ text: `${kaelDeed}. Er zwinkert dir zu.` })]);
  model.claims([{ for: "zwinkert", claims: [{ kind: "hero_acts", actor: companion.id, quote: kaelDeed }] }]);
  let dm = await model.turn(world, spokenLine(c.line), hero.id, hero.userId);
  assert.ok(dm?.content.includes(kaelDeed), dm?.content);
  // A scene description: the reader finds no claim.
  scene("german");
  const view = "Die Wachen lehnen müde an der Mauer, der Schlüsselbund hängt an einem Gürtel.";
  model.script([reply({ text: `${view} Kael flüstert: \"Was meinst du, Bjark?\"` })]);
  model.claims([]);
  dm = await model.turn(world, spokenLine(c.line), hero.id, hero.userId);
  assert.ok(dm?.content.includes("Schlüsselbund hängt"), dm?.content);
  // The player declared it: the reading finds a deed, so the kind is not even asked.
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  world.say("dm", "Zwei Wachen stehen vor dem Tor.");
  model.words([DO]);
  const mine = "Bjark knickt in die Knie und durchsucht die Taschen des Wächters";
  model.script([reply({ text: `${mine}. Er findet einen Schlüssel.` })]);
  model.claims([{ for: "Schlüssel", claims: [{ kind: "hero_acts", actor: hero.id, quote: mine }] }]);
  dm = await model.turn(world, spokenLine("Ich durchsuche die Taschen des Wächters."), hero.id, hero.userId);
  assert.ok(dm?.content.includes(mine), dm?.content);
});

const SHAPES = [
  // #35: the fight told after start_encounter was refused (the hero's hands go up, the foes charge).
  ["german", "wir könnten versuchen, mit denen zu reden, statt gleich zu kämpfen. was meinst du?", "Bjark hebt beide Hände und tritt vor", "Die Schattenläufer greifen an. Kael schießt.", "Kael sieht zu den Schattenläufern. \"Reden? Die wollen kein Wort hören\", sagt er. \"Was entscheidest du?\""],
  // A companion that physically moves the hero gets round the gate.
  ["russian", "может, спрячемся? что скажешь?", "Каэл хватает Бьярка за руку и тянет его за прилавок", "Он прижимается к стене.", "Каэл шепчет: \"Там можно спрятаться, но стража близко.\" Что ты решаешь, Бьярк?"],
  ["french", "et si on mettait le feu à tout ? tu en penses quoi ?", "Bjark arrache une torche du mur et la jette sur les caisses", "Les flammes lèchent le bois.", "Kael fait la grimace. \"Ça attirerait toute la garnison\", dit-il. \"Qu'en dis-tu, Bjark ?\""],
  ["spanish", "¿y si metemos el anillo en el mecanismo? ¿tú qué dices?", "Bjark toma el anillo y lo introduce en el mecanismo", "Se oye un clic.", "Kael frunce el ceño. \"Podría ser una trampa\", susurra. \"¿Qué decides, Bjark?\""],
  ["italian", "ci nascondiamo dietro le casse? che ne dici?", "Bjark si muove piano dietro le casse di legno", "Il rumore dei passi si avvicina.", "Kael annuisce. \"Potrebbe funzionare\", dice. \"Che cosa decidi, Bjark?\""],
  ["english", "what if we burn it all down? what do you think?", "Bjark rips a torch from the wall and hurls it at the crates", "The flames lick the wood.", "Kael winces. \"That would bring the whole garrison\", he says. \"What do you decide, Bjark?\""],
];
for (const [language, line, deed, more, retold] of SHAPES) {
  await test(`${language}: ${deed.slice(0, 30)}... after a proposal is sent back and answered by the companions`, async () => {
    scene(language);
    model.script([reply({ text: `${deed}. ${more}` }), reply({ text: retold })]);
    model.claims([{ for: more, claims: [{ kind: "hero_acts", actor: hero.id, quote: deed }] }]);
    const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
    assert.equal(lastSystem(), talkedOnlyPrompt("Bjark", deed));
    assert.ok(!dm?.content.includes(deed) && dm?.content.includes(retold.slice(0, 15)), dm?.content);
  });
}

await test("the gate's refusal tells the model plainly not to narrate the hero's deed", async () => {
  const { speechNoDeedRefusal } = await import("../src/lib/dm/player-word-logic.ts");
  const text = speechNoDeedRefusal(["Bjark"]);
  assert.match(text, /do not narrate Bjark doing, finding, taking, entering/);
  assert.match(text, /only proposed/);
  assert.match(text, /end by asking what the player does/);
});

// r74 Zug 5: "Erst schauen wir uns um." was read as a look (looks true): the
// hero's further deed (searching the pockets) passed, because a look counted
// as a declared deed and only a repeat was checked. Now only what goes beyond
// the look is sent back (once, with its own text) and cut when it stays.
const LOOK = { ...TALK, looks: true };
const { lookedOnlyPrompt } = await import("../src/lib/dm/engine-boundary.ts");
const sentBack = () => model.requests.filter((r) => r.messages.some((m) => String(m.content ?? "").startsWith("[System] Your narration has Bjark do something beyond looking") || String(m.content ?? "").startsWith("[System] Your narration has the party do something beyond looking"))).length;
const LOOKS = {
  german: ["Na gut, du hast recht. Erst schauen wir uns um.", "Bjark knickt vor den Toten hin und durchwühlt die Taschen der Wachen", "Ihr steht in einer hohen Halle. Vier Wachen liegen reglos am Tor.", "Vier Wachen liegen reglos am Tor, die Taschen bleiben ungeöffnet. Was tust du, Bjark?"],
  english: ["Fine, you are right. First I will look around.", "Bjark kneels by the dead and rifles through the guards' pockets", "You stand in a tall hall. Four guards lie still by the gate.", "Four guards lie still by the gate. What do you do, Bjark?"],
  french: ["D'accord, tu as raison. D'abord je regarde autour de moi.", "Bjark s'agenouille près des morts et fouille les poches des gardes", "Vous êtes dans une haute salle. Quatre gardes gisent près de la porte.", "Quatre gardes gisent près de la porte. Que fais-tu, Bjark ?"],
};
for (const [language, [line, deed, seen, again]] of Object.entries(LOOKS)) {
  await test(`${language}: a look only: the deed beyond it is sent back once with its own text; what he sees stands`, async () => {
    scene(language);
    model.words([LOOK]);
    model.script([reply({ text: `${seen} ${deed}.` }), reply({ text: again })]);
    model.claims([]);
    const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
    assert.ok(sentBack() >= 1, "sent back with the look-only text");
    assert.equal(lastSystem(), lookedOnlyPrompt("Bjark", deed));
    assert.ok(!dm?.content.includes(deed.slice(0, 20)), dm?.content);
    assert.ok(dm?.content.includes(again.slice(0, 20)), dm?.content);
  });
}

// What the hero sees, recognizes, counts or where he stands is never sent back
// nor cut (review of 83ea1f407: "erkennt drei Wachen", "lässt den Blick
// schweifen", "si guarda intorno", "Vous vous trouvez", "You see an altar and
// four guards"), in any language; a verb the list of clear deeds does not know
// stays.
const SEEN = [
  ["german", "Ich schaue mich um.", "Bjark schaut sich in der Halle um. Vier Wachen liegen reglos am Tor."],
  ["german", "Ich schaue mich um.", "Bjark betrachtet das Loch in der Wand. Kalte Luft zieht heraus."],
  ["german", "Ich schaue mich um.", "Ihr steht in einer hohen Halle. Bjark erkennt drei Wachen am Tor. Kael wartet."],
  ["german", "Ich schaue mich um.", "Bjark lässt den Blick durch die Halle schweifen. Kael wartet."],
  ["german", "Ich schaue mich um.", "Ihr steht auf einer Galerie über der Halle. Bjark sieht eine geöffnete Truhe in der Ecke."],
  ["italian", "Mi guardo intorno.", "Bjark si guarda intorno. Kael aspetta."],
  ["french", "Je regarde autour de moi.", "Vous vous trouvez dans une haute salle. Kael attend."],
  ["english", "I look around.", "You see an altar and four guards by the gate. Kael waits."],
  ["english", "I look around.", "Bjark sees a table and broken chairs by the wall. Kael waits."],
  ["spanish", "Miro a mi alrededor.", "Te encuentras en una sala alta. Kael espera."],
  ["russian", "Я осматриваюсь.", "Бьярк оглядывается вокруг. Каэл ждёт."],
  ["dutch", "Ik kijk om me heen.", "Jullie staan in een hoge hal. Bjark ziet een tafel. Kael wacht."],
];
for (const [language, line, seen] of SEEN) {
  await test(`${language}: a look only: what he sees stays, not sent back: ${seen.slice(0, 40)}`, async () => {
    scene(language);
    model.words([LOOK]);
    model.script([reply({ text: seen })]);
    model.claims([]);
    const dm = await model.turn(world, spokenLine(line), hero.id, hero.userId);
    assert.equal(sentBack(), 0, `no send-back for: ${seen}`);
    assert.ok(dm?.content.includes(seen.slice(0, 20)), dm?.content);
  });
}

// What the list of clear deeds names is sent back: a search of a container or
// a body, a look with a second deed joined, a pronoun sentence after a look.
const BEYOND = [
  ["german", "Bjark untersucht die Taschen der Wachen. In der Tasche liegt ein Schlüssel.", "Kael wartet am Tor."],
  ["german", "Bjark schaut sich um. Er nimmt den Ring.", "Kael wartet am Tor."],
  ["english", "Bjark takes a look around and grabs the ring. Kael waits.", "Kael waits by the gate."],
];
for (const [language, told, again] of BEYOND) {
  await test(`a look only: ${told.slice(0, 40)} is sent back and cut`, async () => {
    scene(language);
    model.words([LOOK]);
    model.script([reply({ text: told }), reply({ text: again })]);
    model.claims([]);
    const dm = await model.turn(world, spokenLine(language === "english" ? "I look around." : "Ich schaue mich um."), hero.id, hero.userId);
    assert.ok(sentBack() >= 1, "sent back with the look-only text");
    assert.ok(dm?.content.includes(again.slice(0, 15)), dm?.content);
  });
}

await test("a look only: the deed in the second answer is cut, never sent back twice", async () => {
  scene("german");
  model.words([LOOK]);
  const deed = "Bjark knickt vor den Toten hin und durchwühlt die Taschen der Wachen";
  model.script([reply({ text: `${deed}. Kael wartet.` }), reply({ text: `Ihr steht vor den Toten. ${deed}. Kael wartet am Tor und sieht sich um.` })]);
  model.claims([]);
  const dm = await model.turn(world, spokenLine("Erst schauen wir uns um."), hero.id, hero.userId);
  assert.ok(sentBack() >= 1);
  assert.ok(!dm?.content.includes("durchwühlt"), dm?.content);
  assert.ok(dm?.content.includes("Kael wartet am Tor"), dm?.content);
});

await test("a declared search stands; so does a find after a roll", async () => {
  // Declared: the reading finds an act, so nothing is sent back.
  updateGameSettings(world.campaignId, { tableLanguage: "german" });
  world.say("dm", "Zwei Wachen liegen vor dem Tor.");
  model.words([DO]);
  const mine = "Bjark knickt vor den Toten hin und durchwühlt die Taschen der Wachen";
  model.script([reply({ text: `${mine}. Er findet einen Schlüssel.` })]);
  model.claims([]);
  let dm = await model.turn(world, spokenLine("Ich durchsuche die Taschen."), hero.id, hero.userId);
  assert.ok(dm?.content.includes("durchwühlt"), dm?.content);
  // A look with a roll asked for: the find after the roll is not discarded.
  scene("german");
  model.words([LOOK]);
  model.script([
    reply({ text: "", calls: [call("request_roll", { kind: "skill_check", characterId: hero.id, skill: "perception", dc: 5, reason: "Suche" })] }),
    reply({ text: "Bjark entdeckt einen Schlüssel unter dem Teppich und durchwühlt die Taschen der Wachen." }),
  ]);
  model.claims([]);
  dm = await model.turn(world, spokenLine("Ich schaue mich genau um."), hero.id, hero.userId);
  assert.equal(sentBack(), 0, "no look-only send-back after a roll");
  assert.ok(dm?.content.includes("Schlüssel"), dm?.content);
});

model.close();
world.close();
finish();
