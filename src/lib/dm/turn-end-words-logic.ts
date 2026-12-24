// A player's own words that end their combat turn, at a table that plays in
// German, French or Spanish: the plain ways a player says it, read beside
// the reader's reading of the same words (player-word-read.ts `ends`, and
// claims.ts readTurnEndInWords's turn_over claim), which serves every
// language. English is claims-logic.ts englishEndsTurn. A miss here costs
// what any other phrasing already pays, the reader's reading alone; the
// pattern is kept because a reader alone read "Ich beende meinen Zug noch
// nicht" as the end and "Dann beende ich meinen Zug" as none (PR 1292's
// German playtest), and a player's turn now ends only on their word.
//
// Read sentence by sentence. A question ends nothing ("Beende ich meinen
// Zug?", "¿Termino mi turno?"); a negation in the phrase's own clause keeps
// the turn ("Ich beende meinen Zug noch nicht", "je ne termine pas mon
// tour"), while one in another clause leaves it ("Ich greife nicht mehr an,
// ich beende meinen Zug", issue 761's turned-down attack); and a condition
// anywhere before it in the sentence makes it a plan, not the end ("Wenn ich
// treffe, beende ich meinen Zug", "Si je touche, je termine mon tour").

// `turn` holds every word a player could end a turn with, the plain phrasings
// above and the looser ones the reader still reads ("Weiter zum Goblin",
// "Au suivant", "Listo, siguiente"). Words with none of them only declare
// what the character does ("Kara greift Kaelen mit dem Holzschwert an."),
// and end nothing: Qwen as the reader read that line as the end of Kara's
// turn and the foes went before she could move (play-test 2026-12-18), as
// the helper model did in English (claims-logic.ts englishOnlyDeclares,
// issue 966). The list errs wide: a word too many only asks the reader.
type TurnWords = { ends: RegExp[]; not: RegExp; condition: RegExp; turn: RegExp };

// Letters by Unicode: \b would take "è" or "ñ" for a gap.
const L = "\\p{L}\\p{N}_";
const at = (body: string) => new RegExp(`(?<![${L}])(?:${body})(?![${L}])`, "giu");
// A phrase that closes a turn only as a sentence of its own ("Ich bin
// fertig", "J'ai fini", "Eso es todo"), as English's "I'm done".
const alone = (body: string) => new RegExp(`(?<![${L}])(?:${body})(?=\\s*(?:[.!;\\n]|$))`, "giu");
const word = (body: string) => new RegExp(`(?<![${L}])(?:${body})(?![${L}])`, "iu");

