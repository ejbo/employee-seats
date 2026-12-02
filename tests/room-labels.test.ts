import { describe, expect, it } from "vitest";
import { boundsIntersect, type Bounds } from "@/lib/map/geometry";
import { doorSwingBounds, labelBlockSize, labelObstacles, placeRoomLabel, rectInsideRoom, roomDimsText, roomDisplayName, seatObstacle, textWidth, type RoomLabelPlacement } from "@/lib/map/room-labels";
import { createTranslator, type TranslatorFor } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";
import { rectToPoints, type Pt } from "@/lib/map/rectilinear";
import type { FurnitureEl, MapElement, RoomEl, SeatEl, ZoneEl } from "@/lib/map/types";

const room = (points: Pt[], name = "会议室"): RoomEl => ({ kind: "room", id: "r", name, type: "meeting", points, floorStyle: null, wallHeight: null });
const item = (x: number, y: number, w: number, h: number, rotation = 0): FurnitureEl => ({ kind: "furniture", id: `f-${x}-${y}`, typeKey: "meeting-table-8", typeId: null, x, y, w, h, rotation, name: "", flip: false });
const seat = (x: number, y: number, rotation = 0, style: SeatEl["style"] = "desk-basic"): SeatEl => ({ kind: "seat", id: `s-${x}-${y}`, code: "A01", x, y, w: 120, h: 60, rotation, zoneId: null, status: "ACTIVE", note: "", employeeId: null, style });

/** 标签块（不含留白）的包围盒 */
const box = (p: RoomLabelPlacement): Bounds => ({ x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h });

describe("textWidth", () => {
  it("counts CJK as 1em and latin / digits as 0.6em", () => {
    expect(textWidth("会议室", 20)).toBe(60);
    expect(textWidth("A 1", 10)).toBeCloseTo(18);
  });
});

describe("placeRoomLabel", () => {
  const meeting = room(rectToPoints(0, 0, 1000, 600), "泰山会议室");
  const dims = roomDimsText(meeting);

  it("uses the centroid of an empty room, with the dimension line", () => {
    const p = placeRoomLabel(meeting, [], { fontSize: 40, name: "泰山会议室", dims })!;
    expect(p).toMatchObject({ x: 500, y: 300, dims: true, fontSize: 40, overlapping: false });
    expect(dims).toBe("10.0×6.0 m · 60.0 m²");
  });

  it("moves off a table in the middle of the room and stays inside the room", () => {
    const obstacles = labelObstacles([item(200, 200, 600, 200)], { zoneLabelSize: 40 });
    const p = placeRoomLabel(meeting, obstacles, { fontSize: 40, name: "泰山会议室", dims })!;
    expect(p.overlapping).toBe(false);
    expect(p.dims).toBe(true);
    for (const o of obstacles) expect(boundsIntersect(box(p), o)).toBe(false);
    expect(rectInsideRoom(box(p), meeting.points)).toBe(true);
    // 先试上下左右带：x 仍在中线上
    expect(p.x).toBe(500);
  });

  it("drops the dimension line, then shrinks the name, when space is tight", () => {
    // 只剩上沿一条 90cm 高的空带：离墙 16 + 名称 40 + 留白放得下，再加尺寸行放不下
    const obstacles = labelObstacles([item(0, 90, 1000, 510)], { zoneLabelSize: 40 });
    const p = placeRoomLabel(meeting, obstacles, { fontSize: 40, name: "泰山会议室", dims })!;
    expect(p).toMatchObject({ dims: false, fontSize: 40, overlapping: false });
    const tighter = labelObstacles([item(0, 60, 1000, 540)], { zoneLabelSize: 40 });
    const q = placeRoomLabel(meeting, tighter, { fontSize: 40, name: "泰山会议室", dims })!;
    expect(q.dims).toBe(false);
    expect(q.fontSize).toBeLessThan(40);
    expect(q.overlapping).toBe(false);
  });

  it("falls back to the least-covered spot when the room is full, and gives up when even the name does not fit", () => {
    const full = labelObstacles([item(0, 0, 1000, 600)], { zoneLabelSize: 40 });
    const p = placeRoomLabel(meeting, full, { fontSize: 40, name: "泰山会议室", dims })!;
    expect(p.overlapping).toBe(true);
    expect(p.dims).toBe(false);
    const closet = room(rectToPoints(0, 0, 120, 120), "非常长的房间名称");
    expect(placeRoomLabel(closet, [], { fontSize: 40, name: "非常长的房间名称", dims: null })).toBeNull();
  });

  it("keeps the label out of the notch of an L-shaped room", () => {
    // 600 × 600 的 L：右下 300 × 300 是缺口
    const l = room([
      [0, 0],
      [600, 0],
      [600, 300],
      [300, 300],
      [300, 600],
      [0, 600],
    ]);
    const p = placeRoomLabel(l, [], { fontSize: 30, name: "会议室", dims: null })!;
    expect(rectInsideRoom(box(p), l.points)).toBe(true);
    const notch: Bounds = { x: 300, y: 300, w: 300, h: 300 };
    expect(boundsIntersect(box(p), notch)).toBe(false);
  });

  it("block size grows by a dims line", () => {
    const one = labelBlockSize("会议室", null, 40);
    const two = labelBlockSize("会议室", "10.0×6.0 m · 60.0 m²", 40);
    expect(one).toEqual({ w: 120, h: 40 });
    expect(two.h).toBeGreaterThan(one.h * 1.5);
    expect(two.w).toBeGreaterThan(one.w);
  });
});

