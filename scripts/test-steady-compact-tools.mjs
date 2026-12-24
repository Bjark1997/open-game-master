// The one tool list in short words a local narrator on a 64K window plays
// with (tool-profiles.ts steadyCompactTools, model-tuning-logic.ts
// shortTools).
//
// The tool list stands at the very start of a prompt, and llama.cpp reads the
// whole prompt again when it changes. Swapped at a fight's start and end it
// cost a table on a 16 GB card 141 and up to 81 seconds (2026-12-23). So:
//   - the list keeps every tool, field, kind, value and required name, and
//     the facts the engine reads;
//   - it is the default for a local narrator whose window holds it, by the
//     narrator's own count; DM_TOOL_PROFILE=full puts the lists back;
//   - in real turns the list and the rules are the same bytes before a fight,
//     through its start, in it, at its end and after it, and a tool of the
//     wrong side is refused by the server;
//   - what is sent ahead between turns is that same list;
//   - a long campaign's prompt fits the window, with 12K tokens for the
//     transcript and the turn's calls beside the reply's reserve.
//
// SHOW_PROMPT=<file> writes the lists and the long prompt there, to be
// counted by a real tokenizer.
import assert from "node:assert/strict";
import fs from "node:fs";
import { openWorld } from "./lib/enforce-world.mjs";
import { suite } from "./lib/enforce-harness.mjs";
import { combatKit, TRAINED } from "./lib/enforce-combat.mjs";
import { call, fakeModel, held, reply, settleQueue } from "./lib/enforce-narrator.mjs";

const { test, finish } = suite("test-steady-compact-tools");
const WINDOW = 65_536;
process.env.OPENAI_COMPAT_CONTEXT = String(WINDOW);
delete process.env.DM_TOOL_PROFILE;
delete process.env.DM_LEAN_TOOLS;

const { steadyCompactTools, SHORT_TOOLS_CHARS_PER_TOKEN } = await import("../src/lib/dm/tool-profiles.ts");
const { TOOL_SHORT_TEXT } = await import("../src/lib/dm/tool-short-text.ts");
const { tuneForModel, MIN_STORY_ROOM_TOKENS, LOCAL_STEADY_ROOM_TOKENS } = await import("../src/lib/dm/model-tuning-logic.ts");
const { dmTurnTools, dmTurnTuning, dmTurnToolTokens, measureTurnTools } = await import("../src/lib/dm/turn-tools.ts");
const { HISTORY_MAX_TOKENS, responseReserveTokens } = await import("../src/lib/dm/context-budget.ts");
const { forgetToolCosts } = await import("../src/lib/dm/tool-cost.ts");

const world = await openWorld({ gameSettings: { ttsEnabled: false } });
const kit = await combatKit(world);
const alden = world.addHero({ name: "Alden Veyr", class: "fighter", level: 3, maxHp: 28, abilities: { str: 16 }, proficiencies: TRAINED, equipment: [{ name: "Longsword", qty: 1 }] });
const model = await fakeModel();
model.pointAt(world);

const nameOf = (tool) => tool.function.name;
const chars = (tools) => JSON.stringify(tools).length;
const shortCost = (tools) => Math.ceil(chars(tools) / SHORT_TOOLS_CHARS_PER_TOKEN);
const steady = (short, campaign = world.campaign(), images = false) => dmTurnTools(campaign, false, images, false, true, short);

// Every description of a list by its path in tool-short-text.ts.
function texts(tools) {
  const found = new Map();
  const walk = (schema, path) => {
    for (const [name, field] of Object.entries(schema?.properties ?? {})) {
      found.set(`${path}.${name}`, field.description ?? "");
      walk(field, `${path}.${name}`);
      walk(field.items, `${path}.${name}`);
    }
  };
  for (const tool of tools) {
    found.set(nameOf(tool), tool.function.description ?? "");
    walk(tool.function.parameters, nameOf(tool));
  }
  return found;
}

// ---- the list ----

const BOUNDS = new Set(["additionalProperties", "minimum", "maximum", "minItems", "maxItems", "minLength", "maxLength"]);
// A list with its words and its bounds taken off: names, fields, kinds,
// enums, required, nesting. A field that is itself called one of these stays.
function skeleton(value, inProperties = false) {
  if (Array.isArray(value)) return value.map((entry) => skeleton(entry));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, inner]) => inProperties || !(BOUNDS.has(key) || (key === "description" && typeof inner === "string")))
      .map(([key, inner]) => [key, skeleton(inner, key === "properties" && !inProperties)]),
  );
}

