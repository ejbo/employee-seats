import { describe, expect, it } from "vitest";
import { cleanSpec, cloneSpec, fitToParts, newPart, OBJECT_TEMPLATES, partBounds, scaleSpec, specBounds, specProblems, SPEC_LIMITS } from "@/lib/map/object-builder";
import { boxSpec, type ObjectSpec } from "@/lib/map/object-spec";
import { storedSpecSchema } from "@/lib/objects/schema";
import { CATALOG, CATALOG_BY_KEY, specFor } from "@/lib/map/catalog";
import { CHAIR, deskSpec, MONITOR, PROP_SPECS, workstationSpec } from "@/lib/map/object-specs";
import { GLB_PROPS } from "@/lib/map/glb-props";

const table: ObjectSpec = {
  id: "t",
  footprint: [100, 50],
  height: 75,
  parts: [
    { shape: "box", size: [100, 4, 50], pos: [0, 73, 0], color: "$wood" },
    { shape: "cylinder", size: [5, 71, 5], pos: [-45, 35.5, -20], color: "$metal" },
  ],
};

describe("bounds", () => {
  it("accounts for rotation around y", () => {
    const b = partBounds({ shape: "box", size: [100, 10, 20], pos: [0, 5, 0], rot: [0, Math.PI / 2, 0], color: "$desk" });
    expect(b.maxX - b.minX).toBeCloseTo(20);
    expect(b.maxZ - b.minZ).toBeCloseTo(100);
  });
  it("covers every part", () => {
    expect(specBounds(table)).toMatchObject({ minX: -50, maxX: 50, minY: 0, maxY: 75, minZ: -25, maxZ: 25 });
    expect(specBounds({ ...table, parts: [] })).toBeNull();
  });
});

describe("newPart", () => {
  it("stacks a new part on top of the existing ones, centered", () => {
    const p = newPart(table, "box");
    expect(p.pos).toEqual([0, 95, 0]);
    expect(p.size[0]).toBeLessThanOrEqual(table.footprint[0] * 0.8);
  });
  it("starts on the ground for an empty spec and shrinks to fit a small footprint", () => {
    const p = newPart({ id: "e", footprint: [20, 20], height: 10, parts: [] }, "sphere");
    expect(p.size[0]).toBe(16);
    expect(p.size).toEqual([16, 16, 16]);
    expect(p.pos?.[1]).toBe(8);
  });
});

describe("scaleSpec", () => {
  it("scales sizes and positions per axis and sets the new footprint", () => {
    const s = scaleSpec(table, 200, 50, 150);
    expect(s.footprint).toEqual([200, 50]);
    expect(s.height).toBe(150);
    expect(s.parts[0].size).toEqual([200, 8, 50]);
    expect(s.parts[1].pos).toEqual([-90, 71, -20]);
  });
});

describe("fitToParts", () => {
  it("recenters parts on the footprint, drops them to the ground and fits the size", () => {
    const shifted: ObjectSpec = { ...table, footprint: [300, 300], height: 300, parts: table.parts.map((p) => ({ ...p, pos: [p.pos![0] + 30, p.pos![1] + 10, p.pos![2] - 5] })) };
    const f = fitToParts(shifted);
    expect(f.footprint).toEqual([100, 50]);
    expect(f.height).toBe(75);
    expect(specBounds(f)).toMatchObject({ minX: -50, maxX: 50, minY: 0, minZ: -25, maxZ: 25 });
  });
});

describe("cleanSpec", () => {
  it("produces something the API schema accepts", () => {
    const messy: ObjectSpec = {
      id: "x",
      footprint: [1000, 2],
      height: 0,
      parts: [
        { shape: "box", size: [0.1, 10.123, 3], pos: [1.234, -50, 0], color: "#123456", rot: [0, 0, 0] },
        { shape: "sphere", size: [12, 3, 3], color: "$leaf" },
      ],
    };
    const c = cleanSpec(messy, "custom");
    expect(c.footprint).toEqual([SPEC_LIMITS.footprint[1], SPEC_LIMITS.footprint[0]]);
    expect(c.height).toBe(SPEC_LIMITS.height[0]);
    expect(c.parts[0].size[0]).toBe(SPEC_LIMITS.partMin);
    expect(c.parts[0].pos?.[1]).toBeCloseTo(5.1);
    expect(c.parts[0].rot).toBeUndefined();
    expect(c.parts[1].size).toEqual([12, 12, 12]);
    expect(storedSpecSchema.safeParse(c).success).toBe(true);
  });
  it("every template is a valid stored spec after cleaning", () => {
    for (const t of OBJECT_TEMPLATES) expect(storedSpecSchema.safeParse(cleanSpec(cloneSpec(t.spec), "custom")).success, t.key).toBe(true);
  });
});

describe("built-in catalog", () => {
  it("every item has its own 3D spec that would also pass the stored-spec schema", () => {
    for (const def of CATALOG) {
      expect(PROP_SPECS[def.key], def.key).toBeDefined();
      const spec = specFor(def);
      expect(spec.parts.length, def.key).toBeGreaterThan(0);
      expect(storedSpecSchema.safeParse(cleanSpec(spec, "custom")).success, def.key).toBe(true);
    }
  });
  it("glTF props only reference catalog keys", () => {
    for (const key of Object.keys(GLB_PROPS)) expect(CATALOG_BY_KEY[key], key).toBeDefined();
  });
  it("workstation preview combines desk, monitor and chair", () => {
    const ws = workstationSpec("desk-basic", 120, 60);
    expect(ws.parts.length).toBe(deskSpec("desk-basic", 120, 60).parts.length + MONITOR.parts.length + CHAIR.parts.length);
    const b = specBounds(ws)!;
    expect(b.maxZ).toBeGreaterThan(30 + 28 - 1);
  });
});

describe("cloneSpec / specProblems", () => {
  it("clones deeply", () => {
    const a = boxSpec("a", 10, 10, 10);
    const b = cloneSpec(a, "b");
    b.parts[0].size[0] = 99;
    expect(a.parts[0].size[0]).toBe(10);
    expect(b.id).toBe("b");
  });
  it("needs a name and at least one part", () => {
    expect(specProblems(table, "桌")).toEqual([]);
    expect(specProblems({ ...table, parts: [] }, " ")).toHaveLength(2);
  });
});
