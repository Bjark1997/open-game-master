import type { ChatMessage } from "@/lib/model-client";
import { textKey } from "@/lib/language/text-logic";
import { ANY_ARTICLE } from "@/lib/dm/narrated-gender-logic";
import { QUOTE } from "@/lib/dm/quote-logic";

// What the table reads when a DM turn ends with no narration at all.
//
// "The moment hangs there" told the player nothing. The usual causes are a
// player action the server refused (a spell not on the sheet, no slot left)
// that the model never narrated around, or an action written too loosely for
// the model to act on ("usa la magia ambush": which slot, on whom?). The line
// now says which: the refusal's reason when there was one, what a spell cast
// is missing when the message was one, and a plain hint otherwise. Refusals
// from the DM's other tools stay hidden: their text can name things the
// table is not meant to see. A player action that went through and was then
// never narrated (the model's last call wrote a tool call instead of prose)
// says it went through: "try again" there asked for a second attack or a
// second purchase. So does a turn whose other calls changed the table (a
// fight opened, checks rolled, a thing handed over): "The GM had no answer to
// that. Try again..." was read under three dice cards and a fight that had
// just begun (issue 1108).

// The player reads these in the table's language: each English sentence is
// its own catalog key (docs/translation.md), so `t` (tableT, the campaign's
// language) turns it, and a table with no catalog reads the English.
export type Say = (key: string, vars?: Record<string, string | number>) => string;
const english: Say = (key, vars) => (vars ? key.replace(/\{(\w+)\}/g, (whole, name: string) => String(vars[name] ?? whole)) : key);

export const EMPTY_TURN_LINE = "The moment hangs there, waiting on the party's next move.";
export const RESOLVED_TURN_LINE =
  "Your action went through, and its dice and changes are on the table, but the GM gave no narration for it. Go on with your next move.";
// A turn whose players only talked, asked or suggested, whose telling was
// nothing but the hero doing something no player wrote: the table is asked.
export const TALKED_TURN_LINE = "The party waits on your word. What do you decide?";
// The same, in the story, when the reply that was dropped (a copy of an
// earlier passage, said again after it was sent back: bench r64, turn 4) had
// someone the GM plays put the question to the player: they still wait on
// the answer, and the table reads that in its own language rather than a
// note from outside the story.
export const WAITING_TURN_LINE = "{name} looks at you and waits for your answer.";
// Read after one of the two above, so a second dropped turn in a row never
// reads the very same line, which looked like a game that had hung (review
// of e633dd29c).
export const TALKED_AGAIN_LINE = "Everyone is still waiting for what you decide.";

// A tag that names nobody opens on one of these, in the table languages: a
// line said by "he" or "she" goes to the one person the reply names. A tag
// that opens on anyone else ("Ein Wächter tritt vor und ruft:") is someone
// the GM's people are not (review of 4692411c7).
const PRONOUNS = new Set(["he", "she", "they", "er", "sie", "il", "elle", "ils", "elles", "él", "el", "ella", "ellos", "ellas", "он", "она", "они", "o", "onlar", "lui", "lei", "loro", "ele", "ela", "eles", "elas", "hij", "zij", "ze", "han", "hon", "hun"]);
const CJK_PRONOUN = /^[他她它]/u;
export const TABLE_CHANGED_LINE =
  "The GM's dice and changes are on the table, but it gave no narration for them. Go on with your next move.";

// The calls whose going through the whole table sees: a fight opened or
// closed, a thing or coin changing hands, time passing, the party moving.
// The GM's own bookkeeping (a roster entry, a note, a lookup) is not here,
// and neither is a roll: dice the table saw are told by the turn itself
// (`rolled`), and a roll behind the screen stays there.
const TABLE_TOOLS = new Set(["start_encounter", "end_encounter", "add_enemies", "grant_item", "remove_item", "modify_gold", "take_rest", "pass_time", "move_party"]);

const PLAYER_ACTION_TOOLS = new Set([
  "cast_at_enemy",
  "cast_at_player",
  "cast_buff",
  "use_spell_slot",
  "pc_attack",
  "use_resource",
  "use_item",
  "use_reaction",
]);

