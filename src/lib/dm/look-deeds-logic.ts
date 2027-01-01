// For a player who only looked (r74 Zug 5, "Erst schauen wir uns um"): which
// sentence of the narration tells the hero doing something beyond the look.
// Only a POSITIVE list counts: a verb of a clear deed (taking, opening,
// searching, lifting, going, pushing, drinking, attacking ...), or a verb of
// examining or finding with a container or a body after it ("untersucht die
// Taschen", "findet in der Tasche"). Everything else stays: what the hero
// sees, recognizes, counts, where he stands, a verb this list does not know.
// A narration is never cut for what a list failed to name.

// The inflected forms of each language's deed verbs: stems with the endings a
// verb takes in the present and past (and, for German, the participle). They
// are anchored at both ends, so "gehört" or "legendär" are no "geht"/"legt".
// Left out on purpose: turning one's head, throwing a look, standing, finding.
const STEMS: Record<string, { stems: string; ending: string }> = {
  english: {
    stems: "take|took|taken|grab|pick|open|lift|push|pull|touch|search|rifle|loot|drink|eat|ignite|drop|put|pocket|twist|walk|step|follow|climb|pry|smash|hit|strike|struck|stab|slash|swing|attack|kick|punch|drew|kneel|crouch|enter|approach|slip|sneak|steal|stole|snatch|yank|seize|grasp|shove|tear|tore|rip|hurl|throw|threw|unlock|loosen|wrench|sheathe|unsheathe|jump|leap|rummage|ransack|pluck|retrieve|collect|swipe|dig|dug|tug",
    ending: "(?:s|es|ed|d|ing|n|en)?",
  },
  german: {
    stems: "durchw[üu]hl|durchsuch|nimm|nehm|nahm|genomm|greif|griff|gegriff|öffn|heb|hob|hebt|geh|ging|gegang|tritt|trat|tret|folg|schieb|schob|zieh|zog|gezog|pack|zünd|trink|trank|iss|ess|aß|leg|steck|angreif|schlag|schlug|klau|stiehl|stahl|stehl|knick|kniet|hock|bück|beug|schleich|renn|lauf|lief|spring|sprang|kletter|reiß|riss|schleuder|wirf|werf|warf|bewegt|beweg|berühr|fass|ergreif|plünder|schnapp|zerr|stoß|stieß|tast|wühl|hol|raff|ramm|trag|trug|setz|stell|bring",
    ending: "(?:e|st|t|en|et|te|ten|ete|ete)?",
  },
  french: {
    stems: "prend|pren|pri|saisi|ouvr|ouvert|soulèv|soulev|pouss|tir|fouill|ramass|attrap|march|avanc|entr|approch|suiv|suit|allum|boi|bu|mang|pos|mett|mis|gliss|attaqu|frapp|touch|tourn|grimp|agenouill|vol|arrach|empoign|fracass|brise|lev|tend|plong|sort|pass",
    ending: "(?:e|es|ent|ez|s|t|a|ait|èrent|é|ée|er|ant|it|ons)?",
  },
  spanish: {
    stems: "tom|cog|agarr|abr|abier|levant|empuj|tir|registr|rebusc|recog|guard|beb|com|enciend|encend|atac|golpe|camin|avanz|entr|acerc|sigu|trep|arranc|rob|pon|coloc|sac|meti|met|cogi|agach|arrodill|desliz|apart|arroj|lanz",
    ending: "(?:a|as|o|e|es|an|en|ó|ió|aron|ieron|ado|ido|ando|iendo|amos|ó|a)?",
  },
  italian: {
    stems: "prend|pres|pigli|afferr|apr|apert|sollev|spingh|spinge|spint|tir|frug|racco|bev|mang|accend|attacc|colp|cammin|avanz|entr|avvicin|segu|arramp|rub|mett|mis|post|infil|afferr|abbass|inginocch|scagli|lanci",
    ending: "(?:a|i|o|e|ano|ono|ato|ito|ando|endo|ì|é|ò|ava|eva|ette|arono)?",
  },
  portuguese: {
    stems: "peg|abr|abert|levant|empurr|puxa|revist|vasculh|tom|apanh|beb|com|acend|atac|bat|and|avanc|entr|aproxim|segu|guard|coloc|põe|pon|roub|agach|ajoelh|lanç",
    ending: "(?:a|as|o|e|es|am|em|ou|eu|aram|eram|ado|ido|ando|endo|amos)?",
  },
  russian: {
    stems: "берёт|берет|берёшь|возьм|взял|хват|схват|откр|подним|подня|толка|толкн|тян|тащ|обыск|рыщ|рой|идёт|идет|идёшь|идешь|шагн|шага|вход|вошёл|вошел|следу|пьёт|пьет|ест|зажиг|зажга|атак|удар|бьёт|бьет|клад|полож|прят|сунул|сует|забир|забер|опуска|наклон|встаёт|встает",
    ending: "(?:ает|аешь|яет|яешь|ет|ешь|ёт|ёшь|ит|ишь|ут|ют|ат|ят|ал|ала|али|ул|ула|ули|ил|ила|или|ся|сь|а|у|ы|и)?",
  },
  dutch: {
    stems: "pak|neem|neemt|open|til|duw|trek|doorzoek|zoek|loop|ga|volg|drink|eet|steek|leg|sla|pak|grijp|klim|sluip|kniel|breek|stap|schuif|raap|trap",
    ending: "(?:t|en|te|ten|de|den|d)?",
  },
};
const FORMS = new Map<string, { plain: RegExp; participle: RegExp | null }>(
  Object.entries(STEMS).map(([language, { stems, ending }]) => [
    language,
    {
      plain: new RegExp(`^(?:${stems})${ending}$`, "u"),
      participle: language === "german" ? new RegExp(`^ge(?:${stems})(?:t|et|en)$`, "u") : null,
    },
  ]),
);

