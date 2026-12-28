// A player spoke, and the story's version of their line adds a sentence they
// never wrote (play test r54, German: the player asked the innkeeper where
// the goblin was last seen; the story wrote "... Wir werden sehen, was wir
// tun können."). One shared word keeps the line, but a sentence of it that
// shares no content word with the player's words and holds two or more is the
// story's own promise and is cut; one sentence always stays. Language
// independent: the stems and stop words of the table's language only.
import assert from "node:assert/strict";
import { stopWordsFor } from "../src/lib/language/language.ts";
import * as logic from "../src/lib/dm/pc-speech-logic.ts";

const SERA = { id: "c-sera", name: "Sera" };
const sheets = [SERA, { id: "c-ogra", name: "Ogra" }];

function run(language, player, text, quote, claim = true) {
  const spoken = claim ? [{ line: quote, speaker: { kind: "pc", id: SERA.id, name: "Sera" } }] : [];
  return logic.cutHeroLines([text], { spoken, sheets, heroes: new Set([SERA.id]), seats: new Set([SERA.id]), npcs: ["Greta"], playerWords: [player], stopWords: stopWordsFor(language) }).parts[0];
}

for (const claim of [true, false]) {
  const how = claim ? "with the reader's entry" : "by the prose alone";
  const de = run("german", "Ich frage die Wirtin Greta freundlich, wo der Goblin mit dem Lamm zuletzt gesehen wurde.",
    "Sera tritt an die Theke. „Sagt mir nur, wo genau ihr den Schatten gesehen habt, Mutter Greta. Wir werden sehen, was wir tun können.“ Greta wischt den Tisch.",
    "Sagt mir nur, wo genau ihr den Schatten gesehen habt, Mutter Greta. Wir werden sehen, was wir tun können.", claim);
  assert.match(de, /Mutter Greta\.“ Greta wischt/, `German ${how}: ${de}`);
  assert.doesNotMatch(de, /werden sehen/, `German ${how}: ${de}`);

  const es = run("spanish", "Pregunto a la posadera Greta dónde vieron por última vez al goblin con el cordero.",
    "Sera se acerca. «Decidme dónde vieron al goblin, señora Greta. Veremos qué podemos hacer por vosotros.» Greta limpia la mesa.",
    "Decidme dónde vieron al goblin, señora Greta. Veremos qué podemos hacer por vosotros.", claim);
  assert.match(es, /señora Greta\.» Greta limpia/, `Spanish ${how}: ${es}`);
  assert.doesNotMatch(es, /Veremos/, `Spanish ${how}: ${es}`);

  const fr = run("french", "Je demande à l'aubergiste Greta où le gobelin a été vu pour la dernière fois avec l'agneau.",
    "Sera s'approche. « Dites-moi où le gobelin a été vu, dame Greta. Nous verrons ce que nous pouvons faire pour vous. » Greta essuie la table.",
    "Dites-moi où le gobelin a été vu, dame Greta. Nous verrons ce que nous pouvons faire pour vous.", claim);
  assert.match(fr, /dame Greta\.\s?» Greta essuie/, `French ${how}: ${fr}`);
  assert.doesNotMatch(fr, /verrons/, `French ${how}: ${fr}`);

  // Controls: a one-sentence quote, a second sentence sharing a word, a short
  // closing, and a companion's line all stay whole.
  const one = run("german", "Ich frage die Wirtin Greta, wo der Goblin gesehen wurde.", "Sera beugt sich vor. „Wo habt ihr den Schatten gesehen, Mutter Greta?“ Greta schweigt.", "Wo habt ihr den Schatten gesehen, Mutter Greta?", claim);
  assert.match(one, /Wo habt ihr den Schatten gesehen/, `single sentence ${how}: ${one}`);
  const shared = run("german", "Ich frage die Wirtin Greta, wo der Goblin gesehen wurde.", "Sera beugt sich vor. „Wo wurde er gesehen, Mutter? Der Goblin war gefährlich.“ Greta schweigt.", "Wo wurde er gesehen, Mutter? Der Goblin war gefährlich.", claim);
  assert.match(shared, /Der Goblin war gefährlich/, `shared word ${how}: ${shared}`);
  const polite = run("german", "Ich frage die Wirtin Greta, wo der Goblin gesehen wurde.", "Sera beugt sich vor. „Wo wurde der Goblin gesehen? Danke.“ Greta schweigt.", "Wo wurde der Goblin gesehen? Danke.", claim);
  assert.match(polite, /Danke\.“/, `closing ${how}: ${polite}`);
}
const companion = run("german", "Ich frage die Wirtin Greta, wo der Goblin gesehen wurde.", "Ogra nickt. „Wir werden sehen, was wir tun können. Ich gehe voran.“ Greta schweigt.", "Wir werden sehen, was wir tun können. Ich gehe voran.", false);
assert.match(companion, /werden sehen/, `companion: ${companion}`);
console.log("ok: invented sentences cut in de/es/fr, controls kept");
