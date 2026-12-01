import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { resetPassword } from "@/lib/auth/accounts";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const gate = await gateApi({ role: "ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const { password } = await parseBody(req, z.object({ password: z.string().max(256) }));
    await resetPassword(gate.actor, id, password);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
