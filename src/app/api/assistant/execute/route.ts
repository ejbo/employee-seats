import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { executeProposal } from "@/lib/assistant/service";
import { translatorForHeaders } from "@/i18n/for-locale";
export const maxDuration = 120;
export async function POST(req: Request) {
  try {
    const gate = await gateApi({ ai: true });
    if (!gate.ok) return gate.response;
    const { token } = await parseBody(req, z.object({ token: z.string().min(1).max(8_000_000), confirm: z.literal(true) }));
    return Response.json(await executeProposal(gate.actor, token, translatorForHeaders(req.headers)));
  } catch (e) { return apiError(e); }
}
