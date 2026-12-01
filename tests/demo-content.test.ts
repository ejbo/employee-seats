import { describe, expect, it } from "vitest";
import { buildDemoDataset, DEMO_OFFICES } from "../src/lib/demo";
import { validateFloor, rectInsidePolygon } from "../src/lib/demo/validate";
import { DEMO_OFFICE_MARKER, isDemoEmail, isDemoEmployee, isDemoOfficeDescription } from "../src/lib/demo/marker";
import { floorDecorSchema, seatInputSchema } from "../src/lib/map/schema";
import { isClockwise, isRectilinear, roomsOverlap } from "../src/lib/map/rectilinear";
import { CATALOG_BY_KEY } from "../src/lib/map/catalog";
import { rect } from "../src/lib/demo/plan";

const floors = DEMO_OFFICES.flatMap((o) => o.floors.map((f) => ({ office: o, floor: f })));

describe("demo content", () => {
  it("has several offices in different cities with believable floor counts", () => {
    expect(DEMO_OFFICES.length).toBeGreaterThanOrEqual(3);
    expect(new Set(DEMO_OFFICES.map((o) => o.city)).size).toBe(DEMO_OFFICES.length);
    expect(Math.max(...DEMO_OFFICES.map((o) => o.floors.length))).toBeGreaterThanOrEqual(3);
    for (const o of DEMO_OFFICES) {
      expect(new Set(o.floors.map((f) => f.name)).size).toBe(o.floors.length);
      expect(o.address.trim()).not.toBe("");
    }
  });

  it.each(floors.map(({ floor }) => [floor.key, floor] as const))("%s passes every layout invariant", (_key, floor) => {
    expect(validateFloor(floor)).toEqual([]);
  });

  it.each(floors.map(({ floor }) => [floor.key, floor] as const))("%s round-trips through the app's own schemas", (_key, floor) => {
    // 编辑器保存时整份 decor 走 floorDecorSchema；解析结果必须与原文一致，否则一打开就显示「有改动」
    const parsed = floorDecorSchema.parse(floor.decor);
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(floor.decor));
    for (const s of floor.seats) expect(() => seatInputSchema.parse(s)).not.toThrow();
    const rooms = floor.decor.elements.filter((e) => e.kind === "room");
    expect(rooms.length).toBeGreaterThanOrEqual(6);
    for (const r of rooms) {
      expect(isRectilinear(r.points, 0)).toBe(true);
      expect(isClockwise(r.points)).toBe(true);
    }
    for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) expect(roomsOverlap(rooms[i].points, rooms[j].points)).toBe(false);
    for (const e of floor.decor.elements) if (e.kind === "furniture") expect(CATALOG_BY_KEY[e.typeKey]).toBeDefined();
  });

  it("uses a rich mix of room types, furniture and desk styles", () => {
    const all = floors.map((f) => f.floor);
    const roomTypes = new Set(all.flatMap((f) => f.decor.elements.flatMap((e) => (e.kind === "room" ? [e.type] : []))));
    for (const t of ["office", "meeting", "pantry", "restroom", "elevator", "stairs", "storage", "reception", "corridor", "other"]) expect(roomTypes).toContain(t);
    const lShaped = all.flatMap((f) => f.decor.elements.filter((e) => e.kind === "room" && e.points.length > 4));
    expect(lShaped.length).toBeGreaterThanOrEqual(3);
    const items = new Set(all.flatMap((f) => f.decor.elements.flatMap((e) => (e.kind === "furniture" ? [e.typeKey] : []))));
    expect(items.size).toBeGreaterThanOrEqual(55);
    // 让办公室有生活气息的那些：大堂、咖啡区、休息角、会议室、游戏角、专注舱、绿植
    for (const key of ["logo-wall", "reception-counter", "sofa-sectional", "kitchen-island", "bar-stool", "coffee-machine", "booth-seat", "pendant-light", "pendant-linear", "meeting-tv", "whiteboard", "ping-pong", "foosball", "bean-bag", "focus-pod", "plant-tree", "plant-palm", "snake-plant", "planter-box", "green-wall", "rug-round", "lounge-chair", "floor-lamp-tripod"])
      expect(items, key).toContain(key);
    const styles = new Set(all.flatMap((f) => f.seats.map((s) => s.style)));
    expect([...styles].sort()).toEqual(["bench", "desk-basic", "desk-l", "desk-l-left"]);
    const floorStyles = new Set(all.flatMap((f) => f.decor.elements.flatMap((e) => (e.kind === "room" && e.floorStyle ? [e.floorStyle] : []))));
    expect(floorStyles.size).toBeGreaterThanOrEqual(4);
  });

  it("dresses every floor: plants everywhere, lamps over tables, things on the tables", () => {
    for (const { floor } of floors) {
      const furniture = floor.decor.elements.filter((e) => e.kind === "furniture");
      const count = (pred: (key: string) => boolean) => furniture.filter((e) => e.kind === "furniture" && pred(e.typeKey)).length;
      expect(count((k) => CATALOG_BY_KEY[k]?.category === "plant"), floor.key).toBeGreaterThanOrEqual(6);
      expect(count((k) => CATALOG_BY_KEY[k]?.mount === "table"), floor.key).toBeGreaterThanOrEqual(5);
      expect(count((k) => CATALOG_BY_KEY[k]?.category === "lighting"), floor.key).toBeGreaterThanOrEqual(3);
    }
  });

  it("builds a deterministic roster with ~80% occupancy and a few reserved / disabled / unseated people", () => {
    const a = buildDemoDataset();
    const seats = a.offices.flatMap((o) => o.floors.flatMap((f) => f.seats));
    const active = seats.filter((s) => s.status === "ACTIVE");
    expect(a.employees.length).toBeGreaterThanOrEqual(250);
    expect(a.employees.length).toBeLessThanOrEqual(350);
    expect(new Set(a.employees.map((e) => e.employeeKey)).size).toBe(a.employees.length);
    expect(new Set(a.employees.map((e) => e.email)).size).toBe(a.employees.length);
    expect(new Set(a.employees.map((e) => e.name)).size).toBe(a.employees.length);
    for (const e of a.employees) {
      expect(isDemoEmail(e.email)).toBe(true);
      expect(a.departments.map((d) => d.name)).toContain(e.department);
    }
    const ratio = a.assignments.size / seats.length;
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(0.88);
    // 只有可用座位才会有人；一人一座
    const seatById = new Map(seats.map((s) => [s.id, s]));
    for (const id of a.assignments.keys()) expect(seatById.get(id)?.status).toBe("ACTIVE");
    expect(new Set(a.assignments.values()).size).toBe(a.assignments.size);
    expect(active.length).toBeLessThan(seats.length);
    expect(seats.filter((s) => s.status === "RESERVED").length).toBeGreaterThanOrEqual(3);
    expect(seats.filter((s) => s.status === "DISABLED").length).toBeGreaterThanOrEqual(3);
    expect(a.employees.length - a.assignments.size).toBeGreaterThanOrEqual(10);
    // 确定性：再生成一次完全一致
    expect(JSON.stringify(buildDemoDataset().employees)).toBe(JSON.stringify(a.employees));
  });

  it("marks demo offices so they can be told apart from real ones", () => {
    expect(isDemoOfficeDescription(DEMO_OFFICE_MARKER)).toBe(true);
    expect(isDemoOfficeDescription("")).toBe(false);
    expect(isDemoOfficeDescription("总部，示例数据")).toBe(false);
    expect(isDemoEmail("Zhang.Wei@EXAMPLE.com")).toBe(true);
    expect(isDemoEmail("zhangwei@corp.example.org")).toBe(false);
    expect(isDemoEmployee({ employeeKey: "9100001", email: "a@example.com" })).toBe(true);
    expect(isDemoEmployee({ employeeKey: "9100001", email: "a@corp.test" })).toBe(false);
    expect(isDemoEmployee({ employeeKey: "e9100001", email: "a@example.com" })).toBe(false);
    for (const e of buildDemoDataset().employees) expect(isDemoEmployee(e)).toBe(true);
  });

  it("validator catches the problems it is meant to catch", () => {
    expect(rectInsidePolygon({ x: 10, y: 10, w: 50, h: 50 }, rect(0, 0, 100, 100))).toBe(true);
    expect(rectInsidePolygon({ x: 80, y: 10, w: 50, h: 50 }, rect(0, 0, 100, 100))).toBe(false);
    const [first] = floors;
    const broken = structuredClone(first.floor);
    broken.seats[1] = { ...broken.seats[1], code: broken.seats[0].code, x: broken.seats[0].x, y: broken.seats[0].y };
    const issues = validateFloor(broken);
    expect(issues.some((i) => i.includes("座位编号重复"))).toBe(true);
    expect(issues.some((i) => i.includes("重叠"))).toBe(true);
    // 桌面物件离开台面、两盏吊灯撞在一起都要报
    const lifted = structuredClone(first.floor);
    const lamp = lifted.decor.elements.find((e) => e.kind === "furniture" && CATALOG_BY_KEY[e.typeKey].mount === "table");
    const pendants = lifted.decor.elements.filter((e) => e.kind === "furniture" && e.typeKey === "pendant-light");
    expect(lamp && pendants.length >= 2).toBe(true);
    if (lamp?.kind === "furniture") lamp.y -= 2000;
    if (pendants[1].kind === "furniture" && pendants[0].kind === "furniture") Object.assign(pendants[1], { x: pendants[0].x + 5, y: pendants[0].y + 5 });
    const more = validateFloor(lifted);
    expect(more.some((i) => i.includes("没有放在台面上") || i.includes("不在任何房间里") || i.includes("超出楼层"))).toBe(true);
    expect(more.some((i) => i.includes("pendant-light") && i.includes("重叠"))).toBe(true);
  });
});
