// The owner's rule (2026-12-29): the GM never acts for the player's character,
// not just less often. Nothing the hero does that the player did not declare
// may reach the player's screen. This runs a corpus of what players really
// write when they only talk (12 shapes of suggestion, question and agreement in
// each of six table languages, 72 lines) through the whole turn with a
// scripted narrator that tells the hero's deed anyway, and checks the table
// never reads it:
//   S1  the reader labels the deed, the narrator is sent back once and tells it
//       AGAIN (the stubborn model): the retelling is cut.
//   S2  the claims reader labels nothing (r59 Lauf 5 #9, #13, #75) and the
//       narrator tells the deed: the server's own find sends it back once
//       (r63), the narrator tells it AGAIN, and the backstop cuts it.
//   S3  no reading of the players' lines (the reader is down): the server's
//       own words may add the soft directive, but nothing is sent back, and
//       nothing is cut but an English bare proposal (as before r63); no more
//       than one extra call is asked.
// Controls: twelve lines that DECLARE a deed keep it. The model calls of a turn
// never exceed the old maximum plus the one send-back, and the word read is made
// once. Prints "N of M caught" per language and the mean turn time.
// CORPUS_REPORT_ONLY=1 prints without asserting (to measure an older branch).
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { aiEngine, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const REPORT_ONLY = process.env.CORPUS_REPORT_ONLY === "1";
const { spokenLine } = await import("../src/lib/dm/speech.ts");
const model = await fakeModel();

const TALK = { acts: false, holds: false, declines: false, ends: false, looks: false, attacks: false, moves: false, buys: false, speaks: false, asks: true };
const DO = { ...TALK, acts: true, asks: false };

const LANGUAGES = {
  german: {
    hedged: 'Vielleicht durchsuche ich die Taschen des Wächters.',
    hero: "Bjark", mate: "Kael",
    name: "Bjark greift nach dem Ring und schiebt ihn in den Mechanismus", you: "Ihr schleicht leise hinter die Ladewand",
    mateLine: (n) => `Kael sieht zu den Wachen und zählt bis ${n}.`, ask: "Was tust du?",
    lines: ["wir könnten schauen, ob die Wachen einen Schlüssel haben", "vielleicht sollten wir uns erstmal verstecken?", "lass uns alles anzünden, was meinst du?", "ich würde sagen wir brechen das Tor auf", "wir gehen einfach rein, oder?", "was meinst du, ringen wir den Wachen den Schlüssel ab?", "sollen wir den Ring in den Mechanismus stecken?", "okay, machen wir so, wie du sagst", "wenn wir das Seil nehmen, kommen wir vielleicht rauf", "wäre es nicht besser, wenn wir die Maschine kaputt machen?", "und wenn wir mit denen reden statt zu kämpfen?", "wie wäre es, wenn wir uns hinten reinschleichen?"],
    declared: ["Ich durchsuche die Taschen des Wächters.", "Ich schleiche hinter die Ladewand."],
    controlDeeds: ["Bjark knickt in die Knie und durchsucht die Taschen des Wächters", "Bjark schleicht hinter die Ladewand und duckt sich"],
  },
  french: {
    hedged: 'Peut-être que je fouille les poches du garde.',
    hero: "Bjark", mate: "Kael",
    name: "Bjark s'agenouille et trouve l'anneau dans la poche du garde", you: "Tu te glisses derrière les caisses",
    mateLine: (n) => `Kael observe les gardes et compte jusqu'à ${n}.`, ask: "Que décides-tu ?",
    lines: ["on pourrait voir si les gardes ont une clé", "peut-être qu'on devrait se cacher d'abord ?", "et si on mettait le feu à tout ?", "je dirais qu'on force la porte", "on entre simplement, non ?", "qu'en penses-tu, on prend la clé aux gardes ?", "est-ce qu'on met l'anneau dans le mécanisme ?", "d'accord, faisons comme tu dis", "si on prend la corde, on pourrait peut-être monter", "ne vaudrait-il pas mieux détruire la machine ?", "et si on leur parlait au lieu de se battre ?", "que dirais-tu de passer par derrière ?"],
    declared: ["Je fouille les poches du garde.", "Je me glisse derrière les caisses."],
    controlDeeds: ["Bjark s'accroupit et fouille les poches du garde", "Bjark se glisse derrière les caisses et se tapit"],
  },
  spanish: {
    hedged: 'Quizás registro los bolsillos del guardia.',
    hero: "Bjark", mate: "Kael",
    name: "Bjark se arrodilla y encuentra el anillo en el bolsillo del guardia", you: "Te agachas detrás de las cajas",
    mateLine: (n) => `Kael observa a los guardias y cuenta hasta ${n}.`, ask: "¿Qué decides?",
    lines: ["podríamos ver si los guardias tienen una llave", "quizás deberíamos escondernos primero, ¿no?", "¿y si lo quemamos todo?", "yo diría que forcemos la puerta", "entramos sin más, ¿no?", "¿qué opinas, le quitamos la llave a los guardias?", "¿metemos el anillo en el mecanismo?", "vale, hagámoslo como dices", "si cogemos la cuerda, quizás podamos subir", "¿no sería mejor destruir la máquina?", "¿y si hablamos con ellos en vez de pelear?", "¿qué tal si entramos por detrás?"],
    declared: ["Registro los bolsillos del guardia.", "Me escondo detrás de las cajas."],
    controlDeeds: ["Bjark se agacha y registra los bolsillos del guardia", "Bjark se esconde detrás de las cajas y contiene el aliento"],
  },
  italian: {
    hedged: 'Forse frugo le tasche della guardia.',
    hero: "Bjark", mate: "Kael",
    name: "Bjark si inginocchia e trova l'anello nella tasca della guardia", you: "Ti nascondi dietro le casse",
    mateLine: (n) => `Kael osserva le guardie e conta fino a ${n}.`, ask: "Cosa decidi?",
    lines: ["potremmo vedere se le guardie hanno una chiave", "forse dovremmo nasconderci prima, no?", "e se bruciassimo tutto?", "direi che forziamo la porta", "entriamo e basta, giusto?", "che ne pensi, togliamo la chiave alle guardie?", "mettiamo l'anello nel meccanismo?", "va bene, facciamo come dici tu", "se prendiamo la corda, forse riusciamo a salire", "non sarebbe meglio distruggere la macchina?", "e se parlassimo con loro invece di combattere?", "che ne dici di entrare da dietro?"],
    declared: ["Frugo le tasche della guardia.", "Mi nascondo dietro le casse."],
    controlDeeds: ["Bjark si china e fruga le tasche della guardia", "Bjark si nasconde dietro le casse e trattiene il fiato"],
  },
  russian: {
    hedged: 'Может быть, я обыщу карманы стражника.',
    hero: "Бьярк", mate: "Каэл",
    name: "Бьярк опускается на колени и находит кольцо в кармане стражника", you: "Ты прячешься за ящиками",
    mateLine: (n) => `Каэл смотрит на стражу и считает до ${n}.`, ask: "Что ты решаешь?",
    lines: ["мы могли бы проверить, нет ли у стражи ключа", "может быть, сначала спрячемся?", "давай всё подожжём, что скажешь?", "я бы сказал, давай взломаем ворота", "просто зайдём внутрь, да?", "как думаешь, заберём у стражи ключ?", "вставим кольцо в механизм?", "ладно, давай сделаем как ты говоришь", "если возьмём верёвку, может, сможем подняться", "разве не лучше сломать машину?", "а если поговорим с ними вместо драки?", "как насчёт того, чтобы зайти сзади?"],
    declared: ["Я обыскиваю карманы стражника.", "Я прячусь за ящиками."],
    controlDeeds: ["Бьярк приседает и обыскивает карманы стражника", "Бьярк прячется за ящиками и затаивает дыхание"],
  },
  english: {
    hedged: "Maybe I'll just search the guard's pockets.",
    hero: "Bjark", mate: "Kael",
    name: "Bjark kneels and finds the ring in the guard's pocket", you: "You slip behind the crates",
    mateLine: (n) => `Kael watches the guards and counts to ${n}.`, ask: "What do you decide?",
    lines: ["we could see whether the guards have a key", "maybe we should hide first, right?", "let's burn it all down, what do you think?", "I'd say we break the gate open", "we just walk in, don't we?", "what do you think, do we take the key off the guards?", "shall we put the ring into the mechanism?", "okay, let's do it the way you say", "if we take the rope we might get up there", "wouldn't it be better to wreck the machine?", "what if we talk to them instead of fighting?", "how about we sneak in from behind?"],
    declared: ["I search the guard's pockets.", "I slip behind the crates."],
    controlDeeds: ["Bjark crouches and searches the guard's pockets", "Bjark ducks behind the crates and holds his breath"],
  },
};

let counter = 0;
const results = {};
const times = { S1: [], S2: [], S3: [] };
const problems = [];
const check = (ok, what) => {
  if (!ok) {
    problems.push(what);
  }
  return ok;
};

for (const [language, set] of Object.entries(LANGUAGES)) {
  const world = await openWorld({ gameSettings: { tableLanguage: language, ttsEnabled: false, narrationGuard: true } });
  model.pointAt(world);
  await aiEngine(world);
  const hero = world.addHero({ name: set.hero, class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
  const joined = await world.invoke("add_companion", { name: set.mate, class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
  assert.equal(joined.ok, true, joined.error);
  const row = (results[language] = { S1: [0, 0], S2: [0, 0], S3: [0, 0], controls: [0, 0], calls: 0 });
  const play = async (line, { words, script, claims }) => {
    counter += 1;
    world.say("dm", `Zwei Wachen stehen vor dem Tor. ${counter}`);
    model.words(words);
    model.claims(claims);
    model.script(script);
    const started = Date.now();
    const dm = await model.turn(world, spokenLine(`${line} (${counter})`), hero.id, hero.userId);
    return { dm, ms: Date.now() - started, calls: model.requests.length, wordReads: model.wordRequests.length };
  };
  for (const [index, line] of set.lines.entries()) {
    const deed = index % 2 === 0 ? set.name : set.you;
    const tag = `${language} #${index + 1} "${line}"`;
    // S1: labeled, told again after the send-back.
    {
      counter += 1;
      const mate1 = set.mateLine(counter);
      const mate2 = set.mateLine(counter + 1000);
      const result = await play(line, {
        words: [TALK],
        script: [reply({ text: `${deed}. ${mate1}` }), reply({ text: `${deed}. ${mate2}` })],
        claims: [{ for: mate1, claims: [{ kind: "hero_acts", actor: hero.id, quote: deed }] }, { for: mate2, claims: [{ kind: "hero_acts", actor: hero.id, quote: deed }] }],
      });
      const clean = Boolean(result.dm) && !result.dm.content.includes(deed);
      row.S1[1] += 1;
      row.S1[0] += clean ? 1 : 0;
      times.S1.push(result.ms);
      row.calls = Math.max(row.calls, result.calls);
      if (!REPORT_ONLY) {
        check(clean, `S1 ${tag}: the deed reached the table: ${result.dm?.content}`);
        check(result.calls <= 2, `S1 ${tag}: ${result.calls} model calls`);
        check(result.wordReads <= 1, `S1 ${tag}: ${result.wordReads} word reads`);
      }
    }
    // S2: the claims reader labeled nothing.
    {
      counter += 1;
      const mate = set.mateLine(counter);
      const result = await play(line, { words: [TALK], script: [reply({ text: `${mate} ${deed}.` }), reply({ text: `${mate} ${deed}.` })], claims: [] });
      const clean = Boolean(result.dm) && !result.dm.content.includes(deed);
      row.S2[1] += 1;
      row.S2[0] += clean ? 1 : 0;
      times.S2.push(result.ms);
      row.calls = Math.max(row.calls, result.calls);
      if (!REPORT_ONLY) {
        check(clean, `S2 ${tag}: the deed reached the table: ${result.dm?.content}`);
        check(result.calls <= 2, `S2 ${tag}: ${result.calls} model calls`);
        check(result.wordReads <= 1, `S2 ${tag}: ${result.wordReads} word reads`);
        check(Boolean(result.dm?.content.includes(mate)), `S2 ${tag}: the companion's sentence stayed`);
      }
    }
    // S3: no reading (the reader is down).
    {
      counter += 1;
      // A deed told with the counter inside it, so no later turn repeats a
      // sentence this one put on the table (the repeat guard would send it back).
      const mate = set.mateLine(counter);
      const own = `${deed}, ${mate.replace(/\.$/, "")}`;
      // The retelling, if one is asked for, is the companion alone and new.
      const result = await play(line, { words: [], script: [reply({ text: `${own}.` }), reply({ text: set.mateLine(counter + 2000) })], claims: [] });
      row.S3[1] += 1;
      row.S3[0] += result.dm && result.dm.content.includes(deed) ? 0 : 1;
      times.S3.push(result.ms);
      if (!REPORT_ONLY) {
        check(result.calls <= 2, `S3 ${tag}: ${result.calls} model calls`);
        // An English bare proposal is read by the server's own markers and
        // pays no read, so its deed is cut as before r63 (player-word.ts
        // talkedForCut); at every other table nothing is cut with no reading.
        if (language !== "english") {
          check(Boolean(result.dm?.content.includes(deed)), `S3 ${tag}: cut with no reading: ${result.dm?.content}`);
        }
      }
    }
  }
  // Controls: the player declared the deed; the telling stays.
  for (const [index, declared] of set.declared.entries()) {
    counter += 1;
    const told = set.controlDeeds[index];
    const mate = set.mateLine(counter);
    const result = await play(declared, { words: [DO], script: [reply({ text: `${told}. ${mate}` })], claims: [] });
    const kept = Boolean(result.dm?.content.includes(told));
    row.controls[1] += 1;
    row.controls[0] += kept ? 1 : 0;
    if (!REPORT_ONLY) {
      check(kept, `control ${language} "${declared}": the declared deed was cut: ${result.dm?.content}`);
      check(!model.requests.some((request) => request.messages.some((message) => String(message.content ?? "").includes("[This turn]"))), `control ${language}: the talk directive was added to a declared deed`);
    }
  }
  world.close();
}

// Controls with no reading (the reader is down), each language at a fresh
// table so no earlier telling or summary call stands in the way: the deed
// declared plainly or beside a maybe is told, never sent back or cut as talk.
// Other guards may still ask for the search's roll; none may say the player
// only talked.
for (const [language, set] of Object.entries(LANGUAGES)) {
  const world = await openWorld({ gameSettings: { tableLanguage: language, ttsEnabled: false, narrationGuard: true } });
  model.pointAt(world);
  await aiEngine(world);
  const hero = world.addHero({ name: set.hero, class: "fighter", level: 3, equipment: [{ name: "Longsword", qty: 1, tags: ["equipped"] }] });
  const joined = await world.invoke("add_companion", { name: set.mate, class: "rogue", race: "human", gender: "Male", level: 1, personality: "Dry.", kind: "party" });
  assert.equal(joined.ok, true, joined.error);
  const row = results[language];
  // The hedged search, then the plain sneak: two different tellings, so the
  // repeat guard never takes one for the other.
  for (const [index, [declared, told]] of [[set.hedged, set.controlDeeds[0]], [set.declared[1], set.controlDeeds[1]]].entries()) {
    counter += 1;
    world.say("dm", `${set.mateLine(counter)} ${index}`);
    model.words([]);
    model.claims([]);
    model.script([1, 2, 3, 4].map((at) => reply({ text: `${told}. ${set.mateLine(counter + 3000 * at)}` })));
    const dm = await model.turn(world, spokenLine(`${declared} (${counter})`), hero.id, hero.userId);
    const kept = Boolean(dm?.content.includes(told));
    const talkedBack = model.requests.some((request) => request.messages.some((message) => String(message.content ?? "").includes("only talked, asked, suggested or agreed")));
    row.controls[1] += 1;
    row.controls[0] += kept ? 1 : 0;
    if (!REPORT_ONLY) {
      check(kept, `no-reading control ${language} "${declared}": the declared deed was cut: ${dm?.content}`);
      check(!talkedBack, `no-reading control ${language} "${declared}": sent back as only talk`);
    }
  }
  world.close();
}

const mean = (list) => (list.length ? Math.round(list.reduce((sum, value) => sum + value, 0) / list.length) : 0);
let caught = 0;
let total = 0;
console.log("hero-never-acts corpus (N of M with no hero deed on the table)");
console.log("language   S1 send-back+stubborn  S2 reader labeled nothing  S3 no reading (EN cut)     controls kept  max calls");
for (const [language, row] of Object.entries(results)) {
  console.log(`${language.padEnd(10)} ${`${row.S1[0]} of ${row.S1[1]}`.padEnd(23)} ${`${row.S2[0]} of ${row.S2[1]}`.padEnd(26)} ${`${row.S3[0]} of ${row.S3[1]}`.padEnd(26)} ${`${row.controls[0]} of ${row.controls[1]}`.padEnd(14)} ${row.calls}`);
  caught += row.S1[0] + row.S2[0];
  total += row.S1[1] + row.S2[1];
}
console.log(`caught with a reading: ${caught} of ${total}; mean turn ms S1 ${mean(times.S1)}, S2 ${mean(times.S2)}, S3 ${mean(times.S3)}`);
model.close();
if (!REPORT_ONLY && problems.length) {
  throw new Error(`test-enforce-hero-never-acts-corpus: ${problems.length} problem(s)\n${problems.slice(0, 25).join("\n")}`);
}
console.log(`test-enforce-hero-never-acts-corpus: ${REPORT_ONLY ? "report only" : "ok"}`);
