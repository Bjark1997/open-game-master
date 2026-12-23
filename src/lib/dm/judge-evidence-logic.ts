// A judge's YES is only believed with evidence (play test r34: the beat
// judge ticked the act's only beat as soon as the message floor passed, the
// arc was then exhausted and the chapter closed and paid its XP on a shop
// line, a look and a loot line). The judge must hand back the sentence of
// the recent narration that shows the step done; the sentence has to occur
// verbatim (whitespace squashed) in a message it was shown, else the answer
// is a NO. No word lists: the check is a substring test, so it is the same
// in every language.

const MIN_QUOTE = 8;

export function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// Whether `quote` occurs verbatim in one of the narration messages.
export function quoteOccursIn(quote: unknown, narration: readonly string[]): boolean {
  if (typeof quote !== "string") {
    return false;
  }
  const wanted = squash(quote);
  if (wanted.length < MIN_QUOTE) {
    return false;
  }
  return narration.some((text) => squash(text).includes(wanted));
}

const QUOTE_EDGE = /^[\s:,.\-\u2013\u2014"'`\u201C\u201D\u201E\u201A\u2018\u2019\u00AB\u00BB\u2039\u203A]+|[\s"'`\u201C\u201D\u201E\u201A\u2018\u2019\u00AB\u00BB\u2039\u203A]+$/g;

function jsonObject(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// The beat judge's answer: {"done": true, "quote": "..."} or, from a model
// that keeps the old shape, `YES: "quote"`, or NO. Returns the verified
// quote on a believed YES, else null.
export function verifiedBeatQuote(raw: string, narration: readonly string[]): string | null {
  const text = raw.replace(/`{3}[^\s`]*/g, "").trim();
  const object = jsonObject(text);
  if (object) {
    const done = object.done === true;
    return done && quoteOccursIn(object.quote, narration) ? squash(String(object.quote)) : null;
  }
  const at = text.toUpperCase().indexOf("YES");
  if (at < 0 || at > 3) {
    return null;
  }
  const quote = text.slice(at + 3).replace(QUOTE_EDGE, "");
  return quoteOccursIn(quote, narration) ? squash(quote) : null;
}

// The waypoint judge's answer: [{"step": 2, "quote": "..."}]. A step without
// a verifiable quote (a bare number included) is not ticked. Returns the
// zero-based positions in the list the judge was shown.
export function verifiedWaypointSteps(raw: string, count: number, narration: readonly string[]): number[] {
  const text = raw.replace(/`{3}[^\s`]*/g, "").trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end <= start) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const picked = new Set<number>();
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const { step, quote } = entry as { step?: unknown; quote?: unknown };
    const at = Number(step);
    if (Number.isInteger(at) && at >= 1 && at <= count && quoteOccursIn(quote, narration)) {
      picked.add(at - 1);
    }
  }
  return [...picked];
}
