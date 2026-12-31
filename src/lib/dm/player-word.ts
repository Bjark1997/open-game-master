// A player character acts on their own turn when their player says so
// (issue 17: a character that attacked with no command given). The DM turn
// that opens a character's turn often has no word from its player (another
// player pressed End Turn, a wake), and the AI used to play the turn for
// them. So for the AI DM, every call that spends a character's turn (an
// attack, a spell they cast, an action, an item, a feature) or ends it is
// refused while it is that character's own turn and their player has not
// spoken in the input this DM turn answers. An absent player's turn is the lead's to
// skip (skipCurrentTurn), not the AI's to play. Companions are the AI's to
// play, unless a player commands one (src/lib/dm/companion-command.ts): then
// it waits for them the same way. Reactions and anything off the character's
// turn never come here.
// A person at the console keeps a free hand, as with every correction
// (src/lib/dm/enemy-turn-order.ts is the same rule for enemies).

import type { DmTurn } from "@/lib/db/dm-turns";
import { getCampaignById } from "@/lib/db/campaigns";
import { getActiveEncounter } from "@/lib/db/encounters";
import { listRecentMessages } from "@/lib/db/messages";
import { getParty } from "@/lib/db/party";
import { getSheetById, listSheets } from "@/lib/db/sheets";
import { canAct } from "@/lib/dm/can-act";
import { aiPlaysSheet, borrowerNow } from "@/lib/dm/companion-command";
import { gearLeaving, lentGearRefusal } from "@/lib/lent-character-logic";
import { claimedBy } from "@/lib/dm/narration-slot";
import { releasesReadiedOffTurn } from "@/lib/dm/held-turn";
import { isNarration, saidAloud } from "@/lib/dm/ooc-question";
import { resolveSheetRef } from "@/lib/dm/rolls";
import type { CharacterSheet } from "@/lib/schemas/sheet";
import type { ToolError } from "@/lib/dm/tool-errors";
import type { Campaign } from "@/lib/db/campaigns";
import { listEnemies } from "@/lib/db/encounters";
import { englishAttacks, movedUnstatedRefusal, statesNoGoing, askedBuyRefusal, boughtAlreadyRefusal, askedCloseRefusal, lookedOnlyRefusal, lookedGiftRefusal, lookedLootRefusal, onlyLooks, onlyLooksNotAsks, onlyProposes, onlyTalks, askedDeedRefusal, askedSpendRefusal, askedSwayRefusal, partySwayRefusal, deedCheck, heldOff, heldOffRefusal, heldRefusal, onlyAsked, onlyAskedAbout, onlySpoke, readPlayerWord, spokenDeedRefusal, speechNoDeedRefusal, forceUnaskedRefusal, unaskedRefusal, weaponNamedElsewhereRefusal, type PlayerWord } from "@/lib/dm/player-word-logic";
import { keptWordReading, readWords } from "@/lib/dm/player-word-read";
import { matchWeapon } from "@/lib/srd/weapons";
import { contentName } from "@/lib/content/names";
import { localeOfTableLanguage } from "@/lib/i18n/locale";
import type { WordReading } from "@/lib/dm/player-word-logic";
import { utilityOnAgentProgram } from "@/lib/dm/model";
import { TALK_ONLY_CUE } from "@/lib/dm/dialogue-turn-logic";
import { LEAD_NOTE_PREFIX } from "@/lib/campaign-types";
import { englishEndsTurn } from "@/lib/dm/claims-logic";
import { declaresDeedInWords, declaresWalkInWords, turnEndInWords } from "@/lib/dm/turn-end-words-logic";
import { asksForCheck } from "@/lib/dm/asked-check-logic";
import { rollingBeat } from "@/lib/dm/item-claims-logic";
import { textKey, words as wordsOf } from "@/lib/language/text-logic";
import { listAuditSince } from "@/lib/db/sheet-audit";

// The character's own words since the DM last spoke, table talk and
// reactions aside. A reaction card answers a hit in somebody else's turn
// (Shield, Uncanny Dodge): it says nothing of what the character does with
// a turn of their own. Counted, the hero up next who answered a hit in the
// enemies' pass had "declared", so the AI was let play that turn for them and
// the narration's hand-off moved it on unplayed (issue 685).
//
// `until` is when the DM turn asking began: a line posted after it was not
// in the prompt that turn answers. It is the next turn's, as a card played
// while a turn narrates is (turn.ts cardsToSettle).
function ownWordsSinceDm(campaignId: string, characterId: string, until?: string) {
  return wordsSinceDm(campaignId, until).filter((message) => message.characterId === characterId);
}

// Every line since the DM last spoke. An out-of-character answer in between
// leaves the move standing.
function sinceDm(campaignId: string) {
  const messages = listRecentMessages(campaignId, 50);
  return messages.slice(messages.findLastIndex(isNarration) + 1);
}

// Every player's words since the DM last spoke, table talk and reactions
// aside (ownWordsSinceDm says why a reaction is left out).
function wordsSinceDm(campaignId: string, until?: string) {
  const began = until ? Date.parse(until) : Number.NaN;
  return sinceDm(campaignId).filter(
    (message) =>
      message.authorType === "player" &&
      !message.content.startsWith("(ooc)") &&
      message.intent?.card !== "reaction" &&
      !(Date.parse(message.createdAt) > began),
  );
}

// Whether the character's player sent another move after the DM turn that
// began at `since` (issue 1103): a card from the Hand, or a line that is more
// than speech. The reply under way never read it, so that reply ends nothing
// of the turn it belongs to. The server takes a move sent while the GM is
// answering and owes it a turn of its own (loop.ts requestDmTurn); ended
// here, the fight moved on, and the move came back as "the fight moved on
// before the GM answered it" or was answered on somebody else's turn. Table
// talk, a reaction's answer and a word said in character keep nothing open.
//
// Told by the place the turn's narration holds (narration-slot.ts): the
// first thing posted while a turn runs makes it claim one, and every line
// after has a later seq. When the turn's row was made says less: a turn a
// program or a person's cover drives answers lines posted after it.
export function sentMeanwhile(campaignId: string, characterId: string, turnId: string): boolean {
  const claimed = claimedBy(campaignId, turnId);
  if (claimed === null) {
    return false;
  }
  return listRecentMessages(campaignId, 50).some(
    (message) =>
      message.authorType === "player" &&
      message.characterId === characterId &&
      message.seq > claimed &&
      !message.content.startsWith("(ooc)") &&
      message.intent?.card !== "reaction" &&
      !message.cardReturned &&
      (Boolean(message.intent?.card) || !saidAloud(message.content)),
  );
}

// What the character's player's words since the DM last spoke let the AI do
// with their turn (src/lib/dm/player-word-logic.ts): whether they declare an
// action, and whether they keep the character where they stand. A line
// written before the running fight began counts only when it names
// something done in it; a line that only asks counts for nothing; at a table
// in another language the words are read by the utility model first
// (prepareWordFor).
export function playerWord(campaignId: string, characterId: string, until?: string): PlayerWord {
  const lines = ownWordsSinceDm(campaignId, characterId, until);
  if (!lines.length) {
    return readPlayerWord([], { fightStartedAt: null, english: true, names: [], read: null });
  }
  const campaign = getCampaignById(campaignId);
  const english = (campaign?.gameSettings.tableLanguage ?? "english") === "english";
  const encounter = getActiveEncounter(campaignId);
  const fight = encounter && encounter.kind !== "scene" ? encounter : null;
  const sheet = getSheetById(characterId);
  const names = [
    ...(fight ? listEnemies(fight.id).filter((enemy) => enemy.status === "alive").map((enemy) => enemy.displayName) : []),
    ...(sheet?.spellcasting ? [...sheet.spellcasting.prepared, ...sheet.spellcasting.known, ...sheet.spellcasting.cantrips] : []),
  ];
  const text = lines.filter((line) => !line.intent?.card).map((line) => line.content).join("\n\n");
  const read = !english && campaign && text.trim() ? keptWordReading(campaign, text) : null;
  return readPlayerWord(
    lines.map((line) => ({ content: line.content, createdAt: line.createdAt, card: line.intent?.card ?? null })),
    { fightStartedAt: fight?.createdAt ?? null, english, names, read },
  );
}

