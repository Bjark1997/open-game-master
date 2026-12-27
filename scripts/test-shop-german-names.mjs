// A German table buys what the shelf lists in English (play test 2026-12-27,
// "Ich kaufe das Seil." against "Rope, Hempen (50 feet)"): the item a
// purchase names by the German name the catalog gives the row buys that
// row, and a word of a name (Seil) is refused with the shelf's candidates
// listed, never a bare "no rope" or a price demand that hides the shelf.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { removeTempDir } from "./lib/remove-temp-dir.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "odm-shop-de-"));
process.env.SQLITE_DB_PATH = path.join(dir, "test.sqlite");
process.env.DB_ENCRYPTION_KEY = randomBytes(32).toString("hex");
register("./lib/register-alias.mjs", import.meta.url);

const { createUser } = await import("../src/lib/db/users.ts");
const { createCampaign } = await import("../src/lib/db/campaigns.ts");
const { createSheet, getSheetById } = await import("../src/lib/db/sheets.ts");
const { insertShop, getShop } = await import("../src/lib/db/shops.ts");
const { upsertCurrentLocation } = await import("../src/lib/db/locations.ts");
const { tradeCall, handleBuyItem } = await import("../src/lib/dm/shop-tools.ts");
const { createSheetSchema } = await import("../src/lib/schemas/sheet.ts");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

const dm = createUser("dm", "x");
const player = createUser("ida", "x");
const campaign = createCampaign(dm.id, { title: "T", description: "", theme: "", maxPlayers: 4, startingLevel: 3, difficulty: "normal", gameSettings: { tableLanguage: "german" } });
upsertCurrentLocation({ campaignId: campaign.id, name: "Oakhollow" });
const hero = createSheet(campaign.id, player.id, 3, createSheetSchema.parse({
  name: "Ida", race: "human", class: "fighter",
  abilities: { str: 14, dex: 12, con: 13, int: 10, wis: 11, cha: 10 }, maxHp: 12, ac: 16,
  hitDice: { die: "d10", total: 3, spent: 0 },
  proficiencies: { saves: ["str", "con"], skills: [], languages: [], tools: [], armor: [], weapons: [] },
  equipment: [], gold: 10,
}));
const shop = insertShop(campaign.id, {
  name: "Silas' Laden", kind: "general", size: "village", markup: 1, locationName: "Oakhollow",
  stock: [
    { itemName: "Rope, Hempen (50 feet)", qty: 3, priceCp: 100, note: "" },
    { itemName: "Rope, Silk (50 feet)", qty: 1, priceCp: 1000, note: "" },
    { itemName: "Torch", qty: 5, priceCp: 1, note: "" },
  ],
});

// What the engine does with the GM's purchase call.
function buy(item, extra = {}) {
  const call = tradeCall(campaign, { characterId: hero.id, item, action: "buy", qty: 1, ...extra });
  assert.equal(call.name, "buy_item", `${item}: the call stayed a free-price purchase: ${JSON.stringify(call)}`);
  return handleBuyItem(campaign, JSON.stringify(call.args));
}

test("the German catalog name buys the English shelf line", () => {
  const result = buy("Hanfseil");
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(getSheetById(hero.id).gold, 9);
  assert.equal(getShop(shop.id).stock.find((line) => /Hempen/.test(line.itemName)).qty, 2);
  assert.ok(getSheetById(hero.id).equipment.some((item) => /rope/i.test(item.name) || /seil/i.test(item.name)));
});

test("the German sized name buys it too", () => {
  assert.equal(buy("Hanfseil (50 Fuß)").ok, true);
  assert.equal(getSheetById(hero.id).gold, 8);
});

test("a word of a name (Seil) is refused with the shelf's ropes listed, not a price demand", () => {
  const result = buy("Seil");
  assert.ok(result.error, JSON.stringify(result));
  assert.equal(result.retry, true);
  assert.match(result.error, /Rope, Hempen \(50 feet\)/);
  assert.match(result.error, /Rope, Silk \(50 feet\)/);
  assert.doesNotMatch(result.error, /Nothing prices/);
  assert.equal(getSheetById(hero.id).gold, 8, "nothing was bought");
});

test("the model's English srdName with an invented German item name buys the row", () => {
  assert.equal(buy("Seil", { srdName: "Rope, Hempen (50 feet)" }).ok, true);
  assert.equal(getSheetById(hero.id).gold, 7);
});

test("a peddler's goods with a price stay a free-price purchase", () => {
  const call = tradeCall(campaign, { characterId: hero.id, item: "Seil aus Spinnenseide", action: "buy", qty: 1, price: 5 });
  assert.equal(call.name, "purchase");
});

test("a shop with a list that lacks the goods says it does not sell them, lists the shelf, and sends no price route", () => {
  const silas = insertShop(campaign.id, {
    name: "Silas' Handel", kind: "general", size: "village", markup: 1, locationName: "Oakhollow",
    stock: [{ itemName: "Lantern, Bullseye", qty: 2, priceCp: 1000, note: "" }, { itemName: "Torch", qty: 5, priceCp: 1, note: "" }],
  });
  const gold = getSheetById(hero.id).gold;
  const result = handleBuyItem(campaign, JSON.stringify({ characterId: hero.id, shop: silas.id, item: "Rope, Hempen", qty: 1 }));
  assert.equal(result.refused, "rules");
  assert.match(result.error, /not sell/);
  assert.match(result.error, /Lantern, Bullseye, Torch/);
  assert.match(result.error, /[Tt]ell the player/);
  assert.doesNotMatch(result.error, /no shop named/);
  assert.equal(getSheetById(hero.id).gold, gold);
});

test("a shop with no list still points to the purchase without a shop", () => {
  const stall = insertShop(campaign.id, { name: "Leerer Stand", kind: "general", size: "village", markup: 1, locationName: "Oakhollow", stock: [] });
  const result = handleBuyItem(campaign, JSON.stringify({ characterId: hero.id, shop: stall.id, item: "Seil", qty: 1 }));
  assert.match(result.error, /no shop named/);
});

console.log(`shop-german-names: ${passed} tests passed`);
removeTempDir(dir);
