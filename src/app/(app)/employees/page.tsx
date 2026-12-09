import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { canManageEmployees, requireUser } from "@/lib/auth/guards";
import { EmployeeTable } from "@/components/employees/employee-table";
import { ImportRefresher } from "@/components/import/import-refresher";
import { localizeDemoDepartment } from "@/lib/demo/i18n";
import { getLocale, getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("employees");
  return { title: t("title") };
}

export default async function EmployeesPage() {
  const actor = await requireUser("/employees");
  const [canEdit, rawDepartments, locale, t] = await Promise.all([
    canManageEmployees(actor),
    prisma.department.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, color: true } }),
    getLocale(),
    getT("employees"),
  ]);
  const departments = rawDepartments.map((d) => localizeDemoDepartment(d, locale));
  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
        </div>
        {canEdit && <ImportRefresher />}
      </div>
      <EmployeeTable canEdit={canEdit} departments={departments} />
    </div>
  );
}
