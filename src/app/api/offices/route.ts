import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { gateApi } from "@/lib/auth/guards";
import { apiError, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { listOfficesWithStats } from "@/lib/offices/queries";
import { officeInputSchema } from "@/lib/offices/schema";
import { assertGuestOfficeQuota } from "@/lib/demo/guest";

export async function GET() {
  try {
    const gate = await gateApi({ read: true });
    if (!gate.ok) return gate.response;
    const offices = await listOfficesWithStats();
    return NextResponse.json({ offices });
  } catch (e) {
    return apiError(e);
  }
}

export async function POST(req: Request) {
  try {
    const gate = await gateApi({ role: "ADMIN" });
    if (!gate.ok) return gate.response;
    const input = await parseBody(req, officeInputSchema);
    if (gate.actor.guest) await assertGuestOfficeQuota(gate.actor.id);
    const office = await prisma.office.create({ data: { ...input, createdById: gate.actor.id } });
    await writeAudit(prisma, gate.actor, {
      action: "office.create",
      targetType: "office",
      targetId: office.id,
      officeId: office.id,
      after: input,
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      summary: `新建办公室 ${[input.region, input.city, input.name].filter(Boolean).join(" / ")}`,
    });
    return NextResponse.json({ office }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