// These also serve a creature's spell, a trap and the DM's own healing, so they
// are the player's action only when the call names a character's casting. An
// area spell that landed and went un-narrated told the table to try again,
// which spends a second slot. The basic cards' tools (src/lib/dm/intent-logic.ts
// directCardCalls) are the player's when they name the character acting: a
// Dash or a Help that went through told them to try again too, and an enemy's
// own take_action names no character.
type CastingArguments = { casterCharacterId?: unknown; spell?: unknown; casterId?: unknown; characterId?: unknown; healerId?: unknown; condition?: unknown };
const NAMES_A_CASTING = new Map<string, (args: CastingArguments) => boolean>([
  ["aoe_damage", (args) => Boolean(args.casterCharacterId)],
  ["heal", (args) => Boolean(args.spell || args.casterId)],
  ["take_action", (args) => Boolean(args.characterId)],
  ["end_turn", (args) => Boolean(args.characterId)],
  ["dismount", (args) => Boolean(args.characterId)],
  // The Hand's Mount card (battlemap/hand-mount-logic.ts).
  ["mount_up", (args) => Boolean(args.characterId)],
  ["handle_item", (args) => Boolean(args.characterId)],
  ["stabilize", (args) => Boolean(args.healerId)],
  // Standing up; the DM ends a character's other conditions as the story does.
  ["clear_condition", (args) => Boolean(args.characterId) && typeof args.condition === "string" && textKey(args.condition) === "prone"],
]);

function namesPlayersCasting(name: string, rawArguments: unknown): boolean {
  const names = NAMES_A_CASTING.get(name);
  if (!names) {
    return false;
  }
  try {
    return names((JSON.parse(String(rawArguments)) ?? {}) as CastingArguments);
  } catch {
    return false;
  }
}

// What a player buys goes through these: done once, it must not be asked for
// again.
const PURCHASE_TOOLS = new Set(["purchase", "buy_item"]);

// A reply the model copied from an earlier passage, twice: the turn did get
// an answer, with nothing new in it (r70 turns 23 and 34).
export const REPEATED_TURN_LINE = "The GM repeated itself and told nothing new. Nudge it once more, or put it differently.";
const CARDS_HINT = "You can also play it from the cards in your hand.";
const TRY_AGAIN = "The GM had no answer to that. Try again saying plainly what your character does, and to whom or what; for a spell, its name as it is on your sheet, the slot level and the target.";
const COULD_NOT = "The GM could not resolve that: {reason}";

// The player's last message and what their sheet can cast, for reading a
// loosely written spell. `levelOf` answers null for a name it cannot place.
export type EmptyTurnPlayer = {
  text: string;
  spells: string[];
  levelOf: (spell: string) => number | null;
  // Why an owned spell cannot be cast now (waiting for a rest, only in the
  // spellbook), or null.
  notReady?: (spell: string) => string | null;
};

type ToolCallLike = { id?: string; name?: string; function?: { name?: string; arguments?: unknown } };

export function emptyTurnLine(conversation: ChatMessage[], player?: EmptyTurnPlayer | null, rolled = false, t: Say = english, talked = false, waiting = "", previous = "", repeated = false): string {
  const outcome = lastActionOutcome(conversation);
  if (outcome?.refusal) {
    return `${t(COULD_NOT, { reason: outcome.refusal })} ${t(CARDS_HINT)}`;
  }
  if (outcome?.resolved) {
    return t(RESOLVED_TURN_LINE);
  }
  // `rolled`: the turn put dice in front of the table.
  if (rolled || tableChanged(conversation)) {
    return t(TABLE_CHANGED_LINE);
  }
  // The players only talked: "try again saying what your character does" would
  // ask them for a deed they never meant to declare.
  if (talked) {
    return talkedLine(waiting, previous, t);
  }
  if (repeated) {
    return t(REPEATED_TURN_LINE);
  }
  if (player && player.text.trim()) {
    return explainLooseAction(player, t);
  }
  return t(EMPTY_TURN_LINE);
}

// Which of the waiting lines a talked turn reads: the one naming who waits,
// else the plain one, never the kind the GM's previous message already was
// (`previous`, as the table read it). Pure.
function talkedLine(waiting: string, previous: string, t: Say): string {
  const last = previous.replace(/^\s*\[roll:[^\]\n]+\]\s*$/gm, "").trim();
  const marker = "\u0001";
  const named = t(WAITING_TURN_LINE, { name: marker }).split(marker).map((piece) => piece.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&"));
  const waited = new RegExp(`^${named.join(".+")}$`, "u").test(last);
  const kinds = [
    { line: waiting ? t(WAITING_TURN_LINE, { name: waiting }) : "", was: waited },
    { line: t(TALKED_TURN_LINE), was: last === t(TALKED_TURN_LINE) },
    { line: t(TALKED_AGAIN_LINE), was: last === t(TALKED_AGAIN_LINE) },
  ];
  // The kind after the one read last, round the three (W, T, AGAIN, W):
  // review of 4692411c7, so a run of dropped turns moves on each time.
  const read = kinds.findIndex((kind) => kind.was);
  for (let step = 1; step <= kinds.length; step += 1) {
    const kind = kinds[(read + step + kinds.length) % kinds.length];
    if (kind.line && !kind.was) {
      return kind.line;
    }
  }
  return t(TALKED_TURN_LINE);
}

