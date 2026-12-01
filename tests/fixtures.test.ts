import { describe, expect, it } from "vitest";
import { collectFixtures, doorOpenAt, elevatorPlan, elevatorRoomFrame, FLOOR_TO_FLOOR, isElevatorCar, stairPlan, stairsRoomFrame, toWorld, TREAD } from "@/lib/map/fixtures";
import { rectToPoints } from "@/lib/map/rectilinear";
import type { DoorEl, FurnitureEl, MapElement, RoomEl } from "@/lib/map/types";

const room = (id: string, type: RoomEl["type"], x: number, y: number, w: number, h: number): RoomEl => ({ kind: "room", id, name: "", type, points: rectToPoints(x, y, w, h), floorStyle: null, wallHeight: null });
const byIdOf = (els: MapElement[]) => (id: string) => els.find((e) => e.id === id);

describe("stairPlan", () => {
  it("lays out a switchback stair inside a wide stairwell", () => {
    const plan = stairPlan(324, 844, { entry: 126 })!;
    expect(plan.flights).toHaveLength(2);
    const [up, back] = plan.flights;
    // 两跑并排、不重叠，都在矩形内
    expect(up.x + up.w).toBeLessThanOrEqual(back.x);
    for (const f of plan.flights) {
      expect(f.x).toBeGreaterThanOrEqual(-162);
      expect(f.x + f.w).toBeLessThanOrEqual(162.001);
      expect(f.y).toBeGreaterThanOrEqual(-422);
      expect(f.y + f.h).toBeLessThanOrEqual(422 - 126 + 0.001);
      expect(f.steps.length).toBeGreaterThanOrEqual(10);
      for (const s of f.steps) expect(s.h).toBe(TREAD);
    }
    // 第一跑从入口往里上升到半层，第二跑从平台折返升到整层
    expect(up.dir).toBe(-1);
    expect(back.dir).toBe(1);
    expect(up.steps[0].top).toBeLessThan(up.steps.at(-1)!.top);
    expect(up.steps[0].y).toBeGreaterThan(up.steps.at(-1)!.y);
    expect(back.steps.at(-1)!.top).toBeLessThan(FLOOR_TO_FLOOR);
    expect(plan.landings[0].top).toBe(FLOOR_TO_FLOOR / 2);
    expect(plan.well).not.toBeNull();
    expect(plan.path).toHaveLength(4);
  });

  it("uses a single straight flight for narrow stairs", () => {
    const plan = stairPlan(120, 480)!;
    expect(plan.flights).toHaveLength(1);
    expect(plan.flights[0].w).toBe(120);
    // 单跑最多 16 级（17cm 踢面不超过层高）
    expect(plan.flights[0].steps.length).toBe(Math.min(Math.floor(480 / TREAD), 16));
    expect(plan.flights[0].to).toBeLessThanOrEqual(FLOOR_TO_FLOOR);
  });

  it("returns null when there is no room for steps", () => {
    expect(stairPlan(40, 300)).toBeNull();
    expect(stairPlan(120, 80)).toBeNull();
  });
});

