import { beforeEach, describe, expect, it } from "vitest";
import { buildRect, containingZone, doorsAfterRoomResize, footprint, footprintsOverlap, pickAt, placementProblem, roomContentsFit, roomFromRect } from "../src/lib/map/build";
import { rectToPoints } from "../src/lib/map/rectilinear";
import { resolveDoor } from "../src/lib/map/doors";
import { translateEl } from "../src/lib/map/transform";
import { elementsInRoom } from "../src/lib/map/rooms";
import { decorOf, computeLayoutOps } from "../src/lib/map/diff";
import { floorDecorSchema } from "../src/lib/map/schema";
import { undo, redo, useEditorStore } from "../src/stores/editor-store";
import { CATALOG, specFor } from "../src/lib/map/catalog";
import { deskSpec } from "../src/lib/map/object-specs";
import type { DoorEl, FloorScene, FurnitureEl, RoomEl, ZoneEl } from "../src/lib/map/types";

const floor = { width: 2000, height: 1600 };
const room = (id = "room", x = 100, y = 100, w = 400, h = 300): RoomEl => ({ ...roomFromRect({ x, y, w, h }, "office", "办公区"), id });
const item = (id = "desk", x = 150, y = 150, rotation = 0): FurnitureEl => ({ kind: "furniture", id, x, y, w: 120, h: 60, rotation, name: "桌", typeKey: "desk-straight", typeId: null, flip: false });
const door = (id = "door", offset = 80, edgeIndex = 2): DoorEl => ({ kind: "door", id, anchor: { kind: "room", roomId: "room", edgeIndex }, offset, w: 90, swing: "in", hinge: "start" });
const scene: FloorScene = { floor: { ...floor, id: "floor", officeId: "office", name: "1F", gridSize: 20, version: 1, backgroundKey: null }, seats: [], zones: [], decor: { schemaVersion: 2, background: null, elements: [] }, employees: {}, departments: {} };

describe("3D building geometry", () => {
  it("normalizes all drag directions and snaps both corners to the same grid", () => {
    expect(buildRect([417, 308], [103, 91], 20)).toEqual({ x: 100, y: 100, w: 320, h: 200 });
    expect(buildRect([103, 308], [417, 91], 20)).toEqual({ x: 100, y: 100, w: 320, h: 200 });
    expect(buildRect([417, 308], [103, 91], 1)).toEqual({ x: 103, y: 91, w: 314, h: 217 });
  });

  it("allows shared room walls but rejects interior overlap and out-of-floor rooms", () => {
    expect(placementProblem(room("next", 500, 100), [room()], floor)).toBeNull();
    expect(placementProblem(room("next", 490, 100), [room()], floor)).toBe("roomOverlap");
    expect(placementProblem(room("next", 1900, 100), [], floor)).toBe("outOfBounds");
  });

  it("uses rotated footprints instead of rejecting every intersecting bounding box", () => {
    const a = footprint(item("a", 200, 200, 45));
    const b = footprint(item("b", 130, 270, 45));
    expect(footprintsOverlap(a, b)).toBe(false);
    expect(footprintsOverlap(a, footprint(item("c", 210, 210, 45)))).toBe(true);
    expect(placementProblem(item("b", 270, 150), [item()], floor)).toBeNull();
    expect(placementProblem(item("b", 260, 150), [item()], floor)).toBe("itemOverlap");
  });

  it("checks the rotated boundary and ignores the original being moved", () => {
    expect(placementProblem(item("a", 20, 0, 90), [], floor)).toBe("outOfBounds");
    expect(placementProblem(item("a", 160, 150), [item("a")], floor)).toBeNull();
    expect(placementProblem(item("b", 160, 150), [item("a")], floor, new Set(["a"]))).toBeNull();
  });

  it("allows furnishings inside rooms but prevents crossing walls in either creation order", () => {
    expect(placementProblem(item(), [room()], floor)).toBeNull();
    expect(placementProblem(item("desk", 450, 180), [room()], floor)).toBe("itemCrossesWall");
    expect(placementProblem(room(), [item("desk", 450, 180)], floor)).toBe("roomWallCrossesItem");
    expect(placementProblem(item("desk", 450, 180), [{ ...room(), type: "corridor" }], floor)).toBeNull();
    expect(placementProblem(item("desk", 450, 180), [{ kind: "wall", id: "wall", points: [[400, 100], [650, 350]], thickness: 12 }], floor)).toBe("itemCrossesWall");
  });

  it("keeps contents inside when shrinking rooms", () => {
    expect(roomContentsFit(room(), room("room", 100, 100, 600, 500), [item()])).toBe(true);
    expect(roomContentsFit(room(), room("room", 100, 100, 100, 300), [item()])).toBe(false);
    expect(roomContentsFit(room(), room("room", 100, 100, 400, 100), [item("other", 1000, 1000)])).toBe(true);
  });

  it("detects duplicate entrances on shared walls, including reversed anchors", () => {
    const r = room(), adjacent = room("adjacent", 100, 400, 400, 300);
    const d = door();
    const reverse: DoorEl = { ...door("reverse", 230, 0), anchor: { kind: "room", roomId: "adjacent", edgeIndex: 0 } };
    expect(placementProblem(door("duplicate", 100), [r, d], floor)).toBe("doorTaken");
    expect(placementProblem(reverse, [r, adjacent, d], floor)).toBe("doorTaken");
    expect(placementProblem(door("touching", 170), [r, d], floor)).toBeNull();
    expect(placementProblem({ ...door(), anchor: { kind: "room", roomId: "missing", edgeIndex: 0 } }, [], floor)).toBe("doorOffWall");
  });

  it("moves doors with resized walls and clamps offsets to fit the wall", () => {
    const r = room("room", 100, 100, 200, 700);
    const [moved] = doorsAfterRoomResize(r, [door("door", 250)]);
    expect(moved.offset).toBe(110);
    const g = resolveDoor(moved, () => r)!;
    expect(g.a[1]).toBe(800);
    expect(g.b[1]).toBe(800);
    expect(g.w).toBe(90);
  });

  it("picks objects ahead of rooms and resolves zones through rotated geometry", () => {
    const zone: ZoneEl = { kind: "zone", id: "zone", name: "研发", departmentId: null, color: null, sortOrder: 0, geometry: { type: "rect", x: 100, y: 100, w: 400, h: 300, rotation: 90 } };
    expect(pickAt([160, 160], [zone, item(), room()])?.id).toBe("desk");
    expect(containingZone([300, 250], [zone])?.id).toBe("zone");
    expect(containingZone([100, 100], [zone])).toBeUndefined();
  });
});

