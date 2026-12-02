import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CATALOG, CATALOG_BY_KEY, CATEGORIES, categoryName, objectName, SEAT_PRESETS, seatPresetName, specFor, type ObjectDef } from "../src/lib/map/catalog";
import { createTranslator } from "../src/i18n/core";
import { zh } from "../src/i18n/messages/zh";
import { en } from "../src/i18n/messages/en";
import { cleanSpec } from "../src/lib/map/object-builder";
import { storedSpecSchema } from "../src/lib/objects/schema";
import { OBJECT_CATEGORIES, projectTopDown } from "../src/lib/ai/object-spec-schema";
import { byDrawLayer, mayOverlap, solidRects, surfaceElevation } from "../src/lib/map/mount";
import { placementProblem } from "../src/lib/map/build";
import { dressSeat, dressingSpec } from "../src/lib/map/workstation-dressing";
import { seatLayout } from "../src/lib/map/object-specs";
import { yawPitch } from "../src/lib/map/spec-kit";
import { ObjectGlyph } from "../src/components/map2d/glyphs";
import type { FurnitureEl, SeatEl } from "../src/lib/map/types";
import { I18nProvider } from "../src/i18n/client";

const item = (typeKey: string, x: number, y: number, extra: Partial<FurnitureEl> = {}): FurnitureEl => {
  const def = CATALOG_BY_KEY[typeKey];
  return { kind: "furniture", id: `${typeKey}-${x}-${y}`, typeKey, typeId: null, x, y, w: def.w, h: def.d, rotation: 0, name: "", flip: false, ...extra };
};
const seat = (id: string, x = 0, y = 0): SeatEl => ({ kind: "seat", id, code: "A01", x, y, w: 120, h: 60, rotation: 0, zoneId: null, status: "ACTIVE", note: "", employeeId: null, style: "desk-basic" });

// Map glyphs read fixed labels (the stairs' "up") from i18n, like the app's root layout provides.
const glyphMarkup = (def: ObjectDef, style: "standard" | "render" = "standard") =>
  renderToStaticMarkup(createElement(I18nProvider, i18nProps, createElement("svg", null, createElement(ObjectGlyph, { item: item(def.key, 0, 0), def, style }))));
const i18nProps = { locale: "zh", messages: zh } as Parameters<typeof I18nProvider>[0];