// Whether the character's player asked for something in the input this DM
// turn answers. A token never walks on a turn its player did not speak in
// (issue 17: a token that moved with no input).
export function declaredThisTurn(campaignId: string, characterId: string): boolean {
  return playerWord(campaignId, characterId).declares;
}

// The refusal of a walk for a player's character whose player keeps them
// where they stand, or null. The AI's turn only: the console keeps its free
// hand. Asked before anything is spent (`tail` says so).
export function walkHeld(campaignId: string, actor: Pick<DmTurn, "actor"> | null, sheet: Pick<CharacterSheet, "id" | "name">, tail?: string): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const full = getSheetById(sheet.id);
  if (!campaign || !full || aiPlaysSheet(campaign, full)) {
    return null;
  }
  const word = playerWord(campaignId, sheet.id);
  return word.holds ? { error: heldRefusal(sheet.name, word.holdQuote, tail), retry: true } : null;
}

// The refusal of a roll to sway someone (social_check, or a Persuasion,
// Deception or Intimidation check) for a player's character whose player
// only asked a question or listened since the DM last spoke, or null. In a
// fight or out of one: a player asked a companion something, and the AI
// rolled Persuasion against a DC for an attempt they never made (0.34.1
// report); a player sat down and said "I'm all ears", and the AI rolled
// Persuasion toward the one talking (issue #896).
// The AI's turn only, and never a character the AI plays; asked before
// anything is rolled or spent.
// `skill`: the check the call rolls; a question that asks for it by name is
// a request (player-word-logic.ts asksForCheck).
export function swayUnasked(campaignId: string, actor: Pick<DmTurn, "actor"> | null, sheet: Pick<CharacterSheet, "id" | "name">, skill?: string): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const full = getSheetById(sheet.id);
  if (!campaign || !full || aiPlaysSheet(campaign, full)) {
    return null;
  }
  const lines = ownWordsSinceDm(campaignId, sheet.id).map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  // Or the reader's kept reading says they only asked someone something, in
  // any language (r54: a question put to the companion rolled Persuasion
  // against him for the player); an unknown reading changes nothing.
  const reading = lines.length && !lines.some((line) => line.card) ? keptWordReading(campaign, wordsSinceDm(campaignId).map((line) => line.content).join("\n\n")) : null;
  const onlyAsking = reading?.asks === true && reading.acts === false && !reading.attacks && !reading.moves && !reading.buys;
  return onlyAsked(lines, english, skill) || onlyAsking ? { error: askedSwayRefusal(full.name), retry: true } : null;
}

// A roll for a player's character to sway a companion of their own party
// (r63 bench: 32 of 65 German talk turns rolled "Bjark · Persuasion toward
// Kael" for a plan put to Kael or his opinion asked, and Kael's answer then
// went against the dice). A companion has their own opinion of a plan and
// answers it in their own voice, so the AI narrator's roll, by social_check,
// a relationship beat that rolls or a request_roll to sway that names them,
// is refused, rolling nothing, while the character's own lines since the GM
// spoke only put a plan forward or ask: the reading's asks, or the server's
// own words for a proposal or a question (onlyTalks, onlyAsked). A player
// who presses, argues, bargains, lies or uses force is making the attempt,
// as with anyone (askedSwayRefusal), and so is one with a Hand card, one who
// asks for the check (asksForCheck) or one whose reading says they act. The
// reading is of the whole table's lines, so it counts only when they are all
// this character's: another player's deed is not theirs. A player who wrote
// nothing is not this, nor the console, nor a hero the AI plays.
export function partySwayUnasked(
  campaignId: string,
  actor: Pick<DmTurn, "actor"> | null,
  sheet: Pick<CharacterSheet, "id" | "name">,
  companion: string,
  skill: string | undefined,
): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const full = getSheetById(sheet.id);
  if (!campaign || !full || aiPlaysSheet(campaign, full)) {
    return null;
  }
  const own = ownWordsSinceDm(campaignId, sheet.id);
  if (!own.length || own.some((line) => line.intent?.card)) {
    return null;
  }
  const text = own.map((line) => line.content).join("\n");
  if (asksForCheck(text, skill)) {
    return null;
  }
  const language = campaign.gameSettings.tableLanguage ?? "english";
  const plain = own.map((line) => ({ content: line.content, card: null }));
  const table = wordsSinceDm(campaignId);
  const reading = table.every((line) => line.characterId === sheet.id) ? keptWordReading(campaign, table.map((line) => line.content).join("\n\n")) : null;
  if (reading && (reading.acts || reading.attacks === true)) {
    return null;
  }
  const proposesOrAsks = (reading?.asks === true && !reading.acts) || onlyTalks(plain, language) || onlyAsked(plain, language === "english", skill);
  return proposesOrAsks ? { error: partySwayRefusal(full.name, companion), retry: true } : null;
}

// A question spends nothing (audit of 2026-12-06, B5): out of a fight, the
// AI's use of an item or a feature for a player's character is refused while
// every line any player wrote since the GM last spoke only asks or listens,
// that character's player wrote one, and none asks leave to do it. In a fight
// the character's own turn is held to its words by characterCallUnasked.
export function spendUnasked(campaignId: string, actor: Pick<DmTurn, "actor"> | null, sheet: Pick<CharacterSheet, "id" | "name">): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const full = getSheetById(sheet.id);
  const encounter = getActiveEncounter(campaignId);
  if (!campaign || !full || aiPlaysSheet(campaign, full) || leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  if (!lines.some((line) => line.characterId === sheet.id)) {
    return null;
  }
  return onlyAskedAbout(lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null })), english) ? { error: askedSpendRefusal(full.name), retry: true } : null;
}

// A state change for a character whose player only looked or asked is
// refused (Jan's hole case: "Ich schaue mir das Loch an" must only describe).
// A refusal at call time, the tool list never changes, so the prompt cache
// holds. Out of a fight only; in one characterCallUnasked holds the turn.
export function lookedOnly(campaignId: string, actor: Pick<DmTurn, "actor"> | null, sheet: Pick<CharacterSheet, "id" | "name"> | null): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const full = sheet ? getSheetById(sheet.id) : null;
  const encounter = getActiveEncounter(campaignId);
  if (!campaign || !sheet || !full || leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  // The table's lines, whichever character the call names: a count by one
  // player pays nobody, neither the companion nor another player's hero (play
  // run 38 K5#32/K5#39: Sera's gold was held, Murga's +10 and +20 went
  // through on the reader's send-back).
  const lines = wordsSinceDm(campaignId);
  if (!lines.length) {
    return null;
  }
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  const said = lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  const text = lines.map((line) => line.content).join("\n\n");
  const reading = english || said.some((line) => line.card) ? null : keptWordReading(campaign, text);
  if (!onlyLooks(said, english, reading?.looks === true)) {
    return null;
  }
  return { error: lookedOnlyRefusal(full.name), retry: true };
}

// A chapter close or an XP award answers a deed, never a question or a look:
// refused while every line any player wrote since the GM last spoke only asks
// or looks (and one was written). The same reading as lookedOnly, for the whole
// table instead of one character; at another table's language the utility
// model's kept reading (prepareWordFor) says whether it only looks. Out of a
// fight only, never the lead's direction or a person at the console. Whether a
// recorded reason backs a beat is the caller's to say (ai-gate.ts beatClosedUnasked).
export function closeUnasked(campaignId: string, actor: Pick<DmTurn, "actor"> | null): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const encounter = getActiveEncounter(campaignId);
  if (!campaign || leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  const said = lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  const reading = english || !said.length || said.some((line) => line.card) ? null : keptWordReading(campaign, lines.map((line) => line.content).join("\n\n"));
  // Or the one reading finds no deed in the lines: a suggestion, an agreement
  // to someone's proposal, speech (r55: a look and a torch lit closed the
  // chapter and paid 30 XP). No reading kept: never held on uncertainty.
  const noDeed = Boolean(reading) && reading?.acts === false && !reading.attacks && !reading.moves && !reading.buys && !reading.ends;
  return onlyAsked(said, english) || onlyLooks(said, english, reading?.looks === true) || onlyProposes(said) || noDeed ? { error: askedCloseRefusal(), retry: true } : null;
}

