import { NextResponse } from "next/server";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { accountPatchSchema, updateUser } from "@/lib/auth/accounts";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const gate = await gateApi({ role: "ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const patch = await parseBody(req, accountPatchSchema);
    const user = await updateUser(gate.actor, id, patch);
    return NextResponse.json({ user: { id: user.id, isActive: user.isActive } });
  } catch (e) {
    return apiError(e);
  }
}