// Who waits on the player in a reply that was dropped: the speaker of its
// last quoted line, of the people the GM plays who are there and up
// (`people`). Review of e633dd29c: the person the reply named last, by the
// first word of their name, took "Der alte Hauptmann" for "Der Wind heult",
// missed "Wirtin Frieda" in "Frieda wischt" and gave Kael's question to
// Gorrak, grunting after it. Now the line's tag decides: the sentence just
// before it ("Kaels Blick ruht auf dir:"), else the words right after it
// when they carry on in lower case ("…?", fragt Kael), else the one person
// the reply's narration names at all. A name is matched whole, an alias too,
// with a genitive s; a single word of a longer name counts only capitalized,
// not an article ("Der", "The"), and not shared. "" with no sure speaker. Pure.
export type WaitingPerson = { name: string; aliases?: readonly string[] };

const escape = (text: string) => text.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");

function personPatterns(people: readonly WaitingPerson[]): Array<{ name: string; pattern: RegExp }> {
  const counted = new Map<string, number>();
  for (const person of people) {
    for (const word of new Set(person.name.trim().split(/\s+/).map(textKey))) {
      counted.set(word, (counted.get(word) ?? 0) + 1);
    }
  }
  return people.flatMap((person) => {
    const whole = [person.name, ...(person.aliases ?? [])].map((name) => name.trim()).filter(Boolean);
    const parts = person.name.trim().split(/\s+/);
    const single = parts.length > 1 ? parts.filter((word) => word.length >= 3 && /^\p{Lu}/u.test(word) && !ANY_ARTICLE.has(textKey(word)) && counted.get(textKey(word)) === 1) : [];
    const spellings = [...new Set([...whole, ...single])].sort((a, b) => b.length - a.length);
    return spellings.length ? [{ name: person.name.trim(), pattern: new RegExp(`(?<![\\p{L}\\p{N}])(?:${spellings.map(escape).join("|")})(?:s|'s|’s)?(?![\\p{L}\\p{N}])`, "gu") }] : [];
  });
}

// The people a stretch of narration names, by where the first name stands.
function namedIn(text: string, patterns: ReturnType<typeof personPatterns>): Array<{ name: string; at: number }> {
  return patterns
    .flatMap(({ name, pattern }) => {
      const at = [...text.matchAll(pattern)][0]?.index;
      return at === undefined ? [] : [{ name, at }];
    })
    .sort((a, b) => a.at - b.at);
}

export function waitingSpeaker(text: string, people: readonly WaitingPerson[], others: readonly string[] = []): string {
  const lines = [...text.matchAll(QUOTE)];
  const line = lines.at(-1);
  const patterns = personPatterns(people);
  if (!line || line.index === undefined || !patterns.length) {
    return "";
  }
  const start = line.index;
  const end = start + line[0].length;
  const previousEnd = lines.length > 1 ? (lines.at(-2)!.index ?? 0) + lines.at(-2)![0].length : 0;
  // The tag before: the last sentence of the narration since the line before.
  const before = text.slice(previousEnd, start);
  const sentences = before.split(/(?<=[.!?…])\s+|\n+/u).map((piece) => piece.trim()).filter(Boolean);
  const tag = sentences.at(-1) ?? "";
  const tagged = namedIn(tag, patterns);
  // The tag after, carrying on from the line in lower case: "…", sagt Kael.
  const after = text.slice(end).split(/(?<=[.!?…])\s|\n/u)[0] ?? "";
  const following = /^\s*(?:[,–—-]|\p{Ll})/u.test(after) ? namedIn(after, patterns) : [];
  // A tag before that hands the line over (a colon, a comma) is the line's;
  // else a tag after it, else the sentence before.
  const handsOver = /[:,]\s*$/u.test(before);
  if (!handsOver && following.length === 1) {
    return following[0].name;
  }
  if (tagged.length === 1) {
    return tagged[0].name;
  }
  if (tagged.length > 1) {
    // The one the sentence opens on, past an article, is its subject.
    const lead = tag.slice(0, tagged[0].at).match(/\p{L}+/gu) ?? [];
    return lead.every((word) => ANY_ARTICLE.has(textKey(word))) ? tagged[0].name : "";
  }
  if (following.length === 1) {
    return following[0].name;
  }
  // A tag that names nobody ("Er sieht dich an."): the one person the
  // reply's narration names at all, only when it opens on a pronoun (or
  // there is no tag) and names nobody else at the table either.
  const blocking = personPatterns(others.filter((name) => name.trim()).map((name) => ({ name })));
  if (namedIn(tag, blocking).length || (following.length === 0 && /^\s*(?:[,–—-]|\p{Ll})/u.test(after) && namedIn(after, blocking).length)) {
    return "";
  }
  const first = textKey(tag.match(/\p{L}+/u)?.[0] ?? "");
  if (tag && !PRONOUNS.has(first) && !CJK_PRONOUN.test(tag)) {
    return "";
  }
  const narration = text.replace(QUOTE, " ");
  const everyone = new Set(namedIn(narration, patterns).map((entry) => entry.name));
  return everyone.size === 1 ? [...everyone][0] : "";
}

