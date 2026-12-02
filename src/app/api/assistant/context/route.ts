import { gateApi } from "@/lib/auth/guards";
import { apiError } from "@/lib/api";
import { runAssistantTool } from "@/lib/assistant/service";
import { translatorForHeaders } from "@/i18n/for-locale";
export async function GET(req: Request) {
  try {
    const gate = await gateApi({ read: true, ai: true });
    if (!gate.ok) return gate.response;
    return Response.json(await runAssistantTool(gate.actor, "list_offices", {}, req.signal, translatorForHeaders(req.headers)));
  } catch (e) {
    return apiError(e);
  }
}
