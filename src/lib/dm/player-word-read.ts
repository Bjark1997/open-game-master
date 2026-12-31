// The utility model's reading of a player's words at a table that does not
// play in English (src/lib/dm/player-word-logic.ts reads English itself):
// do they ask for something the character does, do they keep the character
// where they stand, and do they turn an action down. Read once per set of words and kept, before a
// call that would spend or walk the character's turn (prepareWordFor), so
// the synchronous gates find it.

import { createHash } from "node:crypto";
import type { Campaign } from "@/lib/db/campaigns";
import { askReader, messagesForReader } from "@/lib/dm/reader-call";
import { OTHER_JOB } from "@/lib/dm/reader-call-logic";
import { stripReasoningArtifacts } from "@/lib/story-prompt";
import type { WordReading } from "@/lib/dm/player-word-logic";

// `declines` and `ends` are the English reading's turned-down action and end
// of turn in words (player-word-logic.ts englishDeclines, claims-logic.ts
// englishEndsTurn): asked only for acts and holds, a reader read "no vuelvo a
// atacar" as an act or as a question, and the turn ended or the GM was told
// the player only asked (issue 761). `ends` is its own answer because
// gpt-oss-20b, asked for declines, read "Ich greife nicht mehr an, ich beende
// meinen Zug" as no act. `speaks` is the player's line told as the character's
// own words, so the cut of a line the story invented for them (pc-speech-logic.ts)
// needs no speech-verb list per table language.
export const WORD_READER_SYSTEM = `You read what a tabletop RPG player wrote for their own character during a fight, in any language, and answer with exactly one JSON object and nothing else: {"acts":true|false,"holds":true|false,"declines":true|false,"ends":true|false,"looks":true|false,"attacks":true|false,"moves":true|false,"buys":true|false,"speaks":true|false,"asks":true|false,"breaks":true|false}.
Every flag is about what the player's own character does now, as the words declare it. Agreeing with what another character proposed or said ("okay", "gut, wir machen es so, wie du sagst", "machen wir", "sounds good", "d'accord") declares no deed unless the player also says the deed themselves ("okay, we go in"): without it acts, looks, attacks, moves and buys are false. Speech, a suggestion ("I would say we should...", "we could...", "maybe there is another way"), a question ("shall we look whether...?", "...or?", "but how?"), a plan for later or on a condition ("when we go in..."), a wish, an order to another character and a thing the character will not do declare nothing done: they set acts, looks, attacks, moves and buys to false.
acts is true only when the player states their own character doing it now, in the first person singular or the party's \"we\" as a done or declared thing ("ich durchsuche die Leiche", "wir gehen", "Ich schleiche", "je fouille", "registro", "я иду"). It is false for a proposal, however it is worded: first person plural or conditional or subjunctive ("wir könnten", "wir sollten", "wir würden", "lass uns", "ich würde sagen wir", "vielleicht", "on pourrait", "on devrait", "podríamos", "deberíamos", "potremmo", "dovremmo", "мы могли бы", "нам стоит", "we could", "we should"), a plan put to the companion, a question about the plan ("was meinst du?", "was hältst du davon?", "...oder?", "..., non ?", "..., ¿no?", "..., no?", "..., да?", "right?", "or is that too risky?"), however many deeds it names ("wir schauen erstmal ob die Wachen einen Schlüssel haben, oder?", "ich glaub wir sollten schleichen, was meinst du?", "was hältst du davon, wenn wir es mit dem Ring versuchen?"): a proposal asks, it does not do. Then asks is true and acts is false.
acts: the words say that the player's own character performs, or declares to perform, a physical action now: an attack, a spell, a move, breaking or opening or lifting something, searching, using an item or a feature, an action (dodge, dash, hide, help, ready), or ending their turn. A question about the scene, a remark, talk with other characters, a suggestion or a plan, or only saying what their character will not do is not acting.
holds: the words keep their character where they stand ("hold still", "I stay put", "I don't move", "I wait here", "I stand my ground"). Holding a door or casting Hold Person is not a hold.
declines: the words say their character will not do an action ("I won't attack again", "no more spells").
ends: the words end their turn now ("I end my turn", "that's my turn", "I'm done").
looks: the words only look at, examine, ask about or listen to something, or check what the character already carries by looking in their own purse or pack or counting what they hold, and do nothing to it: no taking, using, giving, climbing, opening, counting out or moving ("I look at the hole", "She studies the door", "I count my gold"). Describing what can be seen is looking. Searching, rummaging in, patting down or checking a body, a container, a pocket or a place for things ("I check whether the postman has a bag on him", "I search the chest"), picking up or opening is an action, not looking: acts is true and looks is false.
attacks: the words have their character attack a creature or a person, or run up to do so ("I charge the goblin", "I attack him", "I shoot the guard"). Only asking whether they may, or saying they will not, is not attacking.
moves: the words say their character or the party goes, walks, travels, enters, leaves or arrives somewhere else, or ask to ("we head to the inn", "let's go in", "may we enter?"). A walk to a person, stall or spot counts even when it stays in the same scene and even when the same line also asks something ("Ich gehe zum Händler und frage, was eine Fackel kostet"): the going is the move. Looking, searching, asking or doing something where they stand is not moving, and neither is telling someone how to walk when it happens ("Kael, stay behind me when we go in"): the party has not gone yet.
buys: the words say their character buys, pays for or takes a thing at a price ("I buy the rope", "I'll take it", "here are 5 silver for it"). Asking what it costs, asking for a better price, haggling, offering less, or looking at the goods is not buying.
speaks: the words are, or tell, what their character says aloud: talk to someone, a question, a call, an answer, a greeting, a promise, a threat, a quoted line ("I ask the innkeeper for work", "Sera says: let's go", "I tell him we stay"). Only doing something, or thinking it, is not speaking. This is separate from acts: one line may both speak and act.
breaks: the words have their character smash, break, force, destroy, strike, shoot, cut, burn or kick at a thing (a door, a lock, a chest, a wall, a rope, a net, an object) instead of opening, picking, lifting or using it as it is made to be used ("I smash the door", "I shoot the rope", "I cut through the net", "Ich schlage gegen die Tür", "Ich schlage die Truhe auf"), or have them try again or keep going at it without saying what ("again", "nochmal", "keep at it until it gives", "weiter, bis sie nachgibt"). Opening, unlocking, picking a lock, pushing a door, drinking, taking and searching are not breaking. Attacking a creature is attacks, not breaks.
asks: the words only ask someone something or wonder aloud and neither do nor press for anything ("Kael, what do you think?", "shall we wait?", "but how?"). A question that also states a deed ("I open the door, is it locked?") is not only asking.`;

