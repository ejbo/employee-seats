import { describe, expect, it } from "vitest";
import { buildDemoDataset, DEMO_DEPARTMENTS, DEMO_OFFICES } from "@/lib/demo";
import {
  canonicalDemoDepartmentName,
  canonicalizeDemoDecor,
  canonicalizeDemoImportRows,
  canonicalizeDemoLayoutBody,
  canonicalizeDemoOfficePatch,
  DEMO_ADDRESSES,
  DEMO_CITIES,
  DEMO_DEPARTMENT_NAMES,
  DEMO_FURNITURE_NAMES,
  DEMO_OFFICE_NAMES,
  DEMO_REGIONS,
  DEMO_ROOM_NAMES,
  DEMO_SEAT_NOTES,
  DEMO_TEAMS,
  DEMO_TITLES,
  DEMO_ZONE_NAMES,
  demoEmployeeSearchKeys,
  demoOfficeDescription,
  demoOfficeSearchTerms,
  localizeDemoDecor,
  localizeDemoDepartment,
  localizeDemoDepartmentName,
  localizeDemoEmployee,
  localizeDemoOffice,
  localizeDemoSeatNote,
  localizeDemoZoneName,
} from "@/lib/demo/i18n";
import { DEMO_OFFICE_MARKER } from "@/lib/demo/marker";
import { validateFloor } from "@/lib/demo/validate";

const HAN = /\p{Script=Han}/u;

