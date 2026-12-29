// A question or a look closes no chapter and pays no XP (play test r27, 2 of 2:
// "Was kostet das Seil?" was answered with complete_beat and 30 XP for both
// characters). The rule is general, not about shopping: while every player
// line since the GM spoke only asks or looks, the AI's complete_beat (with no
// waypoint recorded as its reason), award_xp and party_award are refused with
// retry. A deed, a request to do it, a beat whose waypoints are ticked, the
// lead's direction and the console are as before.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { aiEngine, fakeModel } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-question-closes-nothing");
const { setStoryArc } = await import("../src/lib/db/campaigns.ts");
const { normalizeStoryArc } = await import("../src/lib/dm/arc-logic.ts");

async function table(language = "english", beat = {}) {
  const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: language } });
  const ai = await aiEngine(world);
  const brom = world.addHero({ name: "Brom", class: "fighter", level: 3, maxHp: 30 });
  const kara = world.addHero({ name: "Kara", class: "rogue", level: 3, maxHp: 24 });
  setStoryArc(world.campaignId, normalizeStoryArc({
    version: 3,
    premise: "A coast of smugglers.",
    beats: [{ text: "Meet the guide", status: "pending", act: 1, ...beat }, { text: "Cross the marsh", status: "pending", act: 1 }],
    acts: 1, finale: "", saga: null, cast: [], events: [], subArcs: [], worldArcs: [],
    updatedAt: "2026-10-31T00:00:00.000Z",
  }));
  const says = async (line, name, args) => {
    world.say("dm", "The shopkeeper waves at a coil of rope on the wall.");
    if (line) {
      world.say("player", line, brom);
    }
    ai.fresh();
    return ai.invoke(name, args);
  };
  const refusal = (out) => (out.ok === false ? String(out.error) : typeof out.result?.error === "string" ? out.result.error : null);
  const xp = (who) => world.sheet(who.id).xp ?? 0;
  const beatStatus = () => world.campaign().storyArc.beats[0].status;
  return { world, ai, brom, kara, says, refusal, xp, beatStatus };
}

await test("After a question or a look, the chapter does not close and no XP is paid.", async () => {
  for (const line of ["How much is the rope?", "I look at the rope.", "What does the rope cost?"]) {
    const { world, brom, kara, says, refusal, xp, beatStatus } = await table();
    const before = xp(brom) + xp(kara);
    const close = await says(line, "complete_beat", { beat: 1 });
    assert.match(refusal(close) ?? "", /only asked or looked/, `${line}: ${JSON.stringify(close)}`);
    assert.equal(close.retry ?? close.result?.retry, true, "refused with retry");
    assert.notEqual(beatStatus(), "done", "the beat closed for a question");
    for (const [name, args] of [
      ["award_xp", { characterId: brom.id, amount: 30, reason: "chapter" }],
      ["party_award", { characterIds: [brom.id, kara.id], xp: 30, reason: "chapter" }],
    ]) {
      const out = await says(line, name, args);
      assert.match(refusal(out) ?? "", /only asked or looked/, `${name}: ${JSON.stringify(out)}`);
    }
    assert.equal(xp(brom) + xp(kara), before, "XP was paid for a question");
    world.close();
  }
});

await test("A deed, a ticked waypoint and the console close and pay as before.", async () => {
  const deed = await table();
  const done = await deed.says("I buy the rope and shake on it.", "complete_beat", { beat: 1 });
  assert.equal(deed.refusal(done), null, JSON.stringify(done));
  assert.equal(deed.beatStatus(), "done");
  const paid = await deed.says("I buy the rope and shake on it.", "award_xp", { characterId: deed.brom.id, amount: 30, reason: "quest done" });
  assert.equal(deed.refusal(paid), null, JSON.stringify(paid));
  deed.world.close();

  const leave = await table();
  // Leave asked is still no deed: nothing was done to pay for.
  const asked = await leave.says("Can I buy the rope?", "award_xp", { characterId: leave.brom.id, amount: 5, reason: "bargain" });
  assert.match(leave.refusal(asked) ?? "", /only asked or looked/, JSON.stringify(asked));
  leave.world.close();

  const ticked = await table("english", { waypoints: [{ kind: "narrative", text: "Meet the guide", done: true }] });
  const backed = await ticked.says("How much is the rope?", "complete_beat", { beat: 1 });
  assert.equal(ticked.refusal(backed), null, JSON.stringify(backed));
  ticked.world.close();

  const hand = await table();
  hand.world.say("dm", "The shopkeeper waves at a coil of rope.");
  hand.world.say("player", "How much is the rope?", hand.brom);
  const byHand = await hand.world.invoke("complete_beat", { beat: 1 });
  assert.equal(byHand.ok, true, JSON.stringify(byHand));
  hand.world.close();
});