// Verbs of examining or finding, and the containers and bodies they need after
// them to be a search ("untersucht die Taschen", "findet in der Tasche"); a
// found thing alone ("entdeckt eine Truhe") is only seen.
const EXAMINE: Record<string, string> = {
  english: "examin|inspect|check|frisk|search|investigat|study|studi",
  german: "untersuch|prüf|durchleucht|mustert|inspizier",
  french: "examin|inspect|fouill|vérifi|palp",
  spanish: "examin|inspeccion|registr|revis|comprueb",
  italian: "esamin|ispezion|controll|perquisi",
  portuguese: "examin|inspecion|revist|verific",
  russian: "осматрива|осмотр|исследу|проверя|обшар",
  dutch: "onderzoek|inspecteer|controleer|doorzoek",
};
const FIND: Record<string, string> = {
  english: "find|found|discover|spot|uncover",
  german: "find|fand|gefunden|entdeck|stöß|stoß",
  french: "trouv|découvr|déniche",
  spanish: "encuentr|descubr|hall",
  italian: "trov|scopr",
  portuguese: "encontr|descobr|ach",
  russian: "наход|найд|нашёл|нашел|обнаруж",
  dutch: "vind|vond|gevonden|ontdek",
};
const CONTAINERS: Record<string, string> = {
  english: "pocket|bod(?:y|ies)|corpse|chest|pouch|purse|bag|satchel|crate|belt|backpack|sack|coffin|drawer|cupboard|cabinet",
  german: "tasche|leiche|truhe|beutel|körper|rucksack|kiste|sack|gürtel|schublade|schrank|geldbörse|börse|toten|gefallen",
  french: "poche|corps|cadavre|coffre|bourse|sac|besace|ceinture|tiroir|armoire",
  spanish: "bolsillo|cuerpo|cadáver|cofre|bolsa|saco|mochila|cinturón|cajón",
  italian: "tasc|corp|cadaver|forziere|borsa|sacc|zaino|cintur|cassett",
  portuguese: "bolso|corpo|cadáver|baú|bolsa|saco|mochila|cinto|gaveta",
  russian: "карман|тел[ао]|труп|сундук|мешок|сумк|рюкзак|пояс|ящик",
  dutch: "zak|lichaam|lijk|kist|buidel|tas|rugzak|riem|lade",
};
const PREPOSITIONS: Record<string, readonly string[]> = {
  english: ["in", "inside", "from", "on", "among", "within"],
  german: ["in", "aus", "an", "bei", "unter", "am", "im", "auf"],
  french: ["dans", "sur", "de", "du", "parmi", "sous"],
  spanish: ["en", "de", "dentro", "entre", "del", "sobre"],
  italian: ["in", "nella", "nel", "dalla", "dal", "tra", "sul", "nelle"],
  portuguese: ["em", "no", "na", "dentro", "de", "do", "da", "entre"],
  russian: ["в", "из", "у", "на", "среди", "внутри"],
  dutch: ["in", "uit", "bij", "op", "onder", "tussen"],
};
const EXAMINES = new Map(Object.entries(EXAMINE).map(([language, stems]) => [language, new RegExp(`^(?:${stems})`, "u")]));
const FINDS = new Map(Object.entries(FIND).map(([language, stems]) => [language, new RegExp(`^(?:${stems})`, "u")]));
const HOLDERS = new Map(Object.entries(CONTAINERS).map(([language, stems]) => [language, new RegExp(`^(?:${stems})`, "u")]));

