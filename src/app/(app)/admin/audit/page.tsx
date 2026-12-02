import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guards";
import { listOfficesWithStats } from "@/lib/offices/queries";
import { AuditTable } from "@/components/admin/audit-table";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("admin.audit");
  return { title: t("title") };
}

export default async function AdminAuditPage() {
  await requireRole("ADMIN", "/admin/audit");
  const offices = await listOfficesWithStats();
  const t = await getT("admin.audit");
  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-8">
      <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      <AuditTable offices={offices.map((o) => ({ id: o.id, name: o.name }))} />
    </div>
  );
}
