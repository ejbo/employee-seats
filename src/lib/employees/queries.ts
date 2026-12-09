import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { Locale } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { demoEmployeeSearchKeys, localizeDemoDepartment, localizeDemoEmployee, localizeDemoOffice } from "@/lib/demo/i18n";
import { canonicalAccountText } from "@/lib/employee-key";
import type { EmployeeQuery } from "./schema";

export const employeeListSelect = {
  id: true,
  employeeNo: true,
  employeeKey: true,
  name: true,
  team: true,
  title: true,
  email: true,
  phone: true,
  note: true,
  isActive: true,
  leftAt: true,
  userId: true,
  updatedAt: true,
  department: { select: { id: true, name: true, color: true } },
  seat: {
    select: {
      id: true,
      code: true,
      floor: { select: { id: true, name: true, office: { select: { id: true, name: true, city: true, description: true } } } },
    },
  },
} satisfies Prisma.EmployeeSelect;

export type EmployeeListItem = Prisma.EmployeeGetPayload<{ select: typeof employeeListSelect }>;

export async function searchEmployees(q: EmployeeQuery, localeArg?: Locale) {
  const locale = localeArg ?? (await getLocale());
  const where: Prisma.EmployeeWhereInput = {};
  if (q.active !== "all") where.isActive = q.active !== "0";
  if (q.departmentId) where.departmentId = q.departmentId;
  if (q.unassigned === "1") where.seat = null;
  if (q.officeId) {
    // 该办公室的落座员工，或（未落座筛选下）任意未落座员工
    where.seat = q.unassigned === "1" ? null : { officeId: q.officeId };
  }
  if (q.q) {
    const term = q.q.replace(/\s+/g, "");
    const key = canonicalAccountText(term);
    const demoKeys = demoEmployeeSearchKeys(q.q);
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { employeeNo: { contains: term, mode: "insensitive" } },
      ...(key ? [{ employeeKey: { contains: key } }] : []),
      ...(demoKeys.length ? [{ employeeKey: { in: demoKeys } }] : []),
      { email: { contains: term, mode: "insensitive" } },
    ];
  }
  const [total, rawItems] = await Promise.all([
    prisma.employee.count({ where }),
    prisma.employee.findMany({
      where,
      select: employeeListSelect,
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  const items: EmployeeListItem[] = rawItems.map((item) => {
    const emp = localizeDemoEmployee(item, locale);
    return {
      ...emp,
      department: emp.department ? localizeDemoDepartment(emp.department, locale) : null,
      seat: emp.seat
        ? {
            ...emp.seat,
            floor: {
              ...emp.seat.floor,
              office: localizeDemoOffice(emp.seat.floor.office, locale),
            },
          }
        : null,
    };
  });
  return { items, total, page: q.page, pageSize: q.pageSize };
}
