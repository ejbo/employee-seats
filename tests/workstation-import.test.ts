import { describe, expect, it } from "vitest";
import { recognizedSchema, toFloorElements } from "@/lib/ai/floorplan";
import { createTranslator } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";
const tAi = createTranslator<typeof zh.ai>("zh", zh, "ai");
import { expandWorkstations, mergeWorkstations, seatAreaSchema, workstationSchema } from "@/lib/ai/workstations";
import { computeLayoutOps } from "@/lib/map/diff";
import { layoutSaveSchema } from "@/lib/floors/ops-schema";
import { useEditorStore, undo } from "@/stores/editor-store";
import type { FloorScene } from "@/lib/map/types";
const desk = (patch = {}) => workstationSchema.parse({ x: 100, y: 200, w: 40, h: 20, code: "2N01", confidence: 0.9, ...patch });
const area = (patch = {}) => seatAreaSchema.parse({ x: 80, y: 180, w: 200, h: 100, name: "北区", rows: 2, columns: 3, ...patch });

describe("floorplan workstations", () => {
  it("keeps irregular detected locations and never invents a grid", () => {
    expect(expandWorkstations([area()], [desk()])).toHaveLength(1);
    expect(expandWorkstations([area()], [])).toHaveLength(0);
  });
  it("fills an explicitly requested group and suppresses its old detections", () => {
    const seats = expandWorkstations([area({ mode: "grid", codes: ["2N01", "2N02"] })], [desk()]);
    expect(seats).toHaveLength(6);
    expect(seats[0].code).toBe("2N01"); expect(seats[2].code).toBe("");
    expect(expandWorkstations([area({ enabled: false })], [desk()])).toHaveLength(0);
  });
  it("maps overlapping crop detections into the full image and deduplicates them", () => {
    const incoming = desk({ x: 200, y: 400, w: 80, h: 40, confidence: 1 });
    const merged = mergeWorkstations([desk()], [incoming], { x: 0, y: 0, w: 500, h: 500 });
    expect(merged).toHaveLength(1); expect(merged[0].x).toBe(100); expect(merged[0].confidence).toBe(1);
    expect(mergeWorkstations([desk()], [desk({ x: 400 })])).toHaveLength(2);
  });
  it("does not collapse adjacent desks or a group-sized false detection", () => {
    expect(mergeWorkstations([desk()], [desk({ x: 142, code: "2N02" })])).toHaveLength(2);
    expect(mergeWorkstations([desk()], [desk({ w: 200, h: 100 })])).toHaveLength(2);
  });
  it("converts rotated bounding boxes with image aspect correction", () => {
    const r = recognizedSchema.parse({ workstations: [desk({ rotation: 90, w: 20, h: 80 })], seatAreas: [area()] });
    const g = toFloorElements(r, { cmPerUnit: 3, aspect: 0.5, t: tAi });
    const s = g.elements.find((e) => e.kind === "seat")!;
    expect(s.kind === "seat" && [s.w, s.h, s.x + s.w / 2, s.y + s.h / 2, s.rotation]).toEqual([120, 60, 330, 360, 90]);
    expect(s.kind === "seat" && s.zoneId).toBe(g.elements.find((e) => e.kind === "zone")?.id);
    expect(g.elements.some((e) => e.kind === "room")).toBe(false);
  });
  it("preserves legible codes, labels unknown codes and reports duplicates", () => {
    const r = recognizedSchema.parse({ workstations: [desk(), desk({ x: 160 }), desk({ x: 220, code: "" })] });
    const g = toFloorElements(r, { cmPerUnit: 3, aspect: 1, t: tAi });
    expect(g.elements.filter((e) => e.kind === "seat").map((e) => e.code)).toEqual(["2N01", "待确认-001"]);
    expect(g.skippedSeats).toBe(1); expect(g.provisionalCodes).toBe(1); expect(g.warnings[0]).toContain("重复");
  });
  it("rejects impossible geometry instead of silently stretching it", () => {
    const g = toFloorElements(recognizedSchema.parse({ workstations: [desk({ w: 1 }), desk({ x: 995 })] }), { cmPerUnit: 3, aspect: 1, t: tAi });
    expect(g.skippedSeats).toBe(2); expect(g.elements).toHaveLength(0);
    expect(g.width).toBeGreaterThanOrEqual(500);
  });
  it("saves zones before seats and treats the whole import as one undo", () => {
    const scene: FloorScene = { floor: { id: "floor", officeId: "office", name: "2F", width: 3000, height: 2000, gridSize: 20, backgroundKey: null, version: 1 }, decor: { schemaVersion: 2, background: null, elements: [] }, seats: [], zones: [], employees: {}, departments: {} };
    useEditorStore.getState().hydrate(scene);
    const before = useEditorStore.getState().lastSaved!;
    const g = toFloorElements(recognizedSchema.parse({ seatAreas: [area()], workstations: [desk()] }), { cmPerUnit: 3, aspect: 1, t: tAi });
    useEditorStore.setState({ elements: Object.fromEntries(g.elements.map((e) => [e.id, e])), order: [], saveStatus: "dirty" });
    const ops = computeLayoutOps(before, useEditorStore.getState());
    expect(ops.map((o) => o.type)).toEqual(["zone.upsert", "seat.upsert"]);
    expect(layoutSaveSchema.safeParse({ baseVersion: 1, ops }).success).toBe(true);
    undo(); expect(useEditorStore.getState().elements).toEqual({});
  });
});

describe("open office and scale safeguards", () => {
  it("turns an open office into a zone without creating enclosing walls", () => {
    const result = toFloorElements(recognizedSchema.parse({ rooms: [{ name: "西北开放办公区", type: "office", polygon: [[0, 0], [300, 0], [300, 300], [0, 300]] }] }), { cmPerUnit: 3, aspect: 1, t: tAi });
    expect(result.elements.filter((e) => e.kind === "room")).toHaveLength(0);
    expect(result.elements.filter((e) => e.kind === "zone")).toHaveLength(1);
  });
});

describe("high resolution location refinement", () => {
  it("replaces a nearby same-code coarse box even when the boxes do not overlap", () => {
    const coarse = desk({ x: 100, y: 850, w: 40, h: 20, code: "2N04" });
    const refined = desk({ x: 200, y: 680, w: 80, h: 40, code: "2N04" });
    const merged = mergeWorkstations([coarse], [refined], { x: 0, y: 450, w: 500, h: 500 });
    expect(merged).toHaveLength(1); expect(merged[0].y).toBe(790);
  });
});
