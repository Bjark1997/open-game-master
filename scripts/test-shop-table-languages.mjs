// A shop answers a name it does not know in every table language, not only
// German (owner rule 2026-12-27: fixes work in all 16 table languages, with
// no word list per language). A miss at a shop with a shelf lists the shelf
// with a retry hint once (the model maps "corde" / "cuerda" / "верёвка" to
// "Rope, Hempen" itself); the table's own name catalog is read where one
// exists (French, German, Russian, Turkish), never German for every table.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { removeTempDir } from "./lib/remove-temp-dir.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "odm-shop-lang-"));
process.env.SQLITE_DB_PATH = path.join(dir, "test.sqlite");
process.env.DB_ENCRYPTION_KEY = randomBytes(32).toString("hex");
register("./lib/register-alias.mjs", import.meta.url);

await import("../src/lib/i18n/fr-catalog.ts");
await import("../src/lib/i18n/de-catalog.ts");
await import("../src/lib/i18n/ru-catalog.ts");
await import("../src/lib/i18n/tr-catalog.ts");
const { createUser } = await import("../src/lib/db/users.ts");
const { createCampaign } = await import("../src/lib/db/campaigns.ts");
const { createSheet, getSheetById } = await import("../src/lib/db/sheets.ts");
const { insertShop } = await import("../src/lib/db/shops.ts");
const { upsertCurrentLocation } = await import("../src/lib/db/locations.ts");
const { tradeCall, handleBuyItem } = await import("../src/lib/dm/shop-tools.ts");
const { createSheetSchema } = await import("../src/lib/schemas/sheet.ts");
const { contentName } = await import("../src/lib/content/names.ts");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

const dm = createUser("dm", "x");
const player = createUser("ida", "x");

function table(tableLanguage) {
  const campaign = createCampaign(dm.id, { title: `T ${tableLanguage}`, description: "", theme: "", maxPlayers: 4, startingLevel: 3, difficulty: "normal", gameSettings: { tableLanguage } });
  upsertCurrentLocation({ campaignId: campaign.id, name: "Oakhollow" });
  const hero = createSheet(campaign.id, player.id, 3, createSheetSchema.parse({
    name: "Ida", race: "human", class: "fighter",
    abilities: { str: 14, dex: 12, con: 13, int: 10, wis: 11, cha: 10 }, maxHp: 12, ac: 16,
    hitDice: { die: "d10", total: 3, spent: 0 },
    proficiencies: { saves: ["str", "con"], skills: [], languages: [], tools: [], armor: [], weapons: [] },
    equipment: [], gold: 10,
  }));
  const shop = insertShop(campaign.id, {
    name: "Silas", kind: "general", size: "village", markup: 1, locationName: "Oakhollow",
    stock: [
      { itemName: "Rope, Hempen (50 feet)", qty: 3, priceCp: 100, note: "" },
      { itemName: "Torch", qty: 5, priceCp: 1, note: "" },
    ],
  });
  return { campaign, hero, shop };
}

function buy({ campaign, hero }, item) {
  const call = tradeCall(campaign, { characterId: hero.id, item, action: "buy", qty: 1 });
  assert.equal(call.name, "buy_item", `${item}: stayed a free-price purchase`);
  return handleBuyItem(campaign, JSON.stringify(call.args));
}

// A word of the player's language no catalog of ours holds.
const WORDS = { french: "corde", spanish: "cuerda", italian: "corda", russian: "верёвка", german: "Strick", english: "cord", portuguese: "corda", turkish: "ip" };

for (const [language, word] of Object.entries(WORDS)) {
  test(`${language}: an unknown name at a shop with a shelf lists the shelf and asks for a retry once`, () => {
    const t = table(language);
    const first = buy(t, word);
    assert.equal(first.retry, true, JSON.stringify(first));
    assert.match(first.error, /Rope, Hempen \(50 feet\), Torch/);
    assert.match(first.error, /send the purchase again with that exact name/);
    assert.doesNotMatch(first.error, /Nothing prices/);
    assert.equal(getSheetById(t.hero.id).gold, 10);
    // The same name again is the model's answer: refused for good.
    const second = buy(t, word);
    // (A name the catalog's words point at keeps its shortlist's retry.)
    if (!/could be meant/.test(first.error)) {
      assert.equal(second.retry, undefined, JSON.stringify(second));
    }
    assert.equal(second.refused, "rules");
    // Its retry with the exact shelf name buys.
    assert.equal(buy(t, "Rope, Hempen (50 feet)").ok, true);
  });
}

test("a French table reads the French catalog's name, not German", () => {
  const french = contentName("items", "Rope, Hempen (50 feet)", "fr");
  const t = table("french");
  if (french !== "Rope, Hempen (50 feet)") {
    assert.equal(buy(t, french).ok, true);
  }
  const german = table("french");
  assert.ok(buy(german, "Hanfseil").retry, "the German name is nothing at a French table");
});

test("a Russian table reads the Russian catalog's name when the catalog has one", () => {
  const russian = contentName("items", "Rope, Hempen (50 feet)", "ru");
  const t = table("russian");
  if (russian !== "Rope, Hempen (50 feet)") {
    assert.equal(buy(t, russian).ok, true);
  }
});

test("a German table keeps buying by the German catalog name", () => {
  const t = table("german");
  assert.equal(buy(t, "Hanfseil").ok, true);
  assert.equal(buy(t, "Hanfseil (50 Fuß)").ok, true);
});

test("a shop with no list still points to the purchase without a shop", () => {
  const t = table("spanish");
  const stall = insertShop(t.campaign.id, { name: "Puesto", kind: "general", size: "village", markup: 1, locationName: "Oakhollow", stock: [] });
  const result = handleBuyItem(t.campaign, JSON.stringify({ characterId: t.hero.id, shop: stall.id, item: "cuerda", qty: 1 }));
  assert.match(result.error, /no shop named/);
  assert.equal(result.retry, undefined);
});

console.log(`shop-table-languages: ${passed} tests passed`);
removeTempDir(dir);