// The players' words a turn answers, taken when the turn begins (the GM's
// own lines are posted after, so the words since the GM last spoke are gone by
// the time the turn's chapter check runs), or null when nothing holds the turn
// to them: not the AI's, no player line, a Hand card, the lead's direction, a
// fight. closeUnasked holds the model's own calls; this holds the server's own
// closing paths (the beat judges and the close at the message floor), which no
// call of the model passes through (play test r33: a shop line, a look and a
// count each closed the chapter and paid its XP).
export type WordsSnapshot = { english: boolean; said: { content: string; card: string | null }[] };

export function wordsSnapshot(campaignId: string, actor: Pick<DmTurn, "actor"> | null): WordsSnapshot | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const encounter = getActiveEncounter(campaignId);
  if (!campaign || leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const said = wordsSinceDm(campaignId).map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  if (!said.length || said.some((line) => line.card)) {
    return null;
  }
  return { english: (campaign.gameSettings.tableLanguage ?? "english") === "english", said };
}

// Whether the snapshot's lines only asked, looked or did nothing (the reading
// closeUnasked and buyUnasked use). At another table's language the utility
// model's reading of the lines, kept per text: read here only when a close or a
// judge is about to be decided, so an ordinary turn pays nothing for it.
export async function snapshotAsksOnly(campaign: Campaign, snapshot: WordsSnapshot | null): Promise<boolean> {
  if (!snapshot) {
    return false;
  }
  if (onlyProposes(snapshot.said)) {
    return true;
  }
  if (snapshot.english) {
    return onlyAsked(snapshot.said, true) || onlyLooks(snapshot.said, true, false);
  }
  const text = snapshot.said.map((line) => line.content).join("\n\n");
  const reading = keptWordReading(campaign, text) ?? (await readWords(campaign, text).catch(() => null));
  return onlyAsked(snapshot.said, false) || onlyLooks(snapshot.said, false, reading?.looks === true) || reading?.acts === false;
}

// A purchase answers a line that says the player buys, never one that only
// asks, looks or haggles (play tests K6 and K7: "Gebt Ihr mir das Seil für die
// Hälfte?" bought the rope at the full price, and the next "Ich kaufe das Seil"
// bought a second). Refused with retry while every line any player wrote since
// the GM last spoke only asks or looks (the reading closeUnasked uses, so the
// same words and at another table's language the same kept reading), or the
// reader found no deed in them (acts false). A deed line, the lead's direction,
// a fight and a person at the console are as before. No line at all is not this:
// the world may sell a hero a thing nobody asked for.
export function buyUnasked(campaignId: string, actor: Pick<DmTurn, "actor"> | null): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const encounter = getActiveEncounter(campaignId);
  if (!campaign || leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  if (!lines.length) {
    return null;
  }
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  const said = lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  const reading = english || said.some((line) => line.card) ? null : keptWordReading(campaign, lines.map((line) => line.content).join("\n\n"));
  const noBuy = onlyAsked(said, english) || onlyLooks(said, english, reading?.looks === true) || (!english && (reading?.acts === false || reading?.buys === false));
  return noBuy ? { error: askedBuyRefusal(), retry: true } : null;
}

// One buy line buys a thing once: the refusal of a purchase of an item the
// character already bought (an unreverted purchase in the sheet audit) at or
// after the newest line the players wrote since the GM last spoke, or null.
// A new line that says to buy more comes after the first purchase and opens
// the way again. `items`: the names the call buys.
export function boughtAlready(campaignId: string, actor: Pick<DmTurn, "actor"> | null, sheet: Pick<CharacterSheet, "id" | "name">, items: readonly string[]): ToolError | null {
  if (actor?.actor !== "ai" || !items.length) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  // The newest line that does more than ask or look is the one that bought: a
  // question asked after it opens nothing.
  const english = (getCampaignById(campaignId)?.gameSettings.tableLanguage ?? "english") === "english";
  const newest = lines.findLast((line) => !onlyAsked([{ content: line.content, card: line.intent?.card ?? null }], english) && !onlyLooks([{ content: line.content, card: line.intent?.card ?? null }], english)) ?? lines.at(-1);
  if (!newest) {
    return null;
  }
  const wanted = new Set(items.map((item) => textKey(item)));
  const bought = listAuditSince(campaignId, newest.createdAt).find(
    (entry) => entry.kind === "purchase" && !entry.revertedAt && entry.characterId === sheet.id && entry.delta.action === "buy" && wanted.has(textKey(String(entry.delta.item ?? ""))),
  );
  return bought ? { error: boughtAlreadyRefusal(sheet.name, String(bought.delta.item)), retry: true } : null;
}

// The refusal of a deed's check (a climb, a leap, a sneak: player-word-logic.ts
// deedCheck) that no one at the table chose, or null: every line any player
// wrote since the DM last spoke only asks or listens, and a character the
// check is for wrote one of them. Issue 1189: "How do we get up there?" was
// answered with the party climbing and a roll for each of them. A question
// is answered from what the characters see and know, and the players then
// choose what to try. One player's "We climb" is everyone's choice, and so is
// the lead's direction; a character whose player said nothing may still be
// forced to a check by the scene. In a fight or out of one, for the AI's
// turn only and never a character the AI plays; asked before anything is
// rolled.
export function deedUnasked(campaignId: string, actor: Pick<DmTurn, "actor"> | null, sheets: readonly Pick<CharacterSheet, "id" | "name">[], skill?: string): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  if (!campaign || leadDirected(campaignId)) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  const asked = onlyAsked(lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null })), english, skill);
  // Or they only spoke, in words the reader found no deed in (spokenOnly).
  // With no reading kept (the reader failed) the check goes ahead as before.
  const spoken = asked ? null : spokenOnly(campaign, skill);
  if (!asked && !(spoken && keptWordReading(campaign, spoken)?.acts === false)) {
    return null;
  }
  const askers = sheets.filter((sheet) => {
    const full = getSheetById(sheet.id);
    return full && !aiPlaysSheet(campaign, full) && lines.some((line) => line.characterId === sheet.id);
  });
  const names = askers.map((sheet) => sheet.name);
  return askers.length ? { error: asked ? askedDeedRefusal(names) : spokenDeedRefusal(names), retry: true } : null;
}

// The refusal of the AI's move_party while every player line since the GM
// spoke only asks, listens or greets and one says they are not going yet, or
// null (player-word-logic.ts heldOff, issue 1320: "May we go in? We are not
// going in just yet." had the party walked inside). The lead's direction is
// the table's choice, and a person at the console keeps a free hand.
export function moveHeldOff(campaignId: string, actor: Pick<DmTurn, "actor"> | null): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  if (!campaign || leadDirected(campaignId)) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  if (!heldOff(lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null })), english)) {
    return null;
  }
  const names = [...new Set(lines.map((line) => (line.characterId ? getSheetById(line.characterId)?.name : undefined)).filter((name): name is string => Boolean(name)))];
  return { error: heldOffRefusal(names), retry: true };
}

