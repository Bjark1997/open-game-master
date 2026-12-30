// Out of a fight, a party member dying at 0 HP with an AI companion at hand
// (bench r64, turns 55-65: Bjark lay dying, and the narrator, told only that
// the player talked, had the companion Kael ask the unconscious hero for nine
// turns whether to stabilize him; nobody did, and with no game time passing
// no death save rolled). The narrator is told it plainly, in place of the
// talk-turn note: the companion tends them now, by the tools. SRD 5.1: the
// unconscious "can't move or speak", so the dying hero's player is not heard
// in the story. Pure.
const both = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

export function dyingCue(dying: readonly string[], helpers: readonly string[]): string {
  if (!dying.length || !helpers.length) {
    return "";
  }
  const many = dying.length > 1;
  const who = both(dying);
  const tender = helpers.length > 1 ? "one of them" : helpers[0];
  return `[This turn] ${who} ${many ? "are" : "is"} at 0 HP, unconscious and dying: they cannot move or speak, so their player's words are not said aloud in the story, and their death saves roll as game time passes. ${both(helpers)} (yours to play) ${helpers.length > 1 ? "are" : "is"} at hand: before anything else, have ${tender} tend ${who} now with stabilize (healerId ${helpers.length > 1 ? "the tender's" : `${helpers[0]}'s`}), which rolls the DC 10 Medicine check or spends a healer's kit, or heal them, and narrate from the result. Never ask the dying whether to.`;
}
