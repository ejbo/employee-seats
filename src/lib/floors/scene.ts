import "server-only";
import { prisma } from "@/lib/db";
import type { Locale } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import {
  localizeDemoDecor,
  localizeDemoDepartment,
  localizeDemoEmployee,
  localizeDemoOffice,
  localizeDemoSeatNote,
  localizeDemoZoneName,
} from "@/lib/demo/i18n";
import { isDemoOfficeDescription } from "@/lib/demo/marker";
import { parseDecor, zoneGeometrySchema } from "@/lib/map/schema";
import type { EmployeeSummary, FloorScene, ObjectTypeSummary, SeatEl, ZoneEl } from "@/lib/map/types";

export interface FloorPageData {
  scene: FloorScene;
  office: { id: string; name: string; region: string; city: string };
  /** 同办公室的其他楼层（用于切换） */
  floors: { id: string; name: string }[];
  /** 本办公室未落座的在职员工（分配模式用） */
  unassigned: EmployeeSummary[];
}

const employeeSelect = {
  id: true,
  employeeNo: true,
  employeeKey: true,
  email: true,
  name: true,
  departmentId: true,
  team: true,
  title: true,
  isActive: true,
} as const;

function toEmployeeSummary(
  e: {
    id: string;
    employeeNo: string;
    employeeKey: string;
    email: string;
    name: string;
    departmentId: string | null;
    team: string;
    title: string;
    isActive: boolean;
  },
  locale: Locale,
): EmployeeSummary {
  const loc = localizeDemoEmployee(e, locale);
  return {
    id: loc.id,
    employeeNo: loc.employeeNo,
    name: loc.name,
    departmentId: loc.departmentId,
    team: loc.team,
    title: loc.title,
    isActive: loc.isActive,
  };
}

export async function loadFloorPageData(floorId: string, localeArg?: Locale): Promise<FloorPageData | null> {
  const [locale, floor] = await Promise.all([
    localeArg ?? getLocale(),
    prisma.floor.findUnique({
      where: { id: floorId },
      include: {
        office: {
          select: {
            id: true,
            name: true,
            region: true,
            city: true,
            description: true,
            floors: { select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
          },
        },
        zones: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
        seats: { include: { employee: { select: employeeSelect } }, orderBy: { code: "asc" } },
      },
    }),
  ]);
  if (!floor) return null;
  const isDemo = isDemoOfficeDescription(floor.office.description);

  const [departments, unassignedRaw, objectTypeRows] = await Promise.all([
    prisma.department.findMany({ select: { id: true, name: true, color: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.employee.findMany({
      where: { isActive: true, seat: null },
      select: employeeSelect,
      orderBy: [{ name: "asc" }],
      take: 2000,
    }),
    prisma.objectType.findMany({ where: { isActive: true }, select: { id: true, name: true, category: true, w: true, d: true, h: true, spec: true } }),
  ]);
  const objectTypes: Record<string, ObjectTypeSummary> = {};
  for (const t of objectTypeRows) objectTypes[t.id] = { id: t.id, name: t.name, category: t.category, w: t.w, d: t.d, h: t.h, spec: t.spec as unknown as ObjectTypeSummary["spec"] };

  const employees: Record<string, EmployeeSummary> = {};
  const seats: SeatEl[] = floor.seats.map((s) => {
    if (s.employee) employees[s.employee.id] = toEmployeeSummary(s.employee, locale);
    return {
      kind: "seat",
      id: s.id,
      code: s.code,
      x: s.x,
      y: s.y,
      w: s.w,
      h: s.h,
      rotation: s.rotation,
      zoneId: s.zoneId,
      status: s.status,
      note: isDemo || s.id.startsWith("demo-") ? localizeDemoSeatNote(s.note, locale) : s.note,
      employeeId: s.employeeId,
      style: (["desk-basic", "desk-l", "desk-l-left", "bench"].includes(s.style) ? s.style : "desk-basic") as SeatEl["style"],
    };
  });
  const zones: ZoneEl[] = [];
  for (const z of floor.zones) {
    const g = zoneGeometrySchema.safeParse(z.geometry);
    if (!g.success) continue;
    const zName = isDemo || z.id.startsWith("demo-") ? localizeDemoZoneName(z.name, locale) : z.name;
    zones.push({ kind: "zone", id: z.id, name: zName, departmentId: z.departmentId, color: z.color, geometry: g.data, sortOrder: z.sortOrder });
  }
  const rawDecor = parseDecor(floor.decor);
  const decor = isDemo ? localizeDemoDecor(rawDecor, locale) : rawDecor;
  const localizedOffice = localizeDemoOffice(floor.office, locale);

  return {
    scene: {
      floor: {
        id: floor.id,
        officeId: floor.officeId,
        name: floor.name,
        width: floor.width,
        height: floor.height,
        gridSize: floor.gridSize,
        backgroundKey: floor.backgroundKey,
        version: floor.version,
      },
      seats,
      zones,
      decor,
      objectTypes,
      employees,
      departments: Object.fromEntries(departments.map((d) => [d.id, localizeDemoDepartment(d, locale)])),
    },
    office: { id: localizedOffice.id, name: localizedOffice.name, region: localizedOffice.region, city: localizedOffice.city },
    floors: floor.office.floors,
    unassigned: unassignedRaw.map((e) => toEmployeeSummary(e, locale)),
  };
}