// Whether a call of the turn that the table sees went through: a result with
// no error.
function tableChanged(conversation: ChatMessage[]): boolean {
  const names = new Map<string, string>();
  for (const message of conversation) {
    if (message.role !== "assistant" || !Array.isArray(message.tool_calls)) {
      continue;
    }
    for (const call of message.tool_calls as ToolCallLike[]) {
      const name = call.function?.name ?? call.name;
      if (call.id && name) {
        names.set(call.id, name);
      }
    }
  }
  return conversation.some((message) => {
    if (message.role !== "tool" || !message.tool_call_id || typeof message.content !== "string") {
      return false;
    }
    const name = names.get(message.tool_call_id);
    if (!name || !TABLE_TOOLS.has(name)) {
      return false;
    }
    try {
      const parsed = JSON.parse(message.content) as { error?: unknown } | null;
      return Boolean(parsed) && typeof parsed?.error !== "string";
    } catch {
      return false;
    }
  });
}

// The latest player action this turn: refused by the rules (its reason), or
// gone through. A retry or a limit coaches the model and is passed over.
function lastActionOutcome(conversation: ChatMessage[]): { refusal?: string; resolved?: boolean } | null {
  const names = new Map<string, string>();
  const playersCastings = new Set<string>();
  for (const message of conversation) {
    if (message.role !== "assistant" || !Array.isArray(message.tool_calls)) {
      continue;
    }
    for (const call of message.tool_calls as ToolCallLike[]) {
      const name = call.function?.name ?? call.name;
      if (call.id && name) {
        names.set(call.id, name);
        if (namesPlayersCasting(name, call.function?.arguments)) {
          playersCastings.add(call.id);
        }
      }
    }
  }
  for (let index = conversation.length - 1; index >= 0; index -= 1) {
    const message = conversation[index];
    if (message.role !== "tool" || !message.tool_call_id || typeof message.content !== "string") {
      continue;
    }
    const name = names.get(message.tool_call_id) ?? "";
    const playersAction = PLAYER_ACTION_TOOLS.has(name) || playersCastings.has(message.tool_call_id);
    if (!playersAction && !PURCHASE_TOOLS.has(name)) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(message.content);
    } catch {
      continue;
    }
    const { error, refused } = (parsed ?? {}) as { error?: unknown; refused?: unknown };
    // Only the rules saying no is the player's business. A retry (a wrong id
    // the model sent, a choice to ask for) coaches the model and means
    // nothing at the table, and a cap on the turn is not their character
    // failing.
    if (typeof error === "string" && error.trim()) {
      if (refused === "rules" && playersAction) {
        return { refusal: firstSentences(error) };
      }
      continue;
    }
    return { resolved: true };
  }
  return null;
}

// What a loosely written action is missing, read from the sheet alone: a
// spell the message names as the sheet writes it, whether it can be cast
// now, and its slot level. No word list reads the message, so every table
// language gets the same hint.
function explainLooseAction(player: EmptyTurnPlayer, t: Say): string {
  const lower = textKey(player.text);
  const named = [...player.spells]
    .sort((a, b) => b.length - a.length)
    .find((spell) => lower.includes(textKey(spell)));
  if (!named) {
    return `${t(TRY_AGAIN)} ${t(CARDS_HINT)}`;
  }
  const waiting = player.notReady?.(named);
  if (waiting) {
    return t(COULD_NOT, { reason: waiting });
  }
  const level = player.levelOf(named);
  const example =
    level === 0
      ? t('The GM could not resolve {spell}. Try again with the spell, slot and target spelled out, for example "I cast {spell} on myself."', { spell: named })
      : t('The GM could not resolve {spell}. Try again with the spell, slot and target spelled out, for example "I cast {spell} using a level {level} slot on myself."', { spell: named, level: level ?? 1 });
  return `${example} ${t(CARDS_HINT)}`;
}

// Tool errors often go on to coach the model ("spend the slot with
// use_spell_slot..."); the player needs only the reason.
function firstSentences(text: string): string {
  const plain = text.replace(/\s+/g, " ").trim();
  const cut = plain.search(/[.!?](\s|$)/);
  const first = cut === -1 ? plain : plain.slice(0, cut + 1);
  return /[.!?]$/.test(first) ? first : `${first}.`;
}
