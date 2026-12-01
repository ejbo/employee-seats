import { describe, expect, it } from "vitest";
import { CHAIR, deskSpec, L_PROP, L_SEAT, lDeskOutline, PROP_SPECS, seatLayout } from "@/lib/map/object-specs";
import { CATALOG_BY_KEY } from "@/lib/map/catalog";
import { polygonArea } from "@/lib/map/rectilinear";
import type { Part } from "@/lib/map/object-spec";

/** 部件在俯视平面上的包围（x, z）。 */
function footprintOf(p: Part): { x0: number; x1: number; z0: number; z1: number } {
  const [x, , z] = p.pos ?? [0, 0, 0];
  return { x0: x - p.size[0] / 2, x1: x + p.size[0] / 2, z0: z - p.size[2] / 2, z1: z + p.size[2] / 2 };
}

describe("chairs face +z (front toward 2D down), like chairDesk.glb and the 2D glyph", () => {
  it.each([
    ["chair", CHAIR],
    ["meeting-chair", PROP_SPECS["meeting-chair"]],
  ])("%s has its backrest on the -z side", (_k, spec) => {
    const top = Math.max(...spec.parts.map((p) => (p.pos?.[1] ?? 0) + p.size[1] / 2));
    const back = spec.parts.find((p) => (p.pos?.[1] ?? 0) + p.size[1] / 2 === top)!;
    expect(back.pos![2]).toBeLessThan(0);
  });
});

describe("L-shaped desks stay inside the seat footprint", () => {
  it.each(["desk-l", "desk-l-left"] as const)("%s: every part is inside w × d, and the top matches the 2D outline", (style) => {
    const w = 160;
    const d = 120;
    const spec = deskSpec(style, w, d);
    for (const p of spec.parts) {
      const b = footprintOf(p);
      expect(b.x0).toBeGreaterThanOrEqual(-w / 2 - 0.01);
      expect(b.x1).toBeLessThanOrEqual(w / 2 + 0.01);
      expect(b.z0).toBeGreaterThanOrEqual(-d / 2 - 0.01);
      expect(b.z1).toBeLessThanOrEqual(d / 2 + 0.01);
    }
    // 桌面 + 侧翼的面积 ≈ 2D 轮廓面积（侧翼伸进主桌面下 2cm）
    const tops = spec.parts.filter((p) => p.name === "top" || p.name === "wing");
    const area = tops.reduce((s, p) => s + p.size[0] * p.size[2], 0);
    const outline = polygonArea(lDeskOutline(w, d, style === "desk-l", L_SEAT));
    expect(Math.abs(area - outline)).toBeLessThanOrEqual(w * L_SEAT.wing * 2 + 0.01);
    // 侧翼在 desk-l 的右边（+x）、desk-l-left 的左边
    const wing = spec.parts.find((p) => p.name === "wing")!;
    expect(Math.sign(wing.pos![0])).toBe(style === "desk-l" ? 1 : -1);
  });

  it("seats the person in the notch, with the chair and name plate inside the footprint", () => {
    const w = 160;
    const d = 120;
    const lay = seatLayout("desk-l", w, d);
    const [cx, cz] = lay.chair;
    // 椅子 50 × 50 完全在缺口里（缺口在 desk-l 的左下）
    expect(cx - 25).toBeGreaterThanOrEqual(-w / 2);
    expect(cx + 25).toBeLessThanOrEqual(w / 2 - w * L_SEAT.wing);
    expect(cz - 25).toBeGreaterThanOrEqual(-d / 2 + d * L_SEAT.main - 5);
    expect(cz + 25).toBeLessThanOrEqual(d / 2);
    // 名牌在侧翼上
    expect(lay.plate.x - lay.plate.w / 2).toBeGreaterThanOrEqual(w / 2 - w * L_SEAT.wing);
    expect(lay.plate.z + lay.plate.w / 4).toBeLessThanOrEqual(d / 2);
    expect(lay.hit).toEqual({ z: 0, d });
    // 左手 L 是镜像
    expect(seatLayout("desk-l-left", w, d).chair[0]).toBeCloseTo(-cx);
  });

  it("straight desks keep the chair outside, on the +z side", () => {
    const lay = seatLayout("desk-basic", 120, 60);
    expect(lay.chair[1]).toBeGreaterThan(30);
    expect(lay.monitor[1]).toBeLessThan(0);
  });

  it("the catalog L desk uses the deskCorner.glb proportions and its own footprint", () => {
    const def = CATALOG_BY_KEY["desk-l"];
    expect(PROP_SPECS["desk-l"].footprint).toEqual([def.w, def.d]);
    const wing = PROP_SPECS["desk-l"].parts.find((p) => p.name === "wing")!;
    expect(wing.size[0]).toBeCloseTo(def.w * L_PROP.wing);
  });
});