const readings = new Map<string, WordReading>();
// Reads under way: words asked about while their read is still out (turn.ts
// sends it as the reply is written) wait for that one.
const underWay = new Map<string, Promise<WordReading | null>>();
const MAX_KEPT = 200;

function keyOf(campaign: Campaign, text: string): string {
  const route = campaign.settings;
  return createHash("sha1")
    .update(JSON.stringify([campaign.id, route.utilityProvider, route.utilityModel, route.textProvider, route.customModel, route.localTextModel, text]))
    .digest("hex");
}

export function parseWordReading(reply: string): WordReading | null {
  const found = stripReasoningArtifacts(reply).match(/\{[\s\S]*\}/);
  if (!found) {
    return null;
  }
  try {
    const parsed = JSON.parse(found[0]) as Record<string, unknown>;
    return typeof parsed.acts === "boolean" && typeof parsed.holds === "boolean" ? { acts: parsed.acts, holds: parsed.holds, declines: parsed.declines === true, ends: parsed.ends === true, looks: parsed.looks === true, attacks: parsed.attacks === true, ...(typeof parsed.moves === "boolean" ? { moves: parsed.moves } : {}), ...(typeof parsed.buys === "boolean" ? { buys: parsed.buys } : {}), ...(typeof parsed.speaks === "boolean" ? { speaks: parsed.speaks } : {}), ...(typeof parsed.asks === "boolean" ? { asks: parsed.asks } : {}), ...(typeof parsed.breaks === "boolean" ? { breaks: parsed.breaks } : {}) }
      : null;
  } catch {
    return null;
  }
}

// The kept reading of these words, or null when none was made.
export function keptWordReading(campaign: Campaign, text: string): WordReading | null {
  return readings.get(keyOf(campaign, text)) ?? null;
}

// Reads the words once and keeps the reading. A failed or unreadable call
// keeps nothing: the gates then fall back to the line-by-line rules.
export async function readWords(campaign: Campaign, text: string): Promise<WordReading | null> {
  const key = keyOf(campaign, text);
  const kept = readings.get(key);
  if (kept) {
    return kept;
  }
  const running = underWay.get(key);
  if (running) {
    return running;
  }
  const read = askWords(campaign, text, key).finally(() => underWay.delete(key));
  underWay.set(key, read);
  return read;
}

async function askWords(campaign: Campaign, text: string, key: string): Promise<WordReading | null> {
  const reply = await askReader(
    campaign.settings,
    messagesForReader(campaign.settings, {
      own: [
        { role: "system", content: WORD_READER_SYSTEM },
        { role: "user", content: `Player's words:\n${text.slice(0, 2000)}` },
      ],
      heading: "Player's words",
      passage: text.slice(0, 2000),
      question: `${OTHER_JOB}\n\n${WORD_READER_SYSTEM}`,
    }),
    { task: "player_word" },
    (answer) => parseWordReading(answer) !== null,
  );
  if (reply === null) {
    console.error("[player-word] the reader call failed; the words are read line by line");
    return null;
  }
  const reading = parseWordReading(reply);
  if (reading) {
    if (readings.size >= MAX_KEPT) {
      readings.delete(readings.keys().next().value as string);
    }
    readings.set(key, reading);
  }
  return reading;
}