// A look with a verb of giving or throwing ("wirft einen Blick", "takes a
// look"): no deed, whichever the verb is.
const GLANCE_NOUN = /(?:look|glance|peek|blick|blicke|regard|coup|vistazo|mirada|occhiata|sguardo|взгляд|blik)s?$/u;
const INDEFINITE = new Set(["a", "an", "ein", "eine", "einen", "einem", "einer", "un", "une", "una", "uno", "um", "uma", "een", "один", "одним"]);
// "wirft einen kurzen Blick", "takes a look", "dà un'occhiata": a look given
// or thrown with an indefinite article, whichever the verb; "den Blick gesenkt"
// is no glance.
function glanceAt(tokens: readonly string[], at: number): boolean {
  const near = tokens.slice(at + 1, at + 5).map(word);
  const noun = near.findIndex((next) => GLANCE_NOUN.test(next));
  return noun >= 0 && (near[noun].includes("'") || near.slice(0, noun).some((next) => INDEFINITE.has(next)));
}
const CLAUSE_BREAK = new Set(["die", "der", "das", "welche", "welcher", "that", "which", "who", "qui", "que", "dont", "quien", "che", "cui", "который", "которая", "которое", "которые", "dat", "welke"]);
const SUBJECTS = new Set(["ihr", "du", "er", "sie", "wir", "you", "he", "she", "they", "il", "elle", "tu", "vous", "ils", "elles", "él", "ella", "ellos", "lui", "lei", "loro", "ele", "ela", "ты", "вы", "он", "она", "они", "jij", "hij", "zij"]);
const AUXILIARY = new Set(["ist", "sind", "seid", "bist", "hat", "habt", "haben", "hast", "has", "have", "had", "est", "sont", "êtes", "a", "ont", "avez", "as", "ha", "hanno", "è", "sono", "han", "he", "es"]);
const STANDS = /^(?:steh|stand|gestanden|stand|stands|stood)/u;
const UP = new Set(["auf", "up"]);

const word = (token: string) => token.replace(/[^\p{L}\p{M}'’-]/gu, "").toLowerCase();

// Whether the sentence, given as its tokens with the verb at `verbAt`, tells
// the hero doing something beyond a look.
export function tellsDeedBeyondLook(tokens: readonly string[], verbAt: number, language: string): boolean {
  const forms = FORMS.get(language);
  if (!forms) {
    return false;
  }
  // A relative clause ("eine Truhe, die in der Ecke steht") tells the scene.
  let end = tokens.length;
  for (let at = verbAt + 1; at < tokens.length; at++) {
    if (/,$/u.test(tokens[at - 1]) && CLAUSE_BREAK.has(word(tokens[at]))) {
      end = at;
      break;
    }
  }
  const words = tokens.slice(0, end).map(word);
  // "Bjark steht schnell auf", not "Ihr steht auf einer Galerie".
  const last = words.length - 1;
  for (let at = verbAt; at <= last; at++) {
    if (STANDS.test(words[at]) && words.some((found, next) => next > at && UP.has(found) && (next === last || JOINS.test(words[next + 1] ?? "") || /[,;]$/u.test(tokens[next])))) {
      return true;
    }
  }
  const examine = EXAMINES.get(language);
  const find = FINDS.get(language);
  const holders = HOLDERS.get(language);
  const prepositions = new Set(PREPOSITIONS[language] ?? []);
  // The verb after the subject, and a verb a joining word or a comma opens
  // ("schaut sich um und nimmt den Ring", "looks around, then opens it"):
  // a noun or an adjective elsewhere ("an open door") is no verb.
  for (let at = verbAt; at <= last; at++) {
    const found = words[at];
    const opens = JOINS.test(words[at - 1] ?? "") || /[,;]$/u.test(tokens[at - 1] ?? "") || (SUBJECTS.has(words[at - 1]) && JOINS.test(words[at - 2] ?? ""));
    // "ist zur Truhe gegangen", "est entré": the participle of a perfect.
    const perfect = AUXILIARY.has(words[verbAt]) && (at === last || at === verbAt + 1);
    if (!found || (at > verbAt && !opens && !perfect)) {
      continue;
    }
    const glance = glanceAt(tokens, at);
    if (!glance && (forms.plain.test(found) || forms.participle?.test(found))) {
      return true;
    }
    if (examine?.test(found)) {
      if (words.slice(at + 1).some((next) => holders?.test(next))) {
        return true;
      }
    } else if (find?.test(found)) {
      const near = words.slice(at + 1);
      const holder = near.findIndex((next) => holders?.test(next));
      if (holder >= 0 && near.slice(Math.max(0, holder - 2), holder).some((next) => prepositions.has(next))) {
        return true;
      }
    }
  }
  return false;
}

const JOINS = /^(?:und|and|et|y|e|и|then|dann|puis|luego|poi|en|maar|but|aber|mais|pero|ma|но)$/u;
const bareToken = (token: string) => token.replace(/[^\p{L}\p{M}'’-]/gu, "");
