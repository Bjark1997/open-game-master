// The claims reader's calls (src/lib/dm/claims.ts) answered apart from a
// suite's scripted replies, so a fake model that counts a turn's calls never
// counts these, and a scripted reply is never spent on one.
export const READER_PROMPT_START = "You read one passage of a tabletop RPG game master's narration";

// A local server is sent every small read of a turn on the claims reader's
// instructions, with the passage in a message of its own and what is asked
// last, opening with this line (src/lib/dm/reader-call-logic.ts).
export const OTHER_JOB_START = "This message is a different job from the one described above.";

// What a read is asked, without the shared messages before it.
export function askedOf(body) {
  return String(body.messages?.at(-1)?.content ?? "");
}

// The instructions of a read that is no claims read, in either layout: its
// system prompt, or what follows the line that sets the shared one aside.
export function readerJob(body) {
  const asked = askedOf(body);
  return asked.startsWith(OTHER_JOB_START) ? asked.slice(asked.indexOf("\n\n") + 2) : String(body.messages?.[0]?.content ?? "");
}

// The read of a player's own words (src/lib/dm/player-word-read.ts), made at
// every turn's start since r62: a reader's call, never the narrator's. A mock
// narrator that counts or scripts its calls answers it apart, as it does the
// claims read.
export function isWordsRead(body) {
  return readerJob(body).startsWith("You read what a tabletop RPG player wrote");
}

export function isReaderRequest(body) {
  return readerJob(body).startsWith(READER_PROMPT_START);
}

// The read of an exchange for things and money changing hands
// (src/lib/dm/item-claims.ts readItemMoves): it rides the claims reader's
// system prompt, so it is a reader request too, and its message says which.
// A fake model that scripts the claims reader's answers tells the two apart
// with this, so neither read spends the other's.
export function isItemRead(body) {
  return isReaderRequest(body) && askedOf(body).startsWith("Ask: item\n");
}

// The second look at one gain or one payment the item read found
// (src/lib/dm/item-claims.ts standingClaims): it rides the same system
// prompt, and its message opens with its own job.
export function isItemLook(body) {
  const asked = askedOf(body);
  return isReaderRequest(body) && (asked.startsWith("Ask: taken\n") || asked.startsWith("Ask: paid\n"));
}

// One non-streamed reply to a second look: the hand-off stands unless the
// test says it does not.
export function answerItemLook(res, stands = true) {
  // Anything but true or false is sent as written: an answer that is neither.
  const answer = stands === true ? "yes" : stands === false ? "no" : String(stands);
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ has: answer, paid: answer }) } }] }));
}

// One non-streamed reply carrying `claims` (none by default).
export function answerReader(res, claims = []) {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ claims }) } }],
    }),
  );
}