const WORDS: Partial<Record<string, TurnWords>> = {
  german: {
    ends: [
      at("beend(?:ig)?e(?:\\s+\\p{L}+){0,3}?\\s+(?:meinen|den)\\s+zug"),
      // A commanded companion is told in the third person ("Hollis beendet
      // dann seinen Zug", "Er soll den Zug beenden").
      at("beend(?:ig)?e[tn](?:\\s+\\p{L}+){0,3}?\\s+(?:den|seinen|ihren|diesen)\\s+zug"),
      at("(?:meinen|den|seinen|ihren)\\s+zug(?:\\s+\\p{L}+){0,2}?\\s+(?:beenden|beende|beendet)"),
      alone("(?:er|sie)\\s+ist\\s+(?:jetzt\\s+|dann\\s+)?fertig"),
      at("mein\\s+zug\\s+ist(?:\\s+\\p{L}+){0,2}?\\s+(?:vorbei|beendet|zu\\s+ende|um)"),
      at("zug\\s+(?:beendet|vorbei|ende)"),
      alone("ich\\s+bin\\s+(?:jetzt\\s+|dann\\s+)?fertig(?:\\s+(?:mit\\s+meinem\\s+zug|für\\s+(?:jetzt|diesen\\s+zug|diese\\s+runde)))?"),
      alone("das\\s+(?:war['’]?s|war\\s+es)(?:\\s+(?:für\\s+(?:mich|jetzt|diesen\\s+zug|diese\\s+runde)|von\\s+mir))?"),
    ],
    not: word("nicht|kein|keinen|nie|niemals"),
    condition: word("wenn|falls|sobald|bevor|ob|bis|ohne|sollte"),
    turn: word("z(?:u|ü)g(?:e|es)?|runden?|fertig|vorbei|war['’]?s|wär['’]?s|war\\s+es|alles|reicht|mehr\\s+nicht|pass(?:e|en|t)?|ende|beend\\p{L}*|schluss|nichts\\s+(?:mehr|weiter)|weiter|dran|nächste\\p{L}*|durch|erledigt"),
  },
  french: {
    ends: [
      at("(?:termine|finis|achève|acheve|clos)(?:\\s+\\p{L}+){0,2}?\\s+(?:mon|le)\\s+tour"),
      at("(?:terminer|finir|achever)\\s+(?:mon|le)\\s+tour"),
      at("fin\\s+de\\s+(?:mon|ce)\\s+tour"),
      at("mon\\s+tour\\s+est(?:\\s+\\p{L}+){0,1}?\\s+(?:fini|terminé|termine|achevé)"),
      at("(?:je\\s+)?passe\\s+mon\\s+tour"),
      alone("j['’]ai\\s+(?:\\p{L}+\\s+)?(?:fini|terminé)(?:\\s+(?:mon\\s+tour|pour\\s+ce\\s+tour))?"),
      alone("c['’]est\\s+tout(?:\\s+pour\\s+(?:moi|ce\\s+tour|l['’]instant))?"),
    ],
    not: new RegExp(`(?<![${L}])(?:ne|pas|jamais)(?![${L}])|(?<![${L}])n['’]`, "iu"),
    condition: new RegExp(`(?<![${L}])(?:si|quand|lorsque|dès\\s+que|avant\\s+de|avant\\s+que|sans|jusqu['’]à)(?![${L}])|(?<![${L}])s['’]il`, "iu"),
    turn: word("tours?|fini\\p{L}*|finis|termin\\p{L}*|ach[eè]v\\p{L}*|clos|fin|tout|pass\\p{L}*|rien\\s+(?:d['’]autre|de\\s+plus)|c['’]est\\s+bon|voilà|fait|suivant\\p{L}*|à\\s+toi|a\\s+toi|à\\s+vous|prochain\\p{L}*"),
  },
  spanish: {
    ends: [
      at("(?:termino|acabo|finalizo|cierro)(?:\\s+\\p{L}+){0,2}?\\s+(?:mi|el)\\s+turno"),
      at("(?:terminar|acabar|finalizar)\\s+(?:mi|el)\\s+turno"),
      at("fin\\s+de\\s+mi\\s+turno"),
      at("mi\\s+turno\\s+(?:\\p{L}+\\s+)?(?:termina|terminó|acaba|acabó|terminado|acabado)"),
      at("paso\\s+(?:mi\\s+)?turno"),
      alone("(?:ya\\s+)?(?:he\\s+)?(?:terminado|acabado|terminé|acabé)(?:\\s+(?:mi\\s+turno|por\\s+ahora|este\\s+turno))?"),
      alone("eso\\s+es\\s+todo(?:\\s+por\\s+(?:ahora|este\\s+turno|mi\\s+parte))?"),
    ],
    not: word("no|nunca|jamás|jamas"),
    condition: word("si|cuando|antes\\s+de|antes\\s+que|sin|hasta|en\\s+cuanto|mientras"),
    turn: word("turnos?|termin\\p{L}*|acab\\p{L}*|finaliz\\p{L}*|cierro|fin|todo|paso|pas[aoé]\\p{L}*|nada|ya\\s+est[aá]|hecho|siguiente|listo|lista|te\\s+toca|os\\s+toca|pr[oó]xim\\p{L}*"),
  },
};

// A player may write English at any table ("then I end my turn" at a French
// one): its words of a turn's end leave the line to the reader too, as
// claims-logic.ts ENGLISH_TURN_WORDS.
const ENGLISH_TURN = word("turn|done|finish(?:ed|es)?|over|pass(?:es|ing)?|end(?:s|ed|ing)?|nothing\\s+(?:else|more)|that['’]?s\\s+(?:it|all)|next");

const SENTENCE_END = /[.!?\n]/g;
const CLAUSE_MARK = /[,;:]/;

// True when the words end the turn now, false when they name its end only to
// keep it open, ask about it or plan it, or hold no word of a turn's end at
// all, and null when they end it some other way or the language has no list
// (the reader decides).
export function turnEndInWords(text: string, language: string): boolean | null {
  const words = WORDS[language];
  if (!words) {
    return null;
  }
  let named = false;
  for (const pattern of words.ends) {
    for (const match of text.matchAll(pattern)) {
      named = true;
      const start = match.index ?? 0;
      const end = start + match[0].length;
      const sentenceStart = Math.max(0, ...[...text.slice(0, start).matchAll(SENTENCE_END)].map((mark) => (mark.index ?? 0) + 1));
      const rest = text.slice(end);
      const stop = rest.search(/[.!?\n]/);
      const closing = stop < 0 ? "" : rest[stop];
      const before = text.slice(sentenceStart, start);
      // "¿" opens a Spanish question; "?" closes one in every language.
      const asks = closing === "?" || before.includes("¿");
      const clauseStart = Math.max(...[...before].map((char, index) => (CLAUSE_MARK.test(char) ? index + 1 : 0)), 0);
      const after = stop < 0 ? rest : rest.slice(0, stop);
      const clauseEnd = after.search(CLAUSE_MARK);
      const clause = `${before.slice(clauseStart)} ${clauseEnd < 0 ? after : after.slice(0, clauseEnd)}`;
      if (!asks && !words.not.test(clause) && !words.condition.test(before)) {
        return true;
      }
    }
  }
  return named || !(words.turn.test(text) || ENGLISH_TURN.test(text)) ? false : null;
}

