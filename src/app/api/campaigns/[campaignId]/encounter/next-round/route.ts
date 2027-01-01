import { isErrorResponse, requireMember, steersStory } from "@/lib/campaign-api";
import { releaseFightWait } from "@/lib/dm/encounter-tools";
import { refuseDuringBreak } from "@/lib/dm/table-break";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// "Next round": while every hero a person plays is down and the fight waits
// for the table (src/lib/dm/fight-wait.ts), a player in the fight or the
// party lead lets it go one more round. The GM is woken once.
export async function POST(request: Request, { params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  const context = await requireMember(campaignId, request);
  if (isErrorResponse(context)) {
    return context;
  }
  const paused = refuseDuringBreak(campaignId, undefined, request);
  if (paused) {
    return paused;
  }
  const refused = releaseFightWait(campaignId, context.user.id, steersStory(context));
  if (refused) {
    return Response.json({ error: refused }, { status: 409 });
  }
  return Response.json({ ok: true });
}