// The refusal of the AI's move_party while no player line since the GM spoke
// says the party goes or arrives (play test r32: "Ich durchsuche das Lager"
// had the party moved). English by a conservative reading of the lines
// (statesNoGoing); another language only when the utility model's kept
// reading says moves=false (prepareWordFor reads it first), an unknown
// reading lets the move through. No line at all, a Hand card, the lead's
// direction, a fight and a person at the console are not held.
export function moveUnstated(campaignId: string, actor: Pick<DmTurn, "actor"> | null): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const encounter = getActiveEncounter(campaignId);
  if (!campaign || leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  if (!lines.length || lines.some((line) => line.intent?.card)) {
    return null;
  }
  // The one reading says the players only talked, asked, suggested or agreed
  // to someone's proposal (r55: "ich würde vorschlagen wir gehen direkt zum
  // turm" moved the party twice because a verb of going and a place stood in
  // it): that decides, in every language, before any stem or other read.
  const talked = keptWordReading(campaign, lines.map((line) => line.content).join("\n\n"));
  if (talked?.moves === false && declaresNoDeed(talked)) {
    return { error: movedUnstatedRefusal(), retry: true };
  }
  // The turn's parting read, an independent reading of the same lines, found
  // someone walking somewhere ("Ich gehe zum Händler und frage ..."): that
  // states going whatever the word reading made of it. Kept by readParting
  // as the turn opened, never asked for again here.
  const walked = getParty(campaignId).walk;
  if (walked !== null && walked >= Math.max(...lines.map((line) => line.seq))) {
    return null;
  }
  const language = campaign.gameSettings.tableLanguage ?? "english";
  const english = language === "english";
  // The words themselves say the party walks somewhere, with a verb of going
  // and a place (German stems), when the reader says no or no parting read ran
  // (one character at the table).
  if (declaresWalkInWords(lines.map((line) => line.content).join("\n"), language)) {
    return null;
  }
  const said = lines.map((line) => ({ content: line.content, card: null }));
  const reading = english ? null : keptWordReading(campaign, lines.map((line) => line.content).join("\n\n"));
  // A line that only looks goes nowhere, whatever the reader made of moving.
  const held = english ? statesNoGoing(said) || onlyLooks(said, true, false) : reading?.moves === false || onlyLooks(said, false, reading?.looks === true);
  return held ? { error: movedUnstatedRefusal(), retry: true } : null;
}

// Coin or loot the server pays by itself (roll_treasure) answers something
// found, never a look or a count of what one holds (play test r32: "Ich
// zähle mein Gold." paid 90 gold each). Refused while every line since the GM
// spoke only looks; the same reading as closeUnasked, own words.
export function lootLookedOnly(campaignId: string, actor: Pick<DmTurn, "actor"> | null): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const encounter = getActiveEncounter(campaignId);
  if (!campaign || leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  const said = lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  const reading = english || !said.length || said.some((line) => line.card) ? null : keptWordReading(campaign, lines.map((line) => line.content).join("\n\n"));
  return said.length && onlyLooks(said, english, reading?.looks === true) ? { error: lookedLootRefusal(), retry: true } : null;
}

// A thing handed over (grant_item) answers a find, a taking or a question,
// never a pure look or a count of what one holds (play run 38: "Ich zähle
// nach, wie viel Gold ich habe." and a silver amulet appeared for two heroes).
// Refused only while every line since the GM spoke only looks or counts;
// a question stays free, so a person may hand something over in answer.
export function giftLookedOnly(campaignId: string, actor: Pick<DmTurn, "actor"> | null): ToolError | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const encounter = getActiveEncounter(campaignId);
  if (!campaign || leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  const said = lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  const reading = english || !said.length || said.some((line) => line.card) ? null : keptWordReading(campaign, lines.map((line) => line.content).join("\n\n"));
  return said.length && onlyLooksNotAsks(said, english, reading?.looks === true) ? { error: lookedGiftRefusal(), retry: true } : null;
}

// The item reader's claims once the table's lines are weighed: while every line
// since the GM spoke only looks or counts (giftLookedOnly), a gain of coin or
// of a thing the narration tells ("Vierzehn Goldmünzen klappern in deiner
// Hand") is the count told back, not a find. The gate would refuse the call
// anyway, so it neither sends the narrator back nor is booked (play run 38
// K1#27, K2#32, K5#39, K6#26). After a search, a taking or a question every
// claim stands as before.
export function withoutLookedGains<T extends { change: string }>(campaignId: string, actor: Pick<DmTurn, "actor"> | null, claims: readonly T[]): T[] {
  return claims.some((claim) => claim.change === "gains") && giftLookedOnly(campaignId, actor) ? claims.filter((claim) => claim.change !== "gains") : [...claims];
}

// The lead's direction since the DM last spoke: the party's choice, made.
function leadDirected(campaignId: string): boolean {
  return sinceDm(campaignId).some((message) => message.authorType === "system" && message.content.startsWith(LEAD_NOTE_PREFIX));
}

