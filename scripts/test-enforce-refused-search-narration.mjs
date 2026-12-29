// Play run 86: "Ich schaue nach, ob der Postbote eine Tasche oder Briefe dabei
// hat." (a search of a body) had grant_item and modify_gold refused by the look
// gate, yet the narration still told the finding of coins and a note. Two
// things let that telling stand: the claims the look gate (withoutLookedGains)
// and the held calls (heldBack) take out of the item claims never reached the
// cut of a refused change (item-claims-logic.ts refusedClaims), which only saw
// the claims still open. A change the turn refused is never shown as done.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { call, fakeModel, reply } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-enforce-refused-search-narration");
const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: "german" } });
const model = await fakeModel();
model.pointAt(world);
const hero = world.addHero({ name: "Bjark", class: "fighter", level: 3 });
const packs = () => world.sheet(hero.id).equipment.map((item) => item.name);

await test("the telling of coins and a note a refused search never found is cut; the rest of the answer stands", async () => {
  world.say("dm", "Der Postbote liegt reglos im Graben, die Tasche halb unter ihm.");
  const coins = "Bjark zählt drei Goldmünzen aus der Tasche des Postboten.";
  const note = "Dazu findet er einen Zettel mit Blutinschrift und steckt ihn ein.";
  const rest = "Der Wind fährt durch das nasse Gras, und irgendwo hinter dem Hügel bellt ein Hund.";
  const told = `${coins} ${note} ${rest}`;
  const pays = { kind: "item", who: hero.id, change: "gains", item: "3 gp", quote: coins };
  const finds = { kind: "item", who: hero.id, change: "gains", item: "Zettel mit Blutinschrift", quote: note };
  model.script([
    reply({ calls: [call("modify_gold", { characterId: hero.id, amount: 3, reason: "Tasche des Postboten" }), call("grant_item", { characterId: hero.id, items: [{ item: "Zettel mit Blutinschrift", tags: [] }] })] }),
    reply({ text: told }),
    reply({ text: told }),
  ]);
  model.items([[pays, finds], [pays, finds], [pays, finds]]);
  model.words([{ acts: false, holds: false, looks: true }]);
  const message = await model.turn(world, "Ich schaue nach, ob der Postbote eine Tasche oder Briefe dabei hat.", hero.id, hero.userId);
  const shown = message?.content ?? "";
  assert.doesNotMatch(shown, /Goldmünzen aus der Tasche|Zettel mit Blutinschrift/, `a refused find was shown as done: ${shown}`);
  assert.match(shown, /Hund|Gras/, `nothing of the answer is left: ${shown}`);
  assert.ok(!packs().includes("Zettel mit Blutinschrift"));
  // The reader is told, in any language, that checking a body or a container
  // for things is an action and no look, and that a suggestion declares nothing.
  const asked = JSON.stringify(model.wordRequests[0] ?? {});
  assert.match(asked, /Searching, rummaging in, patting down or checking a body, a container, a pocket or a place for things/);
  assert.match(asked, /acts is true and looks is false/);
  assert.match(asked, /a suggestion/);
});

model.close();
world.close();
finish();
