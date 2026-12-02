import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { listOfficesWithStats } from "@/lib/offices/queries";
import { OfficeAdminTable } from "@/components/admin/office-admin-table";
import { OfficeFormDialog } from "@/components/offices/office-form-dialog";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("admin.offices");
  return { title: t("title") };
}

export default async function AdminOfficesPage() {
  const actor = await requireRole("ADMIN", "/admin/offices");
  const offices = await listOfficesWithStats();
  // 演示访客只能编辑 / 删除自己建的办公室
  const own = actor.guest
    ? new Set((await prisma.office.findMany({ where: { createdById: actor.id }, select: { id: true } })).map((o) => o.id))
    : null;
  const locked = own ? offices.filter((o) => !own.has(o.id)).map((o) => o.id) : [];
  const t = await getT("admin.offices");
  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("count", { count: offices.length })}</p>
        </div>
        <OfficeFormDialog mode="create" />
      </div>
      <OfficeAdminTable offices={offices} locked={locked} />
    </div>
  );
}