describe("elevators", () => {
  it("tells single cars from lobbies by size", () => {
    expect(isElevatorCar(room("a", "elevator", 0, 0, 280, 260))).toBe(true);
    expect(isElevatorCar(room("b", "elevator", 0, 0, 820, 860))).toBe(false);
    expect(isElevatorCar(room("c", "stairs", 0, 0, 200, 200))).toBe(false);
  });

  it("keeps the car and door inside the shaft", () => {
    const p = elevatorPlan(260, 240);
    expect(p.car.x).toBeGreaterThan(-130);
    expect(p.car.x + p.car.w).toBeLessThan(130);
    expect(p.doorW).toBeLessThanOrEqual(p.car.w);
    expect(p.frontY).toBe(120);
  });

  it("faces the car door toward the adjoining lobby when there is no door", () => {
    const lobby = room("lobby", "elevator", 0, 0, 340, 920);
    const car = room("car", "elevator", 340, 120, 280, 260);
    const els = [lobby, car];
    const f = elevatorRoomFrame(car, els, byIdOf(els));
    expect(f.rot).toBe(90); // 正面朝左（电梯厅）
    expect(f.W).toBeCloseTo(260 - 16);
    // 局部正面中点落在轿厢左边附近
    const [x] = toWorld(f, 0, f.D / 2);
    expect(x).toBeCloseTo(348, 0);
  });

  it("prefers the lobby over service rooms with more shared wall", () => {
    // 实测数据（Toronto）：右侧贴着管井 / 电井 / 办公区（共 296cm），左侧只贴电梯厅（244cm）
    const lobby = room("lobby", "elevator", 2880, 1860, 340, 920);
    const car = room("car", "elevator", 3220, 2260, 280, 260);
    const plumb = room("plumb", "other", 3500, 1880, 260, 500);
    const elec = room("elec", "other", 3500, 2380, 260, 380);
    const office = room("office", "office", 3500, 2460, 2440, 1320);
    const els = [lobby, car, plumb, elec, office];
    expect(elevatorRoomFrame(car, els, byIdOf(els)).rot).toBe(90);
    // 门放在管井一侧（导入时常见的错位）也仍然朝电梯厅
    const door: DoorEl = { kind: "door", id: "d", anchor: { kind: "room", roomId: "car", edgeIndex: 1 }, offset: 80, w: 90, swing: "in", hinge: "start" };
    expect(elevatorRoomFrame(car, [...els, door], byIdOf([...els, door])).rot).toBe(90);
  });

  it("faces the car toward its door when one exists", () => {
    const car = room("car", "elevator", 0, 0, 200, 200);
    const door: DoorEl = { kind: "door", id: "d", anchor: { kind: "room", roomId: "car", edgeIndex: 0 }, offset: 50, w: 90, swing: "in", hinge: "start" };
    const els = [car, door];
    expect(elevatorRoomFrame(car, els, byIdOf(els)).rot).toBe(180); // 门在上边
  });
});

describe("stairs frame", () => {
  it("puts the entry at the end nearest the door", () => {
    const stairs = room("s", "stairs", 0, 0, 340, 860);
    const top: DoorEl = { kind: "door", id: "d", anchor: { kind: "room", roomId: "s", edgeIndex: 0 }, offset: 100, w: 90, swing: "in", hinge: "start" };
    expect(stairsRoomFrame(stairs, [stairs], byIdOf([stairs])).rot).toBe(0);
    expect(stairsRoomFrame(stairs, [stairs, top], byIdOf([stairs, top])).rot).toBe(180);
    const wide = room("w", "stairs", 0, 0, 900, 300);
    const f = stairsRoomFrame(wide, [wide], byIdOf([wide]));
    expect(Math.abs(f.rot)).toBe(90);
    expect(f.D).toBeGreaterThan(f.W);
  });
});

describe("collectFixtures", () => {
  it("collects stair rooms, elevator cars and fixture objects but not lobbies", () => {
    const obj = (id: string, typeKey: string): FurnitureEl => ({ kind: "furniture", id, typeKey, typeId: null, x: 0, y: 0, w: 220, h: 240, rotation: 0, name: "", flip: false });
    const els: MapElement[] = [room("lobby", "elevator", 0, 0, 820, 860), room("car", "elevator", 820, 0, 200, 200), room("st", "stairs", 0, 900, 340, 860), room("office", "office", 0, 2000, 500, 500), obj("e", "elevator"), obj("s", "stairs-u"), obj("desk", "desk-straight")];
    const ids = collectFixtures(els).map((f) => `${f.kind}:${f.id}`);
    expect(ids).toEqual(["elevator:car", "stairs:st", "elevator:e", "stairs:s"]);
  });
});

describe("doorOpenAt", () => {
  it("stays closed, opens, holds and closes within a period", () => {
    expect(doorOpenAt(0, 10)).toBe(0);
    expect(doorOpenAt(7, 10)).toBe(1);
    expect(doorOpenAt(5.4, 10)).toBeGreaterThan(0);
    expect(doorOpenAt(5.4, 10)).toBeLessThan(1);
    expect(doorOpenAt(9.5, 10)).toBe(0);
    expect(doorOpenAt(-3, 10)).toBe(doorOpenAt(7, 10));
  });
});
