// The pure half of the per-turn readers' model call (reader-call.ts): what
// the call goes out with, where its answer is looked for, and when it is
// worth asking once more. The readers are the claims read, the hand-off
// read, the parting read, the NPC state guard and the read of a player's
// words: each answers one small JSON object and fails open, so a reply with
// no answer in it used to cost the table the check it was read for (audit
// 2026-12-06, D1 and D9).

// ---- what a reader is sent ----
//
// The readers of a turn go to one slot of a local server, one after another,
// and each had instructions of its own ahead of the passage they all read. A
// local server keeps a prompt only as far as it matches the last one, and a
// hybrid model's only up to where a message starts, so every read was read
// whole: 3,053 tokens for the claims, 3,548 for the hand-offs, with none
// reused (a live table on the default model, 2026-12-24; median 15 to 17
// seconds of readers a turn). To such a server every reader is therefore sent
// three messages: the claims reader's standing instructions, which are the
// same on every read of every turn; the passage alone, the same for every
// reader of it; and last what this reader is asked. All of them take the
// first, the small ones too: one read with a short prompt of its own in
// between threw the long one out for the next. Riding instructions that are
// not theirs is what the hand-off read always did (item-read-logic.ts).
//
// Every other backend is sent what it was (`own`): a hosted one bills the
// instructions a small read does not need, and an agent program starts anew
// for each call.

// The line that sets the standing instructions aside for a reader they are
// not about.
export const OTHER_JOB =
  "This message is a different job from the one described above. The claim kinds and the rules above do not apply to it: follow only what this message says.";

export type ReaderHeading = "Narration" | "Player's words" | "The players' words" | "Recent play";

export type ReaderMessage = { role: "system" | "user"; content: string };

export type ReaderAsk = {
  // The messages for a backend that keeps no prompt between calls.
  own: ReaderMessage[];
  // What is read, and under which heading.
  heading: ReaderHeading;
  passage: string;
  // What is asked of it, without the passage.
  question: string;
};

// The passage as every reader of it is sent it. Trimmed, since one reader
// takes a reply as it came and the next as the turn kept it.
function passageMessage(heading: ReaderHeading, passage: string): string {
  return `${heading}:\n<<<\n${passage.trim()}\n>>>`;
}

export function readerMessages(standing: string | null, ask: ReaderAsk): ReaderMessage[] {
  if (standing === null) {
    return ask.own;
  }
  return [
    { role: "system", content: standing },
    { role: "user", content: passageMessage(ask.heading, ask.passage) },
    { role: "user", content: `${ask.question.trimEnd()}\n\n${ask.heading}: the passage under that heading in the message before this one.` },
  ];
}

// The most a reader's reply may run to. The largest answer any of them owes
// is the claims reader's: its schema's 40 claims (claims-logic.ts
// replySchema), about 1,600 tokens when each is a speaker line quoting a
// sentence, after up to 1,024 tokens of reasoning (the budget the app's own
// llama-server preset gives a model that thinks at any effort). The
// backend's own cap is 16,384, which a reader that ran away wrote in full,
// unstreamed, while the turn waited on it.
export const READER_REPLY_TOKENS = 3_000;

// What every reader call is sent with. No timeout of its own: the
// transport's applies, as it does to a story call, where the readers used to
// ask for the eight minutes a chapter summary may take
// (model-client.ts arcTextTimeoutMs).
export function readerCallOptions(meta: { task: string; turnId?: string }) {
  return { meta, thinking: false, temperature: 0, maxOutputTokens: READER_REPLY_TOKENS } as const;
}

// The text a reader's answer is in, or null when the reply holds none: the
// reply itself, or with nothing in the reply the reasoning beside it.
// llama-server files a gpt-oss answer written in the analysis channel under
// reasoning_content and leaves content empty.
export function readerAnswer(
  message: { content?: unknown; reasoning_content?: unknown } | undefined,
  readable: (text: string) => boolean,
): string | null {
  const content = String(message?.content ?? "");
  if (readable(content)) {
    return content;
  }
  const thought = message?.reasoning_content;
  return !content.trim() && typeof thought === "string" && readable(thought) ? thought : null;
}

// Whether a reply with no answer in it is asked for once more. Not one cut
// at its cap, which the same ask would cut again, and not an agent
// program's: no template parser sits between it and the server, so its
// reply is its answer (model.ts requestDmMessage), and a second ask is a
// second program run.
export function worthAskingAgain(finishReason: string | undefined, agentProgram: boolean): boolean {
  return finishReason !== "length" && !agentProgram;
}
