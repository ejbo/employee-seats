import { NextResponse } from "next/server";
import { z } from "zod";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { changeOwnPassword } from "@/lib/auth/accounts";

export async function PUT(req: Request) {
  try {
    const gate = await gateApi({ guest: "deny" });
    if (!gate.ok) return gate.response;
    const body = await parseBody(req, z.object({ currentPassword: z.string().max(256), newPassword: z.string().max(256) }));
    await changeOwnPassword(gate.actor, body.currentPassword, body.newPassword);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