describe("labelObstacles", () => {
  it("adds the chair side to straight desks, following rotation", () => {
    expect(seatObstacle(seat(0, 0))).toEqual({ x: 0, y: 0, w: 120, h: 115 });
    const flipped = seatObstacle(seat(0, 0, 180));
    expect(flipped.y).toBeCloseTo(-55);
    expect(flipped.h).toBeCloseTo(115);
    // 转 90°（屏幕坐标顺时针）：桌面占 x 30..90，椅子在 -x 一侧伸到 -25
    const east = seatObstacle(seat(0, 0, 90));
    expect(east.x).toBeCloseTo(-25);
    expect(east.x + east.w).toBeCloseTo(90);
    expect(east.y).toBeCloseTo(-30);
    expect(east.h).toBeCloseTo(120);
    // L 形桌：椅子在缺口里，不另占地
    expect(seatObstacle(seat(0, 0, 0, "desk-l"))).toEqual({ x: 0, y: 0, w: 120, h: 60 });
  });

  it("covers zones with their name tag above the top-left corner, and door swings", () => {
    const zone: ZoneEl = { kind: "zone", id: "z", name: "研发部", departmentId: null, color: null, geometry: { type: "rect", x: 100, y: 200, w: 400, h: 300 }, sortOrder: 0 };
    const els: MapElement[] = [zone];
    const [area, tag] = labelObstacles(els, { zoneLabelSize: 40 });
    expect(area).toEqual({ x: 100, y: 200, w: 400, h: 300 });
    expect(tag.y + tag.h).toBe(200);
    expect(tag.w).toBeGreaterThanOrEqual(120);
    // 门：沿 +x 的边，向右侧（+y）开
    expect(doorSwingBounds({ a: [0, 0], b: [90, 0], w: 90, swingSign: 1 })).toEqual({ x: 0, y: 0, w: 90, h: 90 });
    expect(doorSwingBounds({ a: [0, 0], b: [90, 0], w: 90, swingSign: -1 })).toEqual({ x: 0, y: -90, w: 90, h: 90 });
  });
});

describe("roomDisplayName", () => {
  it("keeps the room's own name and falls back to its translated type", () => {
    const tEn: TranslatorFor<"labels"> = createTranslator("en", en, "labels");
    const tZh: TranslatorFor<"labels"> = createTranslator("zh", zh, "labels");
    const r = room(rectToPoints(0, 0, 400, 300), "");
    expect(roomDisplayName(r, (type) => tEn(`roomType.${type}`))).toBe("Meeting room");
    expect(roomDisplayName(r, (type) => tZh(`roomType.${type}`))).toBe("会议室");
    expect(roomDisplayName({ ...r, name: "Boardroom" }, (type) => tEn(`roomType.${type}`))).toBe("Boardroom");
    // `other` is an enum value here, not a plural form
    expect(roomDisplayName({ ...r, type: "other" }, (type) => tEn(`roomType.${type}`))).toBe("Other");
  });
});