// What the players said since the DM last spoke when every line of it is
// only speech (the Say box's line, or one typed whole between quotation
// marks) and not all of it asks, or null: the words the reader is asked
// whether anyone does something in (PR 1264). A question with its mark is
// onlyAsked's already, and a Hand card, a typed deed or the lead's direction
// is a choice made.
function spokenOnly(campaign: Campaign, skill?: string): string | null {
  // Out of a fight only: in one, a character's turn is already held to their
  // player's word (characterCallUnasked), and a check the enemies force on
  // someone who shouted across the field is not theirs to choose.
  const encounter = getActiveEncounter(campaign.id);
  if (leadDirected(campaign.id) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const lines = wordsSinceDm(campaign.id);
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  const said = lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  return !onlyAsked(said, english, skill) && onlySpoke(said, english, skill) ? lines.map((line) => line.content).join("\n\n") : null;
}

// The calls that have a party character do something (speechNoDeed). Their
// own gates hold what is particular to each; this is the one rule they share:
// the character's player only talked. The tool list never changes (llama.cpp
// prefix cache), so this is a refusal at call time.
const DEED_FIELD: Record<string, string> = { damage_object: "characterId", pc_attack: "characterId", move_token: "characterId", lift: "characterId", mount_up: "characterId", party_stash: "characterId", request_roll: "characterId", use_item: "characterId", handle_item: "characterId", start_encounter: "", take_rest: "" };
const SWAY = new Set(["persuasion", "deception", "intimidation"]);
// The checks whose attempt is the words said (speechNoDeed leaves them to the sway gate).
// The checks that recall what a character knows, not what they do.
const LORE_SKILLS = new Set(["arcana", "history", "nature", "religion"]);
const SPOKEN_SKILLS = new Set([...SWAY, "insight"]);

// The party characters a call makes do something, or [] for a call that is no
// deed of theirs: a roll to sway (swayUnasked's), a saving throw, an object a
// trap breaks with no character named.
function deedCallSheets(name: string, args: Record<string, unknown>, sheets: readonly CharacterSheet[], sway = false): CharacterSheet[] {
  const byId = new Map(sheets.map((sheet) => [sheet.id, sheet]));
  const find = (ref: unknown) => (typeof ref === "string" && ref ? resolveSheetRef(ref, [...sheets], byId) : null);
  if (sway) {
    // Only to be read for: the roll to sway is swayUnasked's to refuse.
    const skill = typeof args.skill === "string" ? textKey(args.skill) : "";
    const one = name === "social_check" || (name === "request_roll" && SWAY.has(skill)) ? find(args.characterId) : null;
    if (one) {
      return [one];
    }
  }
  const check = name === "group_check" || name === "request_roll";
  if (check) {
    const skill = typeof args.skill === "string" ? textKey(args.skill) : "";
    if (SPOKEN_SKILLS.has(skill) || (name === "request_roll" && args.kind !== "skill_check" && args.kind !== "ability_check")) {
      return [];
    }
  }
  if (name === "party_stash" && args.do !== "stow") {
    return [];
  }
  // A fight the party starts is its heroes' blow; one the foes spring on them
  // (ambush "enemies") is the world's and never held to what the players said.
  if (name === "start_encounter") {
    return args.ambush === "enemies" ? [] : [...sheets];
  }
  // A night's sleep or an hour's rest is the party's own doing: suggested,
  // asked about ("sollen wir übernachten?") or agreed to, it does not happen.
  if (name === "take_rest") {
    return [...sheets];
  }
  if (name === "group_check") {
    const named = Array.isArray(args.characterIds) && args.characterIds.length ? args.characterIds.map(find) : sheets;
    return named.filter((sheet): sheet is CharacterSheet => Boolean(sheet));
  }
  const field = DEED_FIELD[name];
  const one = field ? find(name === "move_token" ? (args.characterId ?? args.token) : args[field]) : null;
  return one ? [one] : [];
}

// The deed-calling characters of a call whose players wrote since the GM last
// spoke, with those lines, or null when this gate has nothing to say: the AI's
// turn out of a fight (in one characterCallUnasked holds the turn), no Hand
// card, no lead's direction, a character the AI plays is never held to words.
function governedByWords(campaign: Campaign, actor: Pick<DmTurn, "actor"> | null, name: string, args: Record<string, unknown>, sheets: readonly CharacterSheet[], sway = false): { named: CharacterSheet[]; lines: ReturnType<typeof wordsSinceDm> } | null {
  if (actor?.actor !== "ai") {
    return null;
  }
  const encounter = getActiveEncounter(campaign.id);
  if (leadDirected(campaign.id) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const called = deedCallSheets(name, args, sheets, sway);
  if (!called.length) {
    return null;
  }
  const lines = wordsSinceDm(campaign.id);
  if (!lines.length || lines.some((line) => line.intent?.card)) {
    return null;
  }
  const named = called.filter((sheet) => {
    const full = getSheetById(sheet.id);
    return full && !aiPlaysSheet(campaign, full) && lines.some((line) => line.characterId === sheet.id);
  });
  return named.length ? { named, lines } : null;
}

// Whether a reading of the table's lines finds no deed in them: no act, look,
// attack, move, purchase or end of turn declared.
function declaresNoDeed(reading: WordReading): boolean {
  return reading.acts === false && !reading.looks && !reading.attacks && !reading.moves && !reading.buys && !reading.ends;
}

// Whether the players of this turn only talked: the one kept reading of the
// lines since the GM spoke declares no deed, by a character a player plays.
// Out of a fight; unknown (no reading kept) is false, never a block. The
// narration guards use it to tell a model that told a deed the players never
// declared to tell it again without the deed, instead of sending it to roll
// or move for it.
export function playerOnlyTalked(campaignId: string, actor: Pick<DmTurn, "actor"> | null): boolean {
  return talkedState(campaignId, actor).state === "talked";
}

// The same question with a third answer: "unknown" is a table whose lines a
// player wrote and the one reading is not kept yet (the early read runs as the
// reply streams, but a turn may not have started it); `text` is what to read.
function talkedState(campaignId: string, actor: Pick<DmTurn, "actor"> | null): { state: "talked" | "deed" | "unknown" | "none"; campaign?: Campaign; text?: string } {
  if (actor?.actor !== "ai") {
    return { state: "none" };
  }
  const found = talkLines(campaignId);
  if (!found) {
    return { state: "none" };
  }
  const { campaign, text, lines } = found;
  const reading = keptWordReading(campaign, text);
  if (reading) {
    return { state: declaresNoDeed(reading) ? "talked" : "deed", campaign, text };
  }
  // English plain-types its deeds in the first person and its own gates read
  // them outright: only speech (the Say box, a quoted line) is read.
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  if (english && !onlySpoke(lines.map((line) => ({ content: line.content, card: null })), true)) {
    return { state: "none" };
  }
  return { state: "unknown", campaign, text };
}

// The lines a talk-only reading is about: every line a player of a character
// they play wrote since the GM spoke, out of a fight, with no card among them
// and no lead's direction. Null when there is nothing such to read.
function talkLines(campaignId: string) {
  const campaign = getCampaignById(campaignId);
  if (!campaign) {
    return null;
  }
  const encounter = getActiveEncounter(campaignId);
  if (leadDirected(campaignId) || (encounter && encounter.kind !== "scene")) {
    return null;
  }
  const lines = wordsSinceDm(campaignId);
  if (!lines.length || lines.some((line) => line.intent?.card)) {
    return null;
  }
  const played = lines.some((line) => {
    const full = line.characterId ? getSheetById(line.characterId) : null;
    return full && !aiPlaysSheet(campaign, full);
  });
  return played ? { campaign, lines, text: lines.map((line) => line.content).join("\n\n") } : null;
}

const english = (campaign: Campaign) => (campaign.gameSettings.tableLanguage ?? "english") === "english";

// Lines longer than this are not read ahead of the first call: a long post is
// rarely a bare suggestion, and its read would not be ready in a few seconds.
const EARLY_READ_CHARS = 700;

// Starts the one word reading of the players' lines at the turn's start, beside
// the prompt's build, so the first call can be told what kind of turn it is
// (dialogue-turn-logic.ts TALK_ONLY_CUE). It is the same kept read every gate
// uses, under the same key: a turn still pays for it once.
export function startTalkRead(campaignId: string): Promise<unknown> {
  const found = talkLines(campaignId);
  // A bare English proposal is found by the server's own markers
  // (onlyTalks, whose first clause must carry the marker: "I search the body,
  // maybe ..." is read) and pays no model call; any other English line is read
  // like every other language's, since English agreements have no marker list.
  // Nor on an agent program, whose every call runs on the admin's plan and
  // takes far longer than a few seconds: the turn is told nothing there.
  if (!found || found.text.length > EARLY_READ_CHARS || utilityOnAgentProgram(found.campaign.settings) || (english(found.campaign) && bareProposal(found.lines))) {
    return Promise.resolve(null);
  }
  return readWords(found.campaign, found.text).catch(() => null);
}

// A line that only puts a plan forward, every sentence of it, by the server's
// own markers and with the marker in its first clause (onlyTalks, less its
// questions, which an English table still has read).
function bareProposal(lines: readonly { content: string }[]): boolean {
  const said = lines.map((line) => ({ content: line.content, card: null }));
  return onlyProposes(said) && onlyTalks(said.map((line) => ({ ...line, content: line.content.replace(/[?？؟]/g, ".") })));
}

// How long the first call waits for that read. On real tables the reader's
// slot is often busy with the turn's other reads and took 4 to 12 s (r63): at
// 3 s the directive reached the narrator in none of 23 turns that only
// talked. A read that is done sooner ends the wait at once.
export const TALK_READ_WAIT_MS = 15_000;

// Waits for that read, but never longer than `ms`: a reader that is slow or
// down leaves the turn to the server's own words (talkTurnCue).
export async function awaitTalkRead(read: Promise<unknown>, ms = TALK_READ_WAIT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([read, new Promise((resolve) => (timer = setTimeout(resolve, ms)))]);
  clearTimeout(timer);
}

// The kept reading of all the lines since the GM spoke, whatever it says, or
// null. A question put to one companion whose line also holds a deed is read by
// its words before the question (turn.ts advance); when the whole line was read
// at the turn's start that reading answers it, since no deed hides in a question.
export function keptTalkReading(campaignId: string): WordReading | null {
  const found = talkLines(campaignId);
  return found ? keptWordReading(found.campaign, found.text) : null;
}

// The directive for a turn whose kept reading finds no deed in the players'
// lines, or "" (a deed, a look, no reading, a fight). One source of truth with
// playerOnlyTalked: both read the kept reading of the same lines.
export function talkTurnCue(campaignId: string): string {
  const found = talkLines(campaignId);
  if (!found) {
    return "";
  }
  const reading = keptWordReading(found.campaign, found.text);
  if (reading) {
    return declaresNoDeed(reading) ? TALK_ONLY_CUE : "";
  }
  // No reading (the reader down, or slower than the wait): a line that only
  // proposes or asks, by the server's own words, in every table language.
  return onlyTalks(found.lines.map((line) => ({ content: line.content, card: null })), found.campaign.gameSettings.tableLanguage ?? "english") ? TALK_ONLY_CUE : "";
}

// Whether a cut of the hero's deed may rest on the players only talking: the
// one kept reading of their lines says so, or, at an English table, the line
// is a bare proposal no read is made of (startTalkRead), as before r63. The
// server's own words for other lines (onlyTalks) only add the soft directive
// (talkTurnCue): a deed the reader would have found may hide in them, and the
// tools let it through with no reading.
export function talkedForCut(campaignId: string): boolean {
  const found = talkLines(campaignId);
  if (!found) {
    return false;
  }
  const reading = keptWordReading(found.campaign, found.text);
  if (reading) {
    return declaresNoDeed(reading);
  }
  return english(found.campaign) && bareProposal(found.lines);
}

// Whether the players only talked, reading their lines now when no reading is
// kept: the one shared, kept read every gate uses (a turn pays for it once),
// asked here only after the narration told a deed for a hero.
export async function playerOnlyTalkedRead(campaignId: string, actor: Pick<DmTurn, "actor"> | null): Promise<boolean> {
  const found = talkedState(campaignId, actor);
  if (found.state === "unknown" && found.campaign && found.text) {
    await readWords(found.campaign, found.text).catch(() => null);
  }
  return playerOnlyTalked(campaignId, actor);
}

// Whether a player's own line since the GM spoke declares an attack: English
// by its own reading, any other language by the one kept reading's attacks
// flag (prepareWordFor reads it before start_encounter). Unknown is false:
// a deadly fight is never started on an unread line.
export function playersDeclareAttack(campaignId: string): boolean {
  const campaign = getCampaignById(campaignId);
  if (!campaign) {
    return false;
  }
  const lines = wordsSinceDm(campaignId).filter((line) => !line.intent?.card && line.characterId);
  if (!lines.length) {
    return false;
  }
  const text = lines.map((line) => line.content).join("\n\n");
  return (campaign.gameSettings.tableLanguage ?? "english") === "english"
    ? englishAttacks(text) || keptWordReading(campaign, text)?.attacks === true
    : keptWordReading(campaign, text)?.attacks === true;
}

// The characters players play, when this turn's players only talked (above):
// the ones a narration that tells them doing something is held to. Empty
// otherwise, which asks the claims reader nothing more.
export function talkedHeroes(campaignId: string, actor: Pick<DmTurn, "actor"> | null, sheets: readonly CharacterSheet[]): string[] {
  const campaign = getCampaignById(campaignId);
  const found = talkedState(campaignId, actor);
  if (!campaign || (found.state !== "talked" && found.state !== "unknown")) {
    return [];
  }
  return sheets.filter((sheet) => {
    const full = getSheetById(sheet.id);
    return full && !aiPlaysSheet(campaign, full);
  }).map((sheet) => sheet.id);
}

// The words of this turn's players when the one kept reading of them finds a
// deed, or null: no line of a player of their own character, a Hand card, the
// lead's direction, a fight, a whisper turn, an opening with no line, or a
// reading not kept (yet) all leave nothing to measure a hero's deeds against.
// What the claims reader's hero_extra is asked with (turn.ts).
export function declaredDeedWords(campaignId: string, turn: Pick<DmTurn, "actor"> & Partial<Pick<DmTurn, "playerWhisperIds">>): string | null {
  if (turn.playerWhisperIds?.length) {
    return null;
  }
  const found = talkedState(campaignId, turn);
  return found.state === "deed" && found.text?.trim() ? found.text : null;
}

// The refusal of a call that has a player's character do something, when the
// one reading of this turn's lines (kept by prepareWordFor, the same single
// read every other gate uses) found no deed in them: speech, a suggestion
// ("ich würde sagen ... nur wie"), a question, a plan. A look around, a walk,
// a blow, a purchase or an end of turn the words declare is a deed, and no
// reading at all lets the call through: never blocked on uncertainty.
// Companions the AI plays and everyone in a fight are not held here; neither
// are the engine's own calls (ai-gate.ts).
export function speechNoDeed(campaignId: string, actor: Pick<DmTurn, "actor"> | null, name: string, args: Record<string, unknown>, sheets: readonly CharacterSheet[]): ToolError | null {
  const campaign = getCampaignById(campaignId);
  const held = campaign ? governedByWords(campaign, actor, name, args, sheets) : null;
  if (!campaign || !held) {
    return null;
  }
  const reading = keptWordReading(campaign, held.lines.map((line) => line.content).join("\n\n"));
  if (!reading || !declaresNoDeed(reading)) {
    return null;
  }
  if (name === "request_roll" || name === "group_check") {
    const skill = typeof args.skill === "string" ? args.skill : undefined;
    const kind = name === "group_check" ? (skill ? "skill_check" : "ability_check") : typeof args.kind === "string" ? args.kind : undefined;
    const deed = deedCheck({ kind, skill, ability: typeof args.ability === "string" ? args.ability : undefined });
    // A deed's check after lines said aloud has its own refusal (deedUnasked).
    if (deed && spokenOnly(campaign, skill)) {
      return null;
    }
    // Only a recall of lore (Arcana, History, Nature, Religion), asked of the GM
    // about something in view, answers a plain question: it is no act of the
    // body. A check that searches, sneaks or tries (Perception, Investigation,
    // Survival, a tool, a group check) is the hero doing it, and a plan put to
    // the companion ("sollen wir ...?", "..., oder?") only proposes it (r56:
    // a group check, a Perception and a smith's tools roll after such lines).
    if (!deed && reading.asks === true && LORE_SKILLS.has(textKey(typeof args.skill === "string" ? args.skill : ""))) {
      return null;
    }
  }
  return { error: speechNoDeedRefusal(held.named.map((sheet) => sheet.name), name === "start_encounter"), retry: true };
}

// The refusal of a blow at an object (damage_object) for a hero whose player's
// words were read as neither breaking a thing nor attacking: the hero does the
// deed as declared, and forcing it is for the player to say. Only a reading
// that says so refuses, a reading without the flag or none lets the call
// through (never blocked on uncertainty); out of a fight, as speechNoDeed.
export function forceUnasked(campaignId: string, actor: Pick<DmTurn, "actor"> | null, name: string, args: Record<string, unknown>, sheets: readonly CharacterSheet[]): ToolError | null {
  const campaign = getCampaignById(campaignId);
  const held = campaign && name === "damage_object" ? governedByWords(campaign, actor, name, args, sheets) : null;
  if (!campaign || !held) {
    return null;
  }
  const reading = keptWordReading(campaign, held.lines.map((line) => line.content).join("\n\n"));
  if (!reading || reading.breaks !== false || reading.attacks || reading.acts === false) {
    return null;
  }
  return { error: forceUnaskedRefusal(held.named.map((sheet) => sheet.name)), retry: true };
}

// The refusal of a pc_attack made with another weapon than the one the
// character's player named, or null (r55 #162: "mit meinem Langschwert" got a
// thrown handaxe). The weapons the sheet carries are known by their names in
// the table's language and in English; the player's own lines since the GM
// spoke name one when it stands at the start of a word of them. Allowed when
// unsure: nothing is named, the call names no weapon, names none the sheet
// carries, or names one the player also wrote. A Hand card, the lead's
// direction and a character the AI plays are not held.
export function weaponNamedElsewhere(campaignId: string, actor: Pick<DmTurn, "actor"> | null, sheet: CharacterSheet, weapon: unknown): ToolError | null {
  if (actor?.actor !== "ai" || typeof weapon !== "string" || !weapon.trim()) {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  const full = campaign ? getSheetById(sheet.id) : null;
  if (!campaign || !full || leadDirected(campaignId) || aiPlaysSheet(campaign, full)) {
    return null;
  }
  const lines = ownWordsSinceDm(campaignId, sheet.id);
  if (!lines.length || lines.some((line) => line.intent?.card)) {
    return null;
  }
  const said = ` ${textKey(lines.map((line) => line.content).join(" "))}`;
  const locale = localeOfTableLanguage(campaign.gameSettings.tableLanguage);
  const carried = full.equipment.filter((item) => matchWeapon(item) !== null);
  const names = (item: CharacterSheet["equipment"][number]) => [...new Set([textKey(item.name), textKey(contentName("items", item.name, locale))])].filter((key) => key.length >= 4);
  const mentioned = (item: CharacterSheet["equipment"][number]) => names(item).some((key) => said.includes(` ${key}`));
  const named = carried.filter(mentioned);
  if (!named.length) {
    return null;
  }
  const asked = textKey(weapon);
  const swung = carried.find((item) => names(item).some((key) => key === asked) || textKey(item.name) === asked);
  if (!swung || named.includes(swung)) {
    return null;
  }
  return { error: weaponNamedElsewhereRefusal(full.name, named.map((item) => item.name), swung.name, carried.map((item) => item.name)), retry: true };
}

// Reads the words of the character a call names at a table in another
// language, once, before the synchronous gates run (playerWord finds the
// reading kept). English needs no reading. Only the AI's calls are gated.
// `name`: a deed's check (request_roll, group_check) asked while the players
// only spoke has their words read in every language, English too, so
// deedUnasked knows whether anyone chose the deed (PR 1264). One short read,
// kept, and only on such a call.
// The calls a look-only line may not make (lookedOnly). Not grant_item: the
// world may hand a hero a thing in answer to a question; a pure look or count
// holds it separately (giftLookedOnly).
export const LOOK_GATED = new Set(["remove_item", "handle_item", "modify_gold", "move_token"]);

export async function prepareWordFor(campaign: Campaign, actor: Pick<DmTurn, "actor"> | null, rawArguments: string, name?: string): Promise<void> {
  if (actor?.actor !== "ai") {
    return;
  }
  if (name === "request_roll" || name === "group_check") {
    let check: Record<string, unknown> = {};
    try {
      check = JSON.parse(rawArguments || "{}") as Record<string, unknown>;
    } catch {
      // The handler says what is wrong with the arguments.
    }
    const skill = typeof check.skill === "string" ? check.skill : undefined;
    const kind = name === "group_check" ? (skill ? "skill_check" : "ability_check") : typeof check.kind === "string" ? check.kind : undefined;
    const spoken = deedCheck({ kind, skill, ability: typeof check.ability === "string" ? check.ability : undefined }) ? spokenOnly(campaign, skill) : null;
    if (spoken) {
      await readWords(campaign, spoken);
    }
  }
  // A call that has a player's character do something: the table's lines are
  // read once (the same text every gate reads, so one read a turn and the
  // reading already out as the reply was written is the one used) in every
  // language, English too, for speechNoDeed.
  if (name && (name in DEED_FIELD || name === "group_check" || name === "social_check")) {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(rawArguments || "{}") as Record<string, unknown>;
    } catch {
      // The handler says what is wrong with the arguments.
    }
    // A roll to sway someone is read for too, for swayUnasked's `asks`.
    const held = args && typeof args === "object" ? governedByWords(campaign, actor, name, args, listSheets(campaign.id), true) : null;
    // English plain-types its deeds in the first person (its own gates read
    // them outright): its lines are read only when they are speech, the Say
    // box's or a quoted line, which is where a suggestion is told.
    const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
    if (held && (!english || onlySpoke(held.lines.map((line) => ({ content: line.content, card: null })), true))) {
      await readWords(campaign, held.lines.map((line) => line.content).join("\n\n"));
    }
  }
  // A beat that rolls toward a companion is read for partySwayUnasked's
  // `asks`, once, kept.
  if (name === "relationship_beat") {
    let beatArgs: Record<string, unknown> = {};
    try {
      beatArgs = JSON.parse(rawArguments || "{}") as Record<string, unknown>;
    } catch {
      // The handler says what is wrong with the arguments.
    }
    const lines = wordsSinceDm(campaign.id);
    if (rollingBeat(beatArgs.beat) && lines.length && !lines.some((line) => line.intent?.card)) {
      await readWords(campaign, lines.map((line) => line.content).join("\n\n"));
    }
  }
  if ((campaign.gameSettings.tableLanguage ?? "english") === "english") {
    // English plain-types a walk in the first person (its own gate reads it);
    // a suggestion told in the Say box or in quotes is read once, kept.
    if (name === "move_party" || name === "travel") {
      const lines = wordsSinceDm(campaign.id);
      if (lines.length && !lines.some((line) => line.intent?.card) && onlySpoke(lines.map((line) => ({ content: line.content, card: null })), true)) {
        await readWords(campaign, lines.map((line) => line.content).join("\n\n"));
      }
    }
    return;
  }
  // A state change after words that may only look: read them once (kept by
  // text, so one read a turn), for lookedOnly. Not grant_item: its gate
  // (giftLookedOnly) only uses a reading the turn already kept, so a turn that
  // grants an item adds no model call (test-reader-calls-per-turn).
  if (name && (LOOK_GATED.has(name) || name === "complete_beat" || name === "roll_treasure" || name === "move_party" || name === "travel" || name === "purchase" || name === "award_xp" || name === "party_award") && !getActiveEncounter(campaign.id)?.orderReady) {
    const lines = wordsSinceDm(campaign.id);
    if (lines.length && !lines.some((line) => line.intent?.card)) {
      await readWords(campaign, lines.map((line) => line.content).join("\n\n"));
    }
  }
  const encounter = getActiveEncounter(campaign.id);
  const current = encounter?.orderReady && encounter.kind !== "scene" ? encounter.order[encounter.turnIndex] : null;
  if (current?.kind !== "pc" || !current.characterId) {
    return;
  }
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(rawArguments || "{}") as Record<string, unknown>;
  } catch {
    return;
  }
  const sheet = getSheetById(current.characterId);
  if (!sheet) {
    return;
  }
  const refs = ["characterId", "casterId", "casterCharacterId", "healerId", "token"].map((key) => args[key]).filter((ref): ref is string => typeof ref === "string");
  if (!refs.some((ref) => resolveSheetRef(ref, [sheet], new Map([[sheet.id, sheet]])))) {
    return;
  }
  const text = ownWordsSinceDm(campaign.id, sheet.id)
    .filter((line) => !line.intent?.card)
    .map((line) => line.content)
    .join("\n\n");
  if (text.trim()) {
    await readWords(campaign, text);
  }
}

// The words of a player's line since the DM last spoke that declare an attack
// on someone, or null: "Ich laufe zum Goblin, greife ihn an". English is read
// here; any other table language by the utility model's reading of the same
// words (player-word-read.ts, one read kept per text). A line that only
// asks, only speaks in character, or turns the attack down declares none, and
// neither does a Hand card (a structured action with its own way in).
export async function declaredAttackWords(campaign: Campaign): Promise<string | null> {
  const lines = wordsSinceDm(campaign.id);
  const english = (campaign.gameSettings.tableLanguage ?? "english") === "english";
  const said = lines.map((line) => ({ content: line.content, card: line.intent?.card ?? null }));
  if (!lines.length || leadDirected(campaign.id) || said.some((line) => line.card) || onlySpoke(said, english)) {
    return null;
  }
  const text = lines.map((line) => line.content).join("\n\n");
  if (english) {
    return englishAttacks(text) ? text : null;
  }
  const reading = await readWords(campaign, text);
  return reading?.attacks === true && !reading.declines ? text : null;
}

// When the character's player first spoke since the DM last did, or null.
// `until`: when the DM turn asking began (ownWordsSinceDm).
export function firstWordThisTurnAt(campaignId: string, characterId: string, until?: string): string | null {
  return ownWordsSinceDm(campaignId, characterId, until)[0]?.createdAt ?? null;
}

// The DM's last narration, with when it was posted, or null: what a player's
// answer since then answers (rest-tools.ts spendHitDiceInWords).
export function lastNarration(campaignId: string): { content: string; createdAt: string } | null {
  const messages = listRecentMessages(campaignId, 50);
  const last = messages[messages.findLastIndex(isNarration)];
  return last ? { content: last.content, createdAt: last.createdAt } : null;
}

// What the character's player wrote since the DM last spoke, table talk
// aside: the words a turn's end may be read from (src/lib/dm/claims.ts
// readTurnEndInWords).
export function wordsThisTurn(campaignId: string, characterId: string, until?: string): string {
  return ownWordsSinceDm(campaignId, characterId, until)
    .map((message) => message.content)
    .join("\n\n");
}

// Whether the character's player ended their turn in their own words since
// the GM last spoke: the one thing besides their End turn button that ends
// the turn of a character a player plays (PR 1292: the narration's "It is
// now Bram's turn" and the AI's own end_turn no longer do). English is read
// here outright; German, French and Spanish by their plain phrasings, and
// anything those leave open by the reader's kept reading of the same words
// (prepareWordFor reads them before the call), as at every other table.
export function playerEndsTurnInWords(campaign: Campaign, sheet: Pick<CharacterSheet, "id" | "name">): boolean {
  const language = campaign.gameSettings.tableLanguage ?? "english";
  const said = wordsThisTurn(campaign.id, sheet.id);
  if (!said.trim()) {
    return false;
  }
  if (language === "english") {
    return englishEndsTurn(said, [sheet.name, wordsOf(sheet.name)[0] ?? ""]);
  }
  const decided = turnEndInWords(said, language);
  if (decided !== null) {
    return decided;
  }
  const text = ownWordsSinceDm(campaign.id, sheet.id)
    .filter((line) => !line.intent?.card)
    .map((line) => line.content)
    .join("\n\n");
  return Boolean(text.trim() && keptWordReading(campaign, text)?.ends);
}

// Whether the character's player declared a deed in their own words since the
// GM last spoke (a walk, a blow), as another language's plain verbs and the
// reader's kept reading say it; English is left to its own gates. A look, a
// question or a refusal is none.
export function playerDeclaresDeedInWords(campaign: Campaign, sheet: Pick<CharacterSheet, "id">): boolean {
  const language = campaign.gameSettings.tableLanguage ?? "english";
  if (language === "english") {
    return false;
  }
  const lines = ownWordsSinceDm(campaign.id, sheet.id).filter((line) => !line.intent?.card);
  const text = lines.map((line) => line.content).join("\n\n");
  if (!text.trim()) {
    return false;
  }
  const reading = keptWordReading(campaign, text);
  return declaresDeedInWords(text, language) || Boolean(reading && reading.acts && !reading.declines && !reading.looks && (reading.attacks || reading.moves));
}

// The character whose own turn waits on their player: a player's character
// (not a companion) who could act, and whose player has not spoken since the
// DM last did. GAME STATE says so (src/lib/dm/turn-encounter-state.ts buildEncounterState),
// and the refusal below holds the AI to it. A character who cannot act
// (down, stunned, surprised) has no turn to play: passing it plays nothing
// for them, and a spend is refused by its own handler with the reason.
export function characterAwaitingPlayer(campaignId: string): CharacterSheet | null {
  const encounter = getActiveEncounter(campaignId);
  if (!encounter || !encounter.orderReady || encounter.kind === "scene") {
    return null;
  }
  const current = encounter.order[encounter.turnIndex];
  const sheet = current.kind === "pc" ? getSheetById(current.characterId) : null;
  if (!sheet || aiPlaysSheet(getCampaignById(campaignId), sheet) || !canAct({ sheet, encounter, kind: "free" }).ok || declaredThisTurn(campaignId, sheet.id)) {
    return null;
  }
  return sheet;
}

// What GAME STATE says of a turn that waits on its player: the character's
// name, and whether their player only spoke in character (issue 1108), which
// the model is told apart from a player who has said nothing.
export function awaitingPlayerState(campaignId: string): { awaitingPlayer: string | null; awaitingSpoke?: true } {
  const sheet = characterAwaitingPlayer(campaignId);
  if (!sheet) {
    return { awaitingPlayer: null };
  }
  return { awaitingPlayer: sheet.name, ...(playerWord(campaignId, sheet.id).why === "spoke" ? { awaitingSpoke: true as const } : {}) };
}

// The character on their own turn whose player keeps them where they stand:
// GAME STATE says so, and the walks refuse (walkHeld).
export function characterHeld(campaignId: string): CharacterSheet | null {
  const encounter = getActiveEncounter(campaignId);
  if (!encounter || !encounter.orderReady || encounter.kind === "scene") {
    return null;
  }
  const current = encounter.order[encounter.turnIndex];
  const sheet = current.kind === "pc" ? getSheetById(current.characterId) : null;
  if (!sheet || aiPlaysSheet(getCampaignById(campaignId), sheet)) {
    return null;
  }
  return playerWord(campaignId, sheet.id).holds ? sheet : null;
}

// Read from a tool call's arguments (characterId for an attack or an
// action; casterCharacterId, heal's casterId or healerId where the character
// is not the target): the refusal, or null.
export function characterCallUnasked(
  campaignId: string,
  turn: (Pick<DmTurn, "actor"> & Partial<Pick<DmTurn, "id" | "resolvedCharacterIds">>) | null,
  rawArguments: string,
  key: "characterId" | "casterId" | "casterCharacterId" | "healerId",
  // end_turn: a player who chose to stay put and do nothing has ended
  // nothing yet, but the turn may pass on their word.
  ending = false,
): ToolError | null {
  if (turn?.actor !== "ai") {
    return null;
  }
  let ref: unknown;
  try {
    ref = (JSON.parse(rawArguments || "{}") as Record<string, unknown>)[key];
  } catch {
    return null;
  }
  if (typeof ref !== "string") {
    return null;
  }
  const again = turnCameRound(campaignId, turn);
  if (again && resolveSheetRef(ref, [again], new Map([[again.id, again]]))) {
    return {
      error: `${again.name}'s turn already ended in this reply, and the fight has come round to them again: this is a new turn, and their player has not said what ${again.name} does in it. Nothing was done. Narrate what has resolved and stop.`,
      refused: "rules",
    };
  }
  const sheet = characterAwaitingPlayer(campaignId);
  if (!sheet || !resolveSheetRef(ref, [sheet], new Map([[sheet.id, sheet]]))) {
    return null;
  }
  const campaign = getCampaignById(campaignId);
  if (ending && campaign && playerEndsTurnInWords(campaign, sheet)) {
    return null;
  }
  const word = playerWord(campaignId, sheet.id);
  if (ending && word.why === "held") {
    return null;
  }
  return { error: unaskedRefusal(sheet.name, word), retry: true };
}

// The player's character whose turn this DM turn already played and ended,
// now up again: the AI's end_turn handed the fight on in this same DM turn
// (the encounter's handoff names it) and the pointer came round to someone
// it had already resolved. Their player's words were for the turn that
// ended. Play-test 2026-12-19: a solo hero's one attack, sent twice with
// endTurn, played two of her turns and the goblin's between them. Null
// otherwise, and for a character the AI plays.
//
// Nor while they hold what they readied on the turn that ended: its release
// is their player's word already given, made off their turn with their
// reaction by these same tools while the enemies handed on take their turns
// (held-turn.ts releasesReadiedOffTurn), and the release's own door refuses
// any other action and a second release. Held here, a solo hero's readied
// strike was refused as a new turn and lapsed unused when that turn began.
function turnCameRound(campaignId: string, turn: Partial<Pick<DmTurn, "id" | "resolvedCharacterIds">>): CharacterSheet | null {
  const encounter = getActiveEncounter(campaignId);
  if (!turn.id || !encounter?.orderReady || encounter.kind === "scene" || encounter.legendary.handoff?.turnId !== turn.id) {
    return null;
  }
  const current = encounter.order[encounter.turnIndex];
  if (current?.kind !== "pc" || !turn.resolvedCharacterIds?.includes(current.characterId)) {
    return null;
  }
  const sheet = getSheetById(current.characterId);
  if (!sheet || aiPlaysSheet(getCampaignById(campaignId), sheet) || releasesReadiedOffTurn(encounter, sheet)) {
    return null;
  }
  return sheet;
}

// Whether this person wrote any of the lines the GM's turn answers, table
// talk included: what they asked for in play.
function spokeSinceDm(campaignId: string, userId: string): boolean {
  return sinceDm(campaignId).some((message) => message.authorType === "player" && message.userId === userId);
}

// The refusal of a call that would give away the gear of a character
// another player stands in for, when that stand-in is who the turn answers
// (issue 997, src/lib/lent-character-logic.ts gearLeaving): they play the
// hero with what it carries, and its own player keeps it. Asked of the AI's
// turn only (ai-gate.ts): a person at the console keeps a free hand. A turn
// whose input holds no line of the stand-in's (the owner's table talk, the
// enemies' turns) is not the stand-in asking. Null otherwise.
export function lentGearHeld(campaign: Campaign, name: string, args: Record<string, unknown>, sheetsById: Map<string, CharacterSheet>): ToolError | null {
  const ref = gearLeaving(name, args);
  const named = ref ? resolveSheetRef(ref, [...sheetsById.values()], sheetsById) : null;
  // Read fresh: the hand-over may have come after the turn read its sheets.
  const sheet = named ? getSheetById(named.id) : null;
  const holder = sheet ? borrowerNow(campaign, sheet) : null;
  if (!sheet || !holder || !spokeSinceDm(campaign.id, holder)) {
    return null;
  }
  return { error: lentGearRefusal(sheet.name), refused: "rules" };
}
