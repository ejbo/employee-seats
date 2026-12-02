import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { gateApi } from "@/lib/auth/guards";
import { apiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { demoOfficeCount, loadDemo, removeDemo } from "@/lib/demo/writer";

/** 示例办公室是否已加载（超级管理员）。 */
export async function GET() {
  try {
    const gate = await gateApi({ role: "SUPER_ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    return NextResponse.json({ offices: await demoOfficeCount(prisma) });
  } catch (e) {
    return apiError(e);
  }
}

/** 加载（或重置）示例办公室：只动带示例标记的数据，见 src/lib/demo/marker.ts。 */
export async function POST() {
  try {
    const gate = await gateApi({ role: "SUPER_ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const result = await loadDemo(prisma);
    await writeAudit(prisma, gate.actor, {
      action: "demo.load",
      targetType: "demo",
      after: result,
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      summary: `加载示例数据：${result.offices} 个办公室、${result.floors} 个楼层、${result.seats} 个座位、${result.employees} 名员工`,
    });
    return NextResponse.json(result);
  } catch (e) {
    return apiError(e);
  }
}

/** 移除全部示例数据（示例办公室及其楼层 / 座位、示例员工、空出来的示例部门）。 */
export async function DELETE() {
  try {
    const gate = await gateApi({ role: "SUPER_ADMIN", guest: "deny" });
    if (!gate.ok) return gate.response;
    const result = await removeDemo(prisma);
    await writeAudit(prisma, gate.actor, {
      action: "demo.remove",
      targetType: "demo",
      before: result,
      // i18n-exempt: audit summary, stored in the log as written (CLAUDE.md › i18n)
      summary: `移除示例数据：${result.offices} 个办公室、${result.employees} 名员工、${result.departments} 个部门`,
    });
    return NextResponse.json(result);
  } catch (e) {
    return apiError(e);
  }
}