await test("The short list keeps every tool, field, kind, enum and required name, in order, and says each tool in words.", () => {
  const campaign = world.campaign();
  const everything = { ...campaign, storyArc: campaign.storyArc ?? { title: "Arc", beats: [] }, gameSettings: { ...campaign.gameSettings, worldSimulation: true, ambienceEnabled: true, companions: "full", relationships: "on", romance: "on" } };
  for (const [table, images] of [[campaign, false], [everything, true]]) {
    const whole = steady(false, table, images);
    const short = steady(true, table, images);
    assert.ok(whole.length >= 85, `the list holds both sides of a fight (${whole.length})`);
    assert.deepEqual(short.map(nameOf), whole.map(nameOf));
    assert.deepEqual(skeleton(short), skeleton(whole));
    assert.ok(short.every((tool) => tool.function.description), "a tool is offered with no word of what it does");
    assert.equal(JSON.stringify(steadyCompactTools(whole)), JSON.stringify(short), "the same list was cut to other bytes");
    assert.deepEqual(dmTurnTools(table, true, images, false, true, true), short, "the list differs in a fight");
    // Room on a 64K window, by the ratio that errs high.
    assert.ok(WINDOW - shortCost(short) >= MIN_STORY_ROOM_TOKENS + 4_000, `the short list is ${shortCost(short)} tokens`);
  }
});

await test("A field whose words are left off has said them earlier in the list, or is one tool-short-text.ts leaves to its name.", () => {
  const whole = texts(steady(false));
  const said = new Set();
  const bare = [];
  for (const [path, text] of texts(steady(true))) {
    const field = path.split(".").at(-1);
    if (text) said.add(field);
    else if (whole.get(path) && !said.has(field) && TOOL_SHORT_TEXT[path] !== "") bare.push(path);
  }
  assert.deepEqual(bare, []);
});

await test("Every short line stands for a description some table is offered, and is shorter than it.", () => {
  const known = new Map([...texts(steady(false, { ...world.campaign(), gameSettings: { ...world.campaign().gameSettings, worldSimulation: true, ambienceEnabled: true } }, true)), ...texts(steady(false))]);
  const unknown = Object.keys(TOOL_SHORT_TEXT).filter((path) => !known.has(path));
  assert.deepEqual(unknown, [], "lines of tool-short-text.ts that name no field: renamed or gone");
  const longer = Object.entries(TOOL_SHORT_TEXT).filter(([path, line]) => line.length >= known.get(path).length).map(([path]) => path);
  assert.deepEqual(longer, []);
});