describe("3D build transactions use the shared editor history and save format", () => {
  beforeEach(() => useEditorStore.getState().hydrate(scene));

  it("undoes room plus entrance as one step and restores valid save operations", () => {
    const st = useEditorStore.getState(), before = st.lastSaved!;
    st.addMany([room(), door()]);
    expect(floorDecorSchema.safeParse(decorOf(useEditorStore.getState())).success).toBe(true);
    expect(computeLayoutOps(before, useEditorStore.getState())).toHaveLength(1);
    undo();
    expect(useEditorStore.getState().elements).toEqual({});
    redo();
    expect(Object.keys(useEditorStore.getState().elements)).toEqual(["room", "door"]);
  });

  it("moves a room with all its contents in one transaction while its door follows", () => {
    useEditorStore.getState().addMany([room(), door(), item()]);
    const st = useEditorStore.getState(), all = Object.values(st.elements), r = st.elements.room as RoomEl;
    const ids = [r.id, ...elementsInRoom(r, all).map((el) => el.id)];
    st.patchMany(ids, (el) => translateEl(el, 200, 200));
    expect((useEditorStore.getState().elements.desk as FurnitureEl).x).toBe(350);
    expect(resolveDoor(door(), (id) => useEditorStore.getState().elements[id])?.a[1]).toBe(600);
    undo();
    expect((useEditorStore.getState().elements.desk as FurnitureEl).x).toBe(150);
    expect((useEditorStore.getState().elements.room as RoomEl).points).toEqual(rectToPoints(100, 100, 400, 300));
  });

  it("preserves recent edits if an earlier autosave completes later", () => {
    const st = useEditorStore.getState();
    st.add(item("a"), { select: false });
    const sent = useEditorStore.getState();
    st.add(item("b", 300, 150), { select: false });
    st.markSaved(2, sent);
    expect(useEditorStore.getState().saveStatus).toBe("dirty");
    expect(Object.keys(useEditorStore.getState().elements)).toHaveLength(2);
  });
});

describe("office model dimensions", () => {
  it.each(CATALOG)("$key matches its catalog footprint and height", (def) => {
    const model = specFor(def);
    expect(model.footprint).toEqual([def.w, def.d]);
    expect(model.height).toBe(def.h);
    for (const part of model.parts) {
      expect(part.size.every((n) => Number.isFinite(n) && n > 0)).toBe(true);
      expect(part.pos?.every(Number.isFinite)).toBe(true);
      expect(part.pos![1] + part.size[1] / 2).toBeLessThanOrEqual(def.h + 2);
    }
    if (def.key !== "custom") expect(model.parts.length).toBeGreaterThan(1);
  });

  it.each(["desk-l", "desk-l-left"] as const)("%s stays inside its editable footprint", (style) => {
    const model = deskSpec(style, 160, 120);
    for (const part of model.parts) {
      expect(Math.abs(part.pos![0]) + part.size[0] / 2).toBeLessThanOrEqual(80);
      expect(Math.abs(part.pos![2]) + part.size[2] / 2).toBeLessThanOrEqual(60);
    }
  });
});