describe("built-in catalog: every item is complete and believable", () => {
  it("has a rich catalog spread over labelled categories", () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(80);
    const used = new Set(CATALOG.map((d) => d.category));
    for (const c of CATEGORIES) expect(used).toContain(c);
    // 自定义物件 / 照片生成也能选到新的分类
    for (const c of ["plant", "lighting", "leisure"]) expect(OBJECT_CATEGORIES).toContain(c);
  });

  it("names every object, category and workstation preset in both languages (keys stay stable)", () => {
    for (const [locale, dict] of [["zh", zh], ["en", en]] as const) {
      const t = createTranslator<typeof zh.objects>(locale, dict, "objects");
      for (const d of CATALOG) expect(objectName(d.key, t), `${locale} ${d.key}`).not.toBe(d.key);
      for (const c of CATEGORIES) expect(categoryName(c, t)).not.toMatch(/^categories\./);
      for (const p of SEAT_PRESETS) expect(seatPresetName(p.style, t)).not.toMatch(/^seatPresets\./);
    }
    expect(Object.keys(zh.objects.catalog).sort()).toEqual(CATALOG.map((d) => d.key).sort());
  });

  it.each(CATALOG.map((d) => [d.key, d] as const))("%s has a valid spec that stays inside its footprint", (_key, def) => {
    const spec = specFor(def);
    expect(spec.footprint).toEqual([def.w, def.d]);
    expect(storedSpecSchema.safeParse(cleanSpec(spec, "custom")).success).toBe(true);
    for (const p of spec.parts) {
      const [x, y, z] = p.pos ?? [0, 0, 0];
      // 绕竖直轴旋转过的部件按外接圆估算
      const turned = Math.abs(Math.sin(p.rot?.[1] ?? 0)) > 0.01;
      const rx = turned ? Math.hypot(p.size[0], p.size[2]) / 2 : p.size[0] / 2;
      const rz = turned ? Math.hypot(p.size[0], p.size[2]) / 2 : p.size[2] / 2;
      expect(Math.abs(x) - (turned ? rx * 0.75 : rx), `${def.key} x`).toBeLessThanOrEqual(def.w / 2 + 3);
      expect(Math.abs(z) - (turned ? rz * 0.75 : rz), `${def.key} z`).toBeLessThanOrEqual(def.d / 2 + 3);
      expect(y - (p.shape === "sphere" ? p.size[1] / 2 : p.size[1] / 2), `${def.key} below floor`).toBeGreaterThanOrEqual(-0.5);
    }
  });

  it.each(CATALOG.map((d) => [d.key, d] as const))("%s has real-world proportions for how it is mounted", (_key, def) => {
    expect(def.w).toBeGreaterThanOrEqual(5);
    expect(def.d).toBeGreaterThanOrEqual(5);
    expect(Math.max(def.w, def.d)).toBeLessThanOrEqual(600);
    expect(def.h).toBeGreaterThanOrEqual(1);
    expect(def.h).toBeLessThanOrEqual(310);
    switch (def.mount) {
      case "flat":
        expect(def.h).toBeLessThanOrEqual(2);
        break;
      case "table":
        // 桌面上放得下
        expect(def.h).toBeLessThanOrEqual(60);
        expect(Math.max(def.w, def.d)).toBeLessThanOrEqual(120);
        break;
      case "wall":
        expect(def.d).toBeLessThanOrEqual(15);
        expect(def.elevation).toBeGreaterThanOrEqual(60);
        break;
      case "ceiling":
        // 吊灯下沿要高过桌面和人坐着的头顶
        expect(def.elevation).toBeGreaterThanOrEqual(120);
        expect(def.h).toBeGreaterThanOrEqual(200);
        break;
      default:
        break;
    }
    if (def.surface !== undefined) expect(def.surface).toBeLessThanOrEqual(def.h);
  });

  it.each(CATALOG.filter((d) => d.key !== "custom").map((d) => [d.key, d] as const))("%s draws a 2D glyph in the standard and render styles", (_key, def) => {
    const standard = glyphMarkup(def);
    expect(standard).toContain(`data-decor-id="${def.key}-0-0"`);
    expect(standard.match(/<(rect|ellipse|circle|path|line|polyline)/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
    // 新物件都有自己的画法（不是占位的单个方块）
    if (def.glyph !== "box" && def.glyph !== "elevator" && def.glyph !== "stairs") expect(standard.match(/<(rect|ellipse|circle|path|line)/g)!.length).toBeGreaterThanOrEqual(def.glyph === "table-round" || def.glyph === "art" ? 1 : 2);
    const render = glyphMarkup(def, "render");
    expect(render.match(/<(rect|ellipse)/g)?.length ?? 0).toBeGreaterThanOrEqual(projectTopDown(specFor(def)).length);
  });
});

describe("mounting rules", () => {
  it("lets rugs, pendants, wall art and tabletop items share space with what they belong to", () => {
    const table = item("dining-table", 0, 0);
    const lamp = item("desk-lamp", 40, 30);
    const rug = item("rug", -20, -20);
    const pendant = item("pendant-light", 60, 20);
    const sofa = item("sofa-2", 0, 0);
    const art = item("wall-art", 20, 0);
    expect(mayOverlap(lamp, table, true, false)).toBe(true);
    expect(mayOverlap(lamp, table, false, false)).toBe(false);
    expect(mayOverlap(lamp, item("sofa-2", 0, 0), true, false)).toBe(false);
    expect(mayOverlap(rug, table, false, false)).toBe(true);
    expect(mayOverlap(pendant, table, false, false)).toBe(true);
    expect(mayOverlap(pendant, item("pendant-light", 70, 20), false, false)).toBe(false);
    expect(mayOverlap(art, sofa, false, false)).toBe(true);
    expect(mayOverlap(art, item("bookshelf", 0, 0), false, false)).toBe(false);
    expect(mayOverlap(table, item("chair", 0, 0), false, false)).toBe(false);
  });

  it("lifts tabletop items onto the surface below them (furniture or a desk)", () => {
    const table = item("dining-table", 0, 0);
    const counter = item("kitchen-island", 400, 0);
    expect(surfaceElevation(item("coffee-machine", 50, 20), [table, counter])).toBe(75);
    expect(surfaceElevation(item("coffee-machine", 450, 20), [table, counter])).toBe(92);
    expect(surfaceElevation(item("laptop", 30, 15), [seat("s", 0, 0)])).toBe(74);
    expect(surfaceElevation(item("laptop", 900, 900), [table])).toBe(0);
    // 不是桌面物件就不抬
    expect(surfaceElevation(item("plant", 50, 20), [table])).toBe(0);
  });

  it("splits the corner sofa into an L so the corner can hold a coffee table", () => {
    const sofa = item("sofa-sectional", 0, 0);
    const parts = solidRects(sofa);
    expect(parts).toHaveLength(2);
    const area = parts.reduce((s, r) => s + r.w * r.h, 0);
    expect(area).toBeLessThan(sofa.w * sofa.h * 0.75);
    // 3D 编辑器的放置检查：缺角里放圆茶几可以，压在沙发上不行
    expect(placementProblem(item("coffee-table-round", 30, 110), [sofa], { width: 2000, height: 2000 })).toBeNull();
    expect(placementProblem(item("coffee-table-round", 150, 20), [sofa], { width: 2000, height: 2000 })).toBe("itemOverlap");
    expect(placementProblem(item("desk-lamp", 50, 40), [item("dining-table", 0, 0)], { width: 2000, height: 2000 })).toBeNull();
    expect(placementProblem(item("rug", 0, 0), [item("dining-table", 20, 20)], { width: 2000, height: 2000 })).toBeNull();
  });

  it("draws rugs first and pendants last in 2D, keeping editor order inside a layer", () => {
    const els = [item("pendant-light", 0, 0), item("dining-table", 0, 0), item("rug", 0, 0), item("vase", 10, 10), item("sofa-2", 300, 0)];
    expect(byDrawLayer(els).map((e) => e.typeKey)).toEqual(["rug", "dining-table", "sofa-2", "vase", "pendant-light"]);
  });
});

describe("workstation dressing", () => {
  const seats = Array.from({ length: 200 }, (_, i) => ({ id: `seat-${i}`, style: (["desk-basic", "bench", "desk-l", "desk-l-left"] as const)[i % 4], w: i % 4 === 1 ? 140 : i % 4 >= 2 ? 160 : 120, h: i % 4 === 1 ? 70 : i % 4 >= 2 ? 120 : 60 }));

  it("is deterministic and varies between seats", () => {
    expect(JSON.stringify(seats.map((s) => dressSeat(s, "occupied")))).toBe(JSON.stringify(seats.map((s) => dressSeat({ ...s }, "occupied"))));
    const looks = new Set(seats.map((s) => JSON.stringify(dressSeat(s, "occupied").items.map((i) => i.kind))));
    expect(looks.size).toBeGreaterThan(8);
    expect(seats.filter((s) => dressSeat(s, "occupied").dual).length).toBeGreaterThan(20);
    const chairs = new Set(seats.map((s) => dressSeat(s, "occupied").chair.rot.toFixed(2)));
    expect(chairs.size).toBeGreaterThan(50);
  });

  it("keeps everything on the desk and out of the name plate's centre", () => {
    for (const s of seats) {
      const lay = seatLayout(s.style, s.w, s.h);
      for (const look of ["occupied", "free", "reserved"] as const) {
        for (const it of dressSeat(s, look).items) {
          const spec = dressingSpec(it);
          const r = Math.max(...spec.footprint) / 2;
          expect(Math.abs(it.x) + r * 0.6, `${s.id} ${it.kind}`).toBeLessThanOrEqual(s.w / 2);
          expect(Math.abs(it.z) + r * 0.6, `${s.id} ${it.kind}`).toBeLessThanOrEqual(s.h / 2);
          // 名牌中间一半（名字所在）不放东西
          const dx = Math.abs(it.x - lay.plate.x);
          const dz = Math.abs(it.z - lay.plate.z);
          expect(dx > lay.plate.w * 0.25 || dz > lay.plate.w * 0.125, `${s.id} ${it.kind} on plate`).toBe(true);
        }
      }
    }
  });

  it("keeps empty desks tidy and leaves disabled desks bare", () => {
    for (const s of seats) {
      expect(dressSeat(s, "free").items.length).toBeLessThanOrEqual(1);
      expect(dressSeat(s, "free").dual).toBeNull();
      expect(dressSeat(s, "disabled").items).toEqual([]);
      expect(dressSeat(s, "reserved").items.every((i) => i.kind === "notebook")).toBe(true);
    }
  });
});

describe("spec helpers", () => {
  it("converts yaw + pitch into three.js XYZ Euler angles", () => {
    expect(yawPitch(0, 0)).toEqual([0, 0, 0]);
    expect(yawPitch(0.5, 0)).toEqual([0, 0.5, 0]);
    expect(yawPitch(0, 0.3)).toEqual([0.3, 0, 0]);
    // 先绕自身 x 倾斜、再转向：+z（叶尖）指向 yaw 方向并向下垂
    for (const [yaw, pitch] of [[Math.PI / 2, 0.3], [2.1, 0.45], [-0.7, 0.12]]) {
      const tip = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(...yawPitch(yaw, pitch), "XYZ"));
      expect(tip.x).toBeCloseTo(Math.cos(pitch) * Math.sin(yaw), 3);
      expect(tip.y).toBeCloseTo(-Math.sin(pitch), 3);
      expect(tip.z).toBeCloseTo(Math.cos(pitch) * Math.cos(yaw), 3);
    }
  });
});
