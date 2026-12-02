import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guards";
import { DepartmentManager } from "@/components/admin/department-manager";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("admin.departments");
  return { title: t("title") };
}

export default async function AdminDepartmentsPage() {
  await requireRole("ADMIN", "/admin/departments");
  const t = await getT("admin.departments");
  return (
    <div className="mx-auto max-w-4xl px-6 pb-24 pt-8">
      <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      <DepartmentManager />
    </div>
  );
}
