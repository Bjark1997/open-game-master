// Out of a fight, a party member dying at 0 HP with an AI companion at hand
// (bench r64, turns 55-65: Bjark lay dying, and the narrator, told only that
// the player talked, had the companion Kael ask the unconscious hero for nine
// turns whether to stabilize him; nobody did, and with no game time passing
// no death save rolled). The narrator is told it plainly, in place of the
// talk-turn note: the companion tends them now, by the tools. SRD 5.1: the
// unconscious "can't move or speak", so a dying hero's player is not heard
// in the story. Pure.
//
// Review of 6963ae6f1: a turn whose players only talked keeps what the
// talk-turn note said of their characters (they do nothing their player did
// not write), else the narrator had the awake hero kneel and bandage; and a
// turn whose player declared a deed for the dying one gets no cue at all
// (dying-cue.ts), so the companion never tends them before or over it.
export type DyingPerson = { name: string; hero: boolean };
export type Helper = { name: string; id: string };

const both = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

export function dyingCue(dying: readonly DyingPerson[], helpers: readonly Helper[], options: { talkers?: readonly string[]; acted?: boolean } = {}): string {
  if (!dying.length || !helpers.length) {
    return "";
  }
  const many = dying.length > 1;
  const who = both(dying.map((person) => person.name));
  const heroes = dying.filter((person) => person.hero).map((person) => person.name);
  const unheard = heroes.length
    ? ` ${both(heroes)}'s player${heroes.length > 1 ? "s'" : "'s"} words are not said aloud in the story.`
    : "";
  const tender = helpers.length > 1 ? "one of them" : helpers[0].name;
  const ids = helpers.map((helper) => (helpers.length > 1 ? `${helper.name}: ${helper.id}` : helper.id)).join(", ");
  const talkers = options.talkers ?? [];
  const onlySay = talkers.length
    ? ` ${both(talkers)} only ${talkers.length > 1 ? "say" : "says"} what their player wrote; no player's character acts unless its player wrote it.`
    : "";
  const unless = options.acted ? ", unless a player's character tends them this turn" : "";
  return `[This turn] ${who} ${many ? "are" : "is"} at 0 HP, unconscious and dying: they cannot move or speak, and their death saves roll as game time passes.${unheard} ${both(helpers.map((helper) => helper.name))} (yours to play) ${helpers.length > 1 ? "are" : "is"} at hand: before anything else${unless}, have ${tender} tend ${who} now with stabilize (healerId ${ids}), which rolls the DC 10 Medicine check or spends a healer's kit, or heal them, and narrate from the result. Never ask the dying whether to.${onlySay}`;
}