// What the engine reads, or a call goes wrong without, as test-tool-
// descriptions.mjs holds for the compact cut.
const MUST_KEEP = {
  pc_attack: [/EVERY weapon attack and attack-roll spell/, /one call/, /readied/],
  "pc_attack.attacks.approach": [/out of melee reach/, /never/],
  "pc_attack.attacks.feature": [/by name/, /omit/],
  "pc_attack.attacks.weapon": [/unarmed strike/],
  "pc_attack.attacks.advantage": [/advantageSource 'other'/, /advantageReason/],
  "pc_attack.endTurn": [/then I end my turn/],
  start_encounter: [/no fight is running/],
  "start_encounter.ambush": [/'enemies'/, /'party'/],
  "start_encounter.from": [/'ahead'/, /'behind'/],
  add_enemies: [/BEFORE/],
  enemy_flees: [/BEFORE/],
  enemy_attack: [/own turn/, /Never request_roll/],
  aoe_damage: [/ONE call/, /casterCharacterId/],
  use_reaction: [/Counterspell BEFORE/],
  "apply_damage.source": [/Required on an enemy/, /'hazard'/, /'environment'/],
  "apply_damage.amount": [/character's own damage total/, /request_roll/, /dice/],
  request_roll: [/a character's own dice/],
  "request_roll.characterId": [/GAME STATE/, /never who a trap harms/],
  "request_roll.targetEnemyId": [/enemyId/, /no sheet/],
  "request_roll.against": [/condition/, /damage type/, /disease/, /dismount/, /'none'/],
  "request_roll.creature": [/type or humanoid race/, /'none'/],
  "check_notice.about": [/trap/, /secret door/, /'none'/],
  "modify_gold.coins": [/\bpp\b/, /\bgp\b/, /\bep\b/, /\bsp\b/, /\bcp\b/],
  "grant_item.items.additional": [/Only when/, /another/, /different source/],
  "modify_gold.additional": [/Only when/, /another/, /different source/],
  "grant_item.items.srdName": [/English/, /SRD or pack/, /omit/],
  "grant_item.items.tags": [/SRD or pack/, /\[\]/],
  "grant_item.items.worth": [/gold pieces/i, /no SRD or pack row/],
  "grant_item.items.spell": [/scroll/, /spell lists/],
  set_condition: [/duration/],
  "use_resource.variant": [/patient defense/, /step of the wind/],
  "take_action.enemyId": [/Dash/, /Disengage/, /Dodge/, /Escape/, /Search/, /Rally/],
  use_spell_slot: [/no sheet/, /onNpc/],
  shift_ground: [/moving part/, /server rolls/],
  faction_note: [/place, state, by/],
  "play_sting.cue": [/optionalStings/, /whole list/],
  "cast_at_enemy.variant": [/Polymorph/, /beast/, /any creature/],
  update_sheet: [/never a level/, /heal/, /modify_gold/, /set_condition/],
};
await test("What the engine reads survives in the short words.", () => {
  const short = texts(steady(true));
  // A field a list's entry repeats is written once (grant_item is ahead).
  for (const [path, facts] of Object.entries(MUST_KEEP)) {
    const text = short.get(path) || TOOL_SHORT_TEXT[path];
    assert.ok(text, `${path} says nothing`);
    for (const fact of facts) assert.match(text, fact, `${path} keeps ${fact}: ${text}`);
  }
});

await test("Every sound the short words name is one the table can play.", async () => {
  const { sceneStingIds } = await import("../src/lib/ambience/catalog.ts");
  const list = /or: (.+?)\. A cue/.exec(TOOL_SHORT_TEXT["play_sting.cue"])[1];
  const named = list.replace(/ \([^)]*\)/g, "").split(", ");
  assert.ok(named.length >= 20, `${named.length} cues read`);
  assert.deepEqual(named.filter((cue) => !sceneStingIds().includes(cue)), []);
});

// ---- the choice ----

await test("The short list is for a local narrator whose window holds it: whole words where there is room, a list per side where the operator asks for the full set.", () => {
  const base = { fullToolTokens: 28_500, leanToolTokens: 22_500, steadyToolTokens: 38_000, catalog: null, configuredOutputTokens: 16_384 };
  const at = (windowTokens, more = {}) => {
    const { toolProfile, steadyTools, shortTools, notes } = tuneForModel({ ...base, shortSteadyToolTokens: 26_600, windowTokens, ...more });
    return [toolProfile, steadyTools, shortTools, notes.length];
  };
  assert.deepEqual(at(65_536), ["full", true, true, 1]);
  assert.deepEqual(at(26_600 + MIN_STORY_ROOM_TOKENS), ["full", true, true, 1]);
  assert.equal(at(26_600 + MIN_STORY_ROOM_TOKENS - 1)[0], "lean", "a window the short list crowds");
  assert.deepEqual(at(38_000 + LOCAL_STEADY_ROOM_TOKENS), ["full", true, false, 0], "a window with room for the whole words was given the short ones");
  assert.deepEqual(at(38_000 + LOCAL_STEADY_ROOM_TOKENS - 1), ["full", true, true, 1]);
  assert.deepEqual(at(65_536, { env: { toolProfile: "full" } }), ["full", false, false, 0], "DM_TOOL_PROFILE=full did not put the two lists back");
  assert.deepEqual(at(65_536, { env: { leanTools: "0" } }), ["full", false, false, 0]);
  assert.deepEqual(at(65_536, { env: { leanTools: "1" } }).slice(0, 3), ["lean", false, false]);
  assert.deepEqual(at(65_536, { shortSteadyToolTokens: undefined }), ["full", false, false, 0], "a hosted narrator");
  assert.deepEqual(at(65_536, { parameters: 9e9 }).slice(0, 3), ["compact", false, false]);
});

await test("A real table on a local 64K narrator gets it, is charged for it, and a hosted one does not.", () => {
  const campaign = world.campaign();
  const tuning = dmTurnTuning(campaign);
  assert.deepEqual([tuning.toolProfile, tuning.steadyTools, tuning.shortTools], ["full", true, true]);
  assert.equal(dmTurnToolTokens(campaign), shortCost(steady(true)));
  const hosted = { ...campaign, settings: { ...campaign.settings, customBaseUrl: "https://api.openai.com/v1" } };
  assert.equal(dmTurnTuning(hosted).shortTools, false, "a hosted narrator was given the short list");
});

await test("The narrator's own count decides where it gives one: a list it counts past the window's room is not used.", async () => {
  const counting = await fakeModel({ counts: { share: 1 } });
  const other = await openWorld({ gameSettings: { ttsEnabled: false } });
  counting.pointAt(other);
  try {
    // Four characters a counted token, the tools at their whole JSON.
    await measureTurnTools(other.campaign());
    const list = steady(true, other.campaign());
    assert.ok(Math.abs(dmTurnToolTokens(other.campaign()) - chars(list) / 4) < 200, "the turn is not charged the narrator's count");
    assert.equal(dmTurnTuning(other.campaign()).shortTools, true);
    forgetToolCosts();
    counting.counts.share = 2;
    await measureTurnTools(other.campaign());
    assert.equal(dmTurnTuning(other.campaign()).shortTools, false, "a list counted at 44K tokens was squeezed into a 64K window");
  } finally {
    forgetToolCosts();
    counting.close();
  }
});

// ---- real turns ----

const names = (request) => (request.tools ?? []).map(nameOf);
const head = (request) => request.messages[0].content;
const same = (request, first, when) => {
  assert.equal(JSON.stringify(request.tools), JSON.stringify(first.tools), `the tools changed ${when}`);
  assert.equal(head(request), head(first), `the rules changed ${when}`);
};

await test("Before a fight, through its start with an enemy up, in it, at its end and after it, every call is sent the same tools and rules.", async () => {
  await settleQueue(world.campaignId);
  model.script([reply({ text: "The barn door hangs open on one hinge." })]);
  await model.turn(world, "I look the barn over.", alden.id, alden.userId);
  const [first] = model.requests;
  assert.ok(names(first).includes("start_encounter") && names(first).includes("enemy_attack"), "the list lacks a side");
  assert.equal(new Set(names(first)).size, names(first).length, "a tool is named twice");

  const attack = held(reply());
  world.dice(20, 1);
  model.script([
    reply({ calls: [call("start_encounter", { enemies: [{ monster: "goblin", name: "Loft Goblin" }], distanceFeet: 5 })] }),
    attack.entry,
    reply({ text: "The goblin's blade whistles past Alden's ear." }),
  ]);
  const turn = model.turn(world, "I climb into the loft.", alden.id, alden.userId);
  const until = Date.now() + 30_000;
  while ((model.requests.length < 2 || !world.enemies().length) && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const [goblin] = world.enemies();
  assert.ok(goblin, "no fight started");
  attack.entry.calls = [call("enemy_attack", { enemyId: goblin.id, targetCharacterId: alden.id })];
  world.clearDice();
  world.dice(2);
  attack.release();
  await turn;
  world.clearDice();
  assert.equal(model.requests.length, 3);
  for (const request of model.requests) same(request, first, "with the fight's start");
  const begun = model.requests[1].messages.filter((message) => String(message.content).startsWith("[GAME STATE UPDATE] A fight has begun."));
  assert.equal(begun.length, 1, "the call that plays the goblin was not told the fight's rules");

  // A second fight, asked for in this one, is the server's to refuse.
  model.script([
    reply({ calls: [call("start_encounter", { enemies: [{ monster: "goblin" }] })] }),
    reply({ text: "Alden keeps the goblin at sword's length." }),
  ]);
  await model.turn(world, "I hold my ground.", alden.id, alden.userId);
  for (const request of model.requests) same(request, first, "within the fight");
  assert.ok(model.results(model.requests[1]).at(-1).result.error, "a second fight was not refused");
  assert.equal(world.enemies().length, 1);

  const live = world.enemies()[0];
  kit.setEnemy(live.id, { maxHp: 3, currentHp: 3 });
  kit.place(alden.id, 5, 5);
  kit.place(live.id, 5, 6);
  world.dice(15, 4);
  model.script([
    reply({ calls: [call("pc_attack", { characterId: alden.id, attacks: [{ targetEnemyId: live.id, weapon: "Longsword" }] })] }),
    reply({ text: "The goblin drops from the rafter and lies still." }),
  ]);
  await model.turn(world, "I cut it down.", alden.id, alden.userId);
  world.clearDice();
  assert.equal(world.encounter(), null, "the fight did not end");
  for (const request of model.requests) same(request, first, "with the fight's end");

  // Out of a fight an enemy's blow and a hero's are refused too.
  model.script([
    reply({ calls: [call("pc_attack", { characterId: alden.id, attacks: [{ targetEnemyId: live.id, weapon: "Longsword" }] })] }),
    reply({ text: "Dust settles in the loft." }),
  ]);
  await model.turn(world, "I catch my breath.", alden.id, alden.userId);
  for (const request of model.requests) same(request, first, "after the fight");
  assert.ok(model.results(model.requests[1]).at(-1).result.error, "a blow with no fight was not refused");
});

await test("What is sent ahead between turns is the turn's own list and rules.", async () => {
  await settleQueue(world.campaignId);
  const { warmNextTurnFor } = await import("../src/lib/dm/turn-finalize.ts");
  process.env.DM_TURN_WARMUP = "1";
  try {
    // A narrator that holds nothing yet, as after a restart.
    globalThis.__odmTurnHeads?.clear();
    model.script([]);
    warmNextTurnFor(world.campaignId);
    await globalThis.__odmTurnWarmups?.get(world.campaignId)?.done;
    const ahead = model.requests.at(-1);
    assert.match(String(ahead?.messages[1]?.content), /The table is reading/, "nothing was sent ahead");
    model.script([reply({ text: "The loft is still." })]);
    await model.turn(world, "I look the loft over.", alden.id, alden.userId);
    same(model.requests[0], ahead, "between the warm-up and the turn");
  } finally {
    process.env.DM_TURN_WARMUP = "0";
  }
});

await test("A long campaign's prompt fits a 64K window with 12K tokens for the transcript and the turn's calls, and the transcript has its whole ceiling.", async () => {
  await settleQueue(world.campaignId);
  await kit.endFight();
  const campaigns = await import("../src/lib/db/campaigns.ts");
  const { insertCampaignMessage } = await import("../src/lib/db/messages.ts");
  for (let index = 0; index < 3; index += 1) {
    world.addHero({ name: `Companion ${index}`, class: ["wizard", "cleric", "rogue"][index], level: 5, maxHp: 30, equipment: Array.from({ length: 12 }, (_, item) => ({ name: `Curio ${index}-${item}`, qty: 1 })), backstory: "Raised by the river wardens, sworn to find the drowned bell. ".repeat(20) });
  }
  for (let index = 0; index < 160; index += 1) {
    const dm = index % 2 === 1;
    insertCampaignMessage({
      campaignId: world.campaignId,
      seq: campaigns.allocateSeq(world.campaignId),
      authorType: dm ? "dm" : "player",
      ...(dm ? {} : { userId: alden.userId, characterId: alden.id }),
      content: `(${index}) ${"The rain drums on the slate roof while the lantern gutters, and somewhere below the bell tolls once more. ".repeat(dm ? 8 : 2)}`,
    });
  }
  model.script([reply({ text: "The bell falls silent." })]);
  await model.turn(world, "I listen for the bell.", alden.id, alden.userId);
  // The turn's own call: closing a chapter asks the model with no tools.
  const sent = model.requests.find((request) => request.tools?.length);
  const isTale = (message) => /^(\[Alden Veyr[^\]]*\] )?\(\d+\) The rain/.test(String(message.content));
  const size = (request) => {
    const history = request.messages.filter(isTale).reduce((sum, message) => sum + message.content.length, 0) / 4;
    const messages = request.messages.reduce((sum, message) => sum + String(message.content ?? "").length, 0) / 4;
    return { history: Math.round(history), fixed: Math.round(messages - history), tools: shortCost(request.tools) };
  };
  const reserve = responseReserveTokens(WINDOW);
  const { tools, fixed, history } = size(sent);
  const room = WINDOW - reserve - tools - fixed;
  console.log(`[steady-compact] tools ${tools} (${sent.tools.length}), rules and state ${fixed}, reply reserve ${reserve}: ${room} left, of which the transcript took ${history} (its ceiling is ${HISTORY_MAX_TOKENS})`);
  assert.ok(room >= 12_000, `only ${room} tokens are left for the transcript and the turn's calls`);
  assert.ok(history >= HISTORY_MAX_TOKENS * 0.9 && history <= room, `the transcript got ${history} tokens`);
  // And at a played table, whose rules and state come to about 19K tokens.
  assert.ok(WINDOW - reserve - 19_000 - shortCost(steady(true)) >= 11_500, "a played table's room");
  if (process.env.SHOW_PROMPT) {
    fs.writeFileSync(process.env.SHOW_PROMPT, JSON.stringify({ whole: steady(false), short: steady(true), sent: sent.tools, history: sent.messages.filter(isTale).map((m) => m.content).join("\n"), fixed: sent.messages.filter((m) => !isTale(m)).map((m) => m.content).join("\n") }));
  }
});

model.close();
await finish();
