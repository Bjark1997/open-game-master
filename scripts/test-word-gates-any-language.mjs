// The word gates (grant_item's look gate, the loot gate, a purchase, a walk,
// a close) at a table that does not play in English read the players' words
// only through the utility model's reading of them, never a word list of
// ours (owner rule 2026-12-27: every table language). Held here: with no
// reading kept the gate lets the call through, says nothing and sends no
// model call of its own; with the reader's reading, the same gate holds in
// every language.
import assert from "node:assert/strict";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { fakeModel } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-word-gates-any-language");
const AI = { actor: "ai" };

const LINES = {
  spanish: "Cuento mi oro.",
  french: "Je compte mon or.",
  italian: "Conto il mio oro.",
  russian: "Я пересчитываю своё золото.",
  portuguese: "Conto o meu ouro.",
  turkish: "Altınımı sayıyorum.",
};

const world = await openWorld({ gameSettings: { ttsEnabled: false, tableLanguage: "german" } });
const model = await fakeModel();
model.pointAt(world);
const hero = world.addHero({ name: "Sera", class: "cleric", level: 3 });
const messages = await import("../src/lib/db/messages.ts");
const campaigns = await import("../src/lib/db/campaigns.ts");
const player = await import("../src/lib/dm/player-word.ts");
const read = await import("../src/lib/dm/player-word-read.ts");

const written = [];
function say(language, line) {
  campaigns.updateGameSettings(world.campaignId, { tableLanguage: language });
  written.push(line);
  messages.insertCampaignMessage({ campaignId: world.campaignId, seq: campaigns.allocateSeq(world.campaignId), authorType: "player", userId: hero.userId, characterId: hero.id, content: line });
}

const gates = (id) => ({
  gift: player.giftLookedOnly(id, AI),
  loot: player.lootLookedOnly(id, AI),
  buy: player.buyUnasked(id, AI),
  walk: player.moveUnstated(id, AI),
  held: player.moveHeldOff(id, AI),
  close: player.closeUnasked(id, AI),
  gains: player.withoutLookedGains(id, AI, [{ change: "gains", item: "5 gp" }]).length,
});

for (const [language, line] of Object.entries(LINES)) {
  await test(`${language}: with no reading kept every gate lets the call through, says nothing and asks no model`, async () => {
    say(language, line);
    assert.equal(campaigns.getCampaignById(world.campaignId).gameSettings.tableLanguage, language);
    const errors = [];
    const spy = (...args) => errors.push(args.join(" "));
    const { error, warn, log } = console;
    const fetched = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = async (...args) => {
      requests += 1;
      return fetched(...args);
    };
    console.error = spy;
    console.warn = spy;
    console.log = spy;
    let result;
    try {
      result = gates(world.campaignId);
    } finally {
      console.error = error;
      console.warn = warn;
      console.log = log;
      globalThis.fetch = fetched;
    }
    assert.deepEqual(result, { gift: null, loot: null, buy: null, walk: null, held: null, close: null, gains: 1 });
    assert.deepEqual(errors, []);
    assert.equal(requests, 0, "a gate never makes a model call of its own");
  });

  await test(`${language}: with the reader's reading that the words only look, the gift and loot gates hold`, async () => {
    model.words([{ acts: false, holds: false, looks: true }]);
    const campaign = campaigns.getCampaignById(world.campaignId);
    const reading = await read.readWords(campaign, written.join("\n\n"));
    assert.equal(reading?.looks, true);
    const result = gates(world.campaignId);
    assert.equal(result.gift?.retry, true, JSON.stringify(result.gift));
    assert.equal(result.loot?.retry, true);
    assert.equal(result.gains, 0);
    // A look is no walk either: the reading says nothing moves the party.
    assert.match(result.walk?.error ?? "", /No player line .* says the party goes/);
  });
}

await finish();