await test("At a German table the same: a question refuses, the reader's acts true or looks true decide the rest.", async () => {
  const model = await fakeModel();
  const { world, ai, brom, refusal, beatStatus } = await table("german");
  model.pointAt(world);
  world.say("dm", "Der Händler zeigt auf ein Seil.");
  world.say("player", "Was kostet das Seil?", brom);
  ai.fresh();
  model.words([{ acts: false, holds: false, looks: false }]);
  const asked = await ai.invoke("complete_beat", { beat: 1 });
  assert.match(refusal(asked) ?? "", /only asked or looked/, JSON.stringify(asked));
  world.say("dm", "Der Händler zeigt auf ein Seil.");
  world.say("player", "Ich betrachte das Seil.", brom);
  ai.fresh();
  model.words([{ acts: false, holds: false, looks: true }]);
  const looked = await ai.invoke("party_award", { characterIds: [brom.id], xp: 30, reason: "Kapitel" });
  assert.match(refusal(looked) ?? "", /only asked or looked/, JSON.stringify(looked));
  world.say("dm", "Der Händler zeigt auf ein Seil.");
  world.say("player", "Ich kaufe das Seil.", brom);
  ai.fresh();
  model.words([{ acts: true, holds: false, looks: false }]);
  const deed = await ai.invoke("complete_beat", { beat: 1 });
  assert.equal(refusal(deed), null, JSON.stringify(deed));
  assert.equal(beatStatus(), "done");
  world.close();
});

await test("In every table language, an agreement or a suggestion the reader finds no deed in closes no beat and pays no XP; a declared deed does", async () => {
  const LINES = {
    german: "Gut, wir machen es so, wie du sagst.",
    french: "D'accord, on fait comme tu dis.",
    spanish: "Bien, lo hacemos como dices.",
    italian: "Va bene, facciamo come dici.",
    russian: "Хорошо, сделаем так, как ты говоришь.",
  };
  const model = await fakeModel();
  for (const [language, line] of Object.entries(LINES)) {
    const { world, ai, brom, refusal, beatStatus } = await table(language);
    model.pointAt(world);
    world.say("dm", "Kael sagt: Wir müssen durch diese Tür.");
    world.say("player", line, brom);
    ai.fresh();
    model.words([{ acts: false, holds: false, looks: false, attacks: false, moves: false, buys: false, ends: false }]);
    const agreed = await ai.invoke("complete_beat", { beat: 1 });
    assert.match(refusal(agreed) ?? "", /only asked or looked/, `${language}: ${JSON.stringify(agreed)}`);
    assert.notEqual(beatStatus(), "done", `${language}: the beat closed on an agreement`);
    world.say("dm", "Kael sagt: Wir müssen durch diese Tür.");
    world.say("player", `${line} Ich trete die Tür ein.`, brom);
    ai.fresh();
    model.words([{ acts: true, holds: false, looks: false, attacks: false, moves: false, buys: false, ends: false }]);
    assert.equal(refusal(await ai.invoke("complete_beat", { beat: 1 })), null, language);
    world.close();
  }
});

await test("In every table language, a proposal closes no beat and pays no XP even when the reader calls it a deed or no reading came", async () => {
  const PROPOSALS = {
    english: "Let's look for the back exit, if there is one.",
    german: "Lass uns den Hinterausgang suchen, falls es einen gibt.",
    french: "Cherchons la sortie de derrière, s'il y en a une. On pourrait aussi attendre.",
    spanish: "Podríamos buscar la salida trasera, si hay una.",
    italian: "Potremmo cercare l'uscita sul retro, se ce n'è una.",
    russian: "Давай поищем чёрный ход, если он есть.",
  };
  const model = await fakeModel();
  for (const [language, line] of Object.entries(PROPOSALS)) {
    for (const reading of [{ acts: true, holds: false, looks: false, attacks: false, moves: true, buys: false, ends: false }, null]) {
      const { world, ai, brom, kara, refusal, beatStatus, xp } = await table(language);
      model.pointAt(world);
      world.say("dm", "Kael sagt: Hier kommen wir nicht weiter.");
      world.say("player", line, brom);
      ai.fresh();
      model.words(reading ? [reading] : []);
      const before = xp(brom) + xp(kara);
      const closed = await ai.invoke("complete_beat", { beat: 1 });
      assert.match(refusal(closed) ?? "", /only asked or looked/, `${language} ${JSON.stringify(reading)}: ${JSON.stringify(closed)}`);
      assert.notEqual(beatStatus(), "done", language);
      const paid = await ai.invoke("award_xp", { characterId: brom.id, amount: 30, reason: "chapter" });
      assert.match(refusal(paid) ?? "", /only asked or looked/, `${language}: ${JSON.stringify(paid)}`);
      assert.equal(xp(brom) + xp(kara), before, `${language}: XP paid for a proposal`);
      world.close();
    }
  }
});

await finish();