describe("demo bilingual localization (zh / en)", () => {
  it("keeps every bi-directional dictionary 1-to-1 with no duplicate English labels", () => {
    const maps = [
      DEMO_REGIONS,
      DEMO_CITIES,
      DEMO_OFFICE_NAMES,
      DEMO_ADDRESSES,
      DEMO_DEPARTMENT_NAMES,
      DEMO_ZONE_NAMES,
      DEMO_ROOM_NAMES,
      DEMO_FURNITURE_NAMES,
      DEMO_SEAT_NOTES,
      DEMO_TEAMS,
      DEMO_TITLES,
    ];
    for (const m of maps) {
      expect(Object.keys(m.enToZh).length).toBe(Object.keys(m.zhToEn).length);
      for (const en of Object.values(m.zhToEn)) {
        expect(HAN.test(en), `English translation still contains Han characters: ${en}`).toBe(false);
      }
    }
  });

  it("translates every sample office, room, furniture label, zone, seat note, department and employee to English with zero leftover CJK", () => {
    const dataset = buildDemoDataset();
    expect(HAN.test(demoOfficeDescription(DEMO_OFFICE_MARKER, "en"))).toBe(false);
    expect(demoOfficeDescription(DEMO_OFFICE_MARKER, "zh")).toBe(DEMO_OFFICE_MARKER);

    for (const o of DEMO_OFFICES) {
      const enOffice = localizeDemoOffice({ ...o, description: DEMO_OFFICE_MARKER }, "en");
      expect(HAN.test(enOffice.region), enOffice.region).toBe(false);
      expect(HAN.test(enOffice.city), enOffice.city).toBe(false);
      expect(HAN.test(enOffice.name), enOffice.name).toBe(false);
      expect(HAN.test(enOffice.address), enOffice.address).toBe(false);
      expect(canonicalizeDemoOfficePatch({ region: enOffice.region, city: enOffice.city, name: enOffice.name, address: enOffice.address })).toEqual({
        region: o.region,
        city: o.city,
        name: o.name,
        address: o.address,
      });

      for (const fl of o.floors) {
        const enDecor = localizeDemoDecor(fl.decor, "en");
        for (const el of enDecor.elements) {
          if (el.kind === "room") expect(HAN.test(el.name), `${fl.key} room: ${el.name}`).toBe(false);
          if (el.kind === "furniture" && el.name) expect(HAN.test(el.name), `${fl.key} furniture: ${el.name}`).toBe(false);
          if (el.kind === "label") expect(HAN.test(el.text), `${fl.key} label: ${el.text}`).toBe(false);
        }
        expect(canonicalizeDemoDecor(enDecor)).toEqual(fl.decor);

        const enZones = fl.zones.map((z) => ({
          ...z,
          name: localizeDemoZoneName(z.name, "en"),
          department: localizeDemoDepartmentName(z.department, "en"),
        }));
        for (const z of enZones) {
          expect(HAN.test(z.name), `${fl.key} zone: ${z.name}`).toBe(false);
          expect(HAN.test(z.department), `${fl.key} zone dept: ${z.department}`).toBe(false);
        }

        const enSeats = fl.seats.map((s) => ({ ...s, note: localizeDemoSeatNote(s.note, "en") }));
        for (const s of enSeats) {
          expect(HAN.test(s.note), `${fl.key} seat note: ${s.note}`).toBe(false);
          if (s.title) expect(HAN.test(DEMO_TITLES.zhToEn[s.title] ?? s.title), `${fl.key} seat title: ${s.title}`).toBe(false);
        }

        // English-localized floor also passes every layout / zone-label-overlap invariant
        expect(validateFloor({ ...fl, decor: enDecor, zones: enZones, seats: enSeats })).toEqual([]);
      }
    }

    for (const d of DEMO_DEPARTMENTS) {
      const enDept = localizeDemoDepartment(d, "en");
      expect(HAN.test(enDept.name), enDept.name).toBe(false);
      expect(canonicalDemoDepartmentName(enDept.name)).toBe(d.name);
      for (const team of d.teams) expect(HAN.test(DEMO_TEAMS.zhToEn[team] ?? team), `team: ${team}`).toBe(false);
      for (const title of d.titles) expect(HAN.test(DEMO_TITLES.zhToEn[title] ?? title), `title: ${title}`).toBe(false);
    }

    for (const emp of dataset.employees) {
      const enEmp = localizeDemoEmployee(emp, "en");
      expect(HAN.test(enEmp.name), `emp name: ${enEmp.name}`).toBe(false);
      expect(HAN.test(enEmp.team), `emp team: ${enEmp.team}`).toBe(false);
      expect(HAN.test(enEmp.title), `emp title: ${enEmp.title}`).toBe(false);
      expect(localizeDemoEmployee(enEmp, "zh").name).toBe(emp.name);
    }
  });

  it("never alters user-created offices, custom room edits or real employees", () => {
    const realOffice = { region: "华东", city: "上海", name: "总部大厦", address: "自建地址", description: "真实办公室" };
    expect(localizeDemoOffice(realOffice, "en")).toEqual(realOffice);

    const realEmp = { employeeNo: "9100001", employeeKey: "9100001", email: "user@company.com", name: "张三", team: "基础架构组", title: "软件工程师" };
    expect(localizeDemoEmployee(realEmp, "en")).toEqual(realEmp);

    const saved = canonicalizeDemoLayoutBody({
      baseVersion: 1,
      ops: [
        { type: "zone.upsert", zone: { id: "z1", name: "Platform R&D", departmentId: null, color: null, geometry: { type: "rect", x: 0, y: 0, w: 100, h: 100 }, sortOrder: 0 } },
        { type: "zone.upsert", zone: { id: "z2", name: "Custom Squad", departmentId: null, color: null, geometry: { type: "rect", x: 0, y: 0, w: 100, h: 100 }, sortOrder: 1 } },
      ],
    });
    expect(saved.ops[0]).toMatchObject({ type: "zone.upsert", zone: { name: "平台研发部" } });
    expect(saved.ops[1]).toMatchObject({ type: "zone.upsert", zone: { name: "Custom Squad" } });
  });

  it("resolves English search queries and roster import rows back to sample offices and employees", () => {
    expect(demoOfficeSearchTerms("hq")).toContain("总部大厦");
    expect(demoOfficeSearchTerms("Shanghai")).toContain("上海");
    const first = buildDemoDataset().employees[0];
    const firstEn = localizeDemoEmployee(first, "en");
    expect(demoEmployeeSearchKeys(firstEn.name)).toContain(first.employeeKey);

    const rows = canonicalizeDemoImportRows([
      {
        rowNo: 2,
        seatCode: "A01",
        employeeNo: first.employeeNo,
        name: firstEn.name,
        department: firstEn.department ? localizeDemoDepartmentName(first.department, "en") : "",
        team: firstEn.team,
        title: firstEn.title,
        email: first.email,
        phone: "",
        note: "Hot desk",
        floor: "2F",
        status: "",
      },
    ]);
    expect(rows[0]).toMatchObject({
      name: first.name,
      department: first.department,
      team: first.team,
      title: first.title,
      note: "共享工位",
    });
  });
});