// What a player's words declare their character does, with a verb of a walk
// or a blow, in either person ("Ich laufe zum Goblin und greife an", "Hollis
// rennt zur Tür"): stems, so every form of the verb is read, and a sentence
// that asks, refuses or makes it a condition declares nothing. Only German
// has the list; other languages are left to the reader's kept reading
// (player-word.ts playerDeclaresDeedInWords). A look, a count or a question
// about the scene names none of these verbs.
const GERMAN_DEEDS = [
  word("greif\\p{L}*(?:\\s+[^.!?\\n]*?)?\\s+an"),
  word("(?:attackier|stürm|renn|läuf|lauf|schieß|schiess|stich|stech|spring|schleich|eil|werf|wirf|marschier)\\p{L}*"),
  word("(?:bewege?t?|nähere?t?)\\s+sich"),
  word("geh\\p{L}*\\s+(?:\\p{L}+\\s+){0,2}?(?:zu|zum|zur|auf|nach|hinter|vor|zurück)"),
];

export function declaresDeedInWords(text: string, language: string): boolean {
  const words = WORDS[language];
  if (language !== "german" || !words) {
    return false;
  }
  return text
    .split(/(?<=[.!?\n])/)
    .some((sentence) => !/[?¿]\s*$/.test(sentence.trim()) && !words.not.test(sentence) && !words.condition.test(sentence) && GERMAN_DEEDS.some((pattern) => pattern.test(sentence)));
}

// The walks among those words, where the GM would move the party: a verb of
// going with a place after it ("Ich gehe zum Händler und frage ...", "Wir
// gehen in den Wald", "Ich trete an den Stand"). The same stems the deeds use,
// without the blows. "gehe die Waren durch" or "gehe auf das Angebot ein" are
// no walk, so only a place word follows ("in" and "ins" directly), and a
// question, a refusal or a condition states none. The union with the reader's
// moves flag (player-word.ts moveUnstated): the reader weighs a line that also
// asks, and a table of one has no parting read to say it.
const GERMAN_WALKS = [
  word("(?:geh|lauf|läuf|renn|eil|marschier|schleich|reit|fahr|schwimm)\\p{L}*\\s+(?:\\p{L}+\\s+){0,2}?(?:zu|zum|zur|nach|zurück|hinein|hinaus|hinüber)"),
  word("(?:geh|lauf|läuf|renn|eil|marschier|schleich|reit|fahr|schwimm)\\p{L}*\\s+(?:(?:jetzt|dann|nun|alle|zusammen)\\s+)?(?:in|ins)"),
  word("(?:begeb|bewege?t?|näher)\\p{L}*\\s+(?:mich|uns|sich)\\s+(?:\\p{L}+\\s+){0,2}?(?:zu|zum|zur|nach|in|ins|hinein|hinaus)"),
  word("tret\\p{L}*\\s+(?:wir\\s+)?(?:zu|zum|zur|an|ein|ins)"),
];

export function declaresWalkInWords(text: string, language: string): boolean {
  const words = WORDS[language];
  if (language !== "german" || !words) {
    return false;
  }
  return text
    .split(/(?<=[.!?\n])/)
    .some((sentence) => !/[?¿]\s*$/.test(sentence.trim()) && !words.not.test(sentence) && !words.condition.test(sentence) && GERMAN_WALKS.some((pattern) => pattern.test(sentence)));
}

// The send-back for a fight turn its player declared in words (and perhaps
// ended) that the reply told with no call (turn.ts): the move, the attack and
// the end are the engine's, and only a call makes them. `ends`: the player
// also said the turn ends; else the turn stays open, and a line that only
// asked or looked may be answered again.
export function declaredTurnPrompt(name: string, ends = true): string {
  if (!ends) {
    return `[System] ${name}'s player declared what ${name} does, but your reply called no tool, so nothing happened on the board: no move, no attack, and the turn is still ${name}'s. Resolve what the player declared with the tools now, in order (move_token to walk toward the target as far as their speed allows, then pc_attack if the target is in reach). The player did not end the turn: do not call end_turn. Do not tell a walk or a blow the tools did not make; narrate from their results. If the words only ask or look, call no tool and give the same answer again.`;
  }
  return `[System] ${name}'s player declared what ${name} does and said the turn ends, but your reply called no tool, so nothing happened on the board: no move, no attack, and the turn is still ${name}'s. Resolve what the player declared with the tools now, in order (move_token to walk toward the target as far as their speed allows, then pc_attack if the target is in reach), then end_turn for ${name} as the player said. Do not tell a walk or a blow the tools did not make; narrate from their results.`;
}

// The send-back for an attack the player's own words declared with no fight
// running, which the reply only told (turn.ts): the fight, the walk and the
// blow are the engine's, and only calls make them. The way out stays open: a
// reader may have taken a remark for an attack.
export function declaredAttackPrompt(words: string): string {
  const quote = words.length > 160 ? `${words.slice(0, 157)}...` : words;
  return `[System] A player declared an attack ("${quote}") and no encounter is running, but your reply called no tool, so nothing was resolved: no fight, no initiative, no move, no blow. If they attack a creature, call start_encounter now with the foes involved, then resolve the attack with the combat tools in order (move_token to close the distance as far as their speed allows, then pc_attack if the target is in reach). Narrate only what the results show. If the words attack no one, call no tool and give the same narration again.`;
}
