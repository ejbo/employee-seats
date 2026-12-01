import { gateApi } from "@/lib/auth/guards";
import { apiError } from "@/lib/api";
import { runAssistantTool } from "@/lib/assistant/service";
export async function GET() {
  try {
    const gate = await gateApi({ guest: "deny", read: true });
    if (!gate.ok) return gate.response;
    return Response.json(await runAssistantTool(gate.actor, "list_offices", {}));
  } catch (e) {
    return apiError(e);
  }
}
