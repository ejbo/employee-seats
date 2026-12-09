import "server-only";
import { prisma } from "@/lib/db";
import type { Locale } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import {
  demoEmployeeSearchKeys,
  demoOfficeSearchTerms,
  localizeDemoDepartment,
  localizeDemoEmployeeName,
  localizeDemoOffice,
} from "@/lib/demo/i18n";
import { normalizeSeatCode } from "@/lib/employee-key";

export interface SearchPerson {
  id: string;
  name: string;
  employeeNo: string;
  department: { name: string; color: string } | null;
  seat: { code: string; floorId: string; floorName: string; officeId: string; officeName: string } | null;
}
export interface SearchSeat {
  id: string;
  code: string;
  floorId: string;
  floorName: string;
  officeId: string;
  officeName: string;
  occupant: string | null;
}
export interface SearchOffice {
  id: string;
  name: string;
  city: string;
  region: string;
}

export async function globalSearch(qRaw: string, limit = 8, localeArg?: Locale): Promise<{ people: SearchPerson[]; seats: SearchSeat[]; offices: SearchOffice[] }> {
  const q = qRaw.trim();
  if (!q) return { people: [], seats: [], offices: [] };
  const locale = localeArg ?? (await getLocale());
  const term = q.replace(/\s+/g, "");
  const digits = term.replace(/\D+/g, "");
  const code = normalizeSeatCode(term);
  const demoEmpKeys = demoEmployeeSearchKeys(q);
  const demoOfficeTerms = demoOfficeSearchTerms(q);

  const [people, seats, offices] = await Promise.all([
    prisma.employee.findMany({
      where: {
        isActive: true,
        OR: [
          { name: { contains: term, mode: "insensitive" } },
          { employeeNo: { contains: term, mode: "insensitive" } },
          ...(digits.length >= 3 ? [{ employeeKey: { contains: digits } }] : []),
          ...(demoEmpKeys.length ? [{ employeeKey: { in: demoEmpKeys } }] : []),
        ],
      },
      take: limit,
      orderBy: [{ name: "asc" }],
      select: {
        id: true,
        name: true,
        employeeNo: true,
        employeeKey: true,
        email: true,
        department: { select: { name: true, color: true } },
        seat: { select: { code: true, floor: { select: { id: true, name: true, office: { select: { id: true, name: true, description: true } } } } } },
      },
    }),
    code.length >= 2
      ? prisma.seat.findMany({
          where: { code: { contains: code, mode: "insensitive" } },
          take: limit,
          orderBy: [{ code: "asc" }],
          select: {
            id: true,
            code: true,
            employee: { select: { name: true, employeeKey: true, email: true } },
            floor: { select: { id: true, name: true, office: { select: { id: true, name: true, description: true } } } },
          },
        })
      : Promise.resolve([]),
    prisma.office.findMany({
      where: {
        OR: [
          { name: { contains: term, mode: "insensitive" } },
          { city: { contains: term, mode: "insensitive" } },
          { region: { contains: term, mode: "insensitive" } },
          ...demoOfficeTerms.flatMap((t) => [
            { name: { contains: t } },
            { city: { contains: t } },
            { region: { contains: t } },
          ]),
        ],
      },
      take: 5,
      select: { id: true, name: true, city: true, region: true, description: true },
    }),
  ]);

  return {
    people: people.map((p) => {
      const office = p.seat ? localizeDemoOffice(p.seat.floor.office, locale) : null;
      return {
        id: p.id,
        name: localizeDemoEmployeeName(p, locale),
        employeeNo: p.employeeNo,
        department: p.department ? localizeDemoDepartment(p.department, locale) : null,
        seat: p.seat && office
          ? { code: p.seat.code, floorId: p.seat.floor.id, floorName: p.seat.floor.name, officeId: office.id, officeName: office.name }
          : null,
      };
    }),
    seats: seats.map((s) => {
      const office = localizeDemoOffice(s.floor.office, locale);
      return {
        id: s.id,
        code: s.code,
        floorId: s.floor.id,
        floorName: s.floor.name,
        officeId: office.id,
        officeName: office.name,
        occupant: s.employee ? localizeDemoEmployeeName(s.employee, locale) : null,
      };
    }),
    offices: offices.map((o) => {
      const loc = localizeDemoOffice(o, locale);
      return { id: loc.id, name: loc.name, city: loc.city, region: loc.region };
    }),
  };
}
