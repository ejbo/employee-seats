import type { SeatStyle } from "./types";
import type { TranslatorFor } from "@/i18n/core";
/**
 * 内置物件库。尺寸单位 cm（w = 宽，d = 深/高度方向在平面上的长度，h = 高）。
 * 内置模型使用统一的参数化规格；占地、尺寸与 2D 编辑器一致。
 * mount 决定物件怎么「安放」，从而决定能不能和别的东西叠放（见 mount.ts）：
 *  floor 落地（默认）· flat 贴地（地毯）· table 放在台面上（台灯、咖啡机）· wall 挂墙（下沿 elevation 以下可以放矮家具）
 *  · ceiling 吊顶（吊灯，下面什么都可以放）。surface = 台面高度：有它的物件上面可以放 table 类物件。
 */
import { boxSpec, type ObjectSpec } from "./object-spec";
import { PROP_SPECS } from "./object-specs";

export type ObjectCategory = "desk" | "seating" | "table" | "storage" | "office" | "kitchen" | "plant" | "lighting" | "decor" | "leisure" | "partition" | "building";
export type Mount = "floor" | "flat" | "table" | "wall" | "ceiling";
export type GlyphKind =
  | "desk"
  | "desk-l"
  | "desk-standing"
  | "bench-desk"
  | "chair"
  | "monitor"
  | "monitor-dual"
  | "laptop"
  | "table-rect"
  | "table-round"
  | "sofa"
  | "sofa-l"
  | "armchair"
  | "lounge-chair"
  | "beanbag"
  | "booth-seat"
  | "coffee-table"
  | "cabinet"
  | "locker"
  | "locker-bank"
  | "bookshelf"
  | "shelf-grid"
  | "whiteboard"
  | "screen"
  | "plant"
  | "plant-tree"
  | "plant-palm"
  | "plant-spiky"
  | "planter"
  | "green-wall"
  | "printer"
  | "appliance"
  | "water"
  | "fridge"
  | "island"
  | "partition"
  | "glass"
  | "acoustic"
  | "booth"
  | "pod"
  | "counter"
  | "stool"
  | "sink"
  | "bin"
  | "lamp"
  | "pendant"
  | "pendant-linear"
  | "rug"
  | "rug-round"
  | "art"
  | "logo-wall"
  | "coat-rack"
  | "bowl"
  | "ping-pong"
  | "foosball"
  | "toilet"
  | "elevator"
  | "stairs"
  | "box";

export interface ObjectDef {
  /** 稳定的 key；显示名在 objects 词典里，用 objectName(key, t) 取 */
  key: string;
  category: ObjectCategory;
  w: number;
  d: number;
  h: number;
  glyph: GlyphKind;
  resizable?: boolean;
  /** 安放方式，缺省 floor */
  mount?: Mount;
  /** 台面高度（cm）：table 类物件可以放在上面 */
  surface?: number;
  /** wall / ceiling：下沿离地高度（cm），更矮的落地家具可以放在它下面 */
  elevation?: number;
  /** L 形物件的缺角（占地的比例 [x, y, w, h]，原点左上、未旋转）：缺角里可以放别的东西 */
  notch?: [number, number, number, number];
  model: { kind: "procedural"; spec: ObjectSpec } | { kind: "glb"; url: string; scale?: number };
}

/** 物件库分类的顺序（显示名用 categoryName(c, t)）。 */
export const CATEGORIES: ObjectCategory[] = ["desk", "seating", "table", "storage", "office", "kitchen", "plant", "lighting", "decor", "leisure", "partition", "building"];

type ObjectsT = TranslatorFor<"objects">;
/** 内置物件的显示名（当前语言）；不认识的 key 原样返回。t = useT("objects") / getT("objects")。 */
export function objectName(key: string, t: ObjectsT): string {
  return t.maybe(`catalog.${key}`) ?? key;
}
/** 物件库分类名；seat / custom 是物件库面板里的工位与自定义分组。 */
export function categoryName(category: ObjectCategory | "seat" | "custom", t: ObjectsT): string {
  return t(`categories.${category}`);
}
/** 工位预设名。 */
export function seatPresetName(style: SeatStyle, t: ObjectsT): string {
  return t(`seatPresets.${style}`);
}

const p = (key: string, category: ObjectCategory, w: number, d: number, h: number, glyph: GlyphKind, color = "$desk", resizable = false): ObjectDef => ({
  key,
  category,
  w,
  d,
  h,
  glyph,
  resizable,
  model: { kind: "procedural", spec: boxSpec(key, w, d, h, color) },
});
/** 带台面（上面可以放桌面物件） */
const top = (def: ObjectDef, surface = def.h): ObjectDef => ({ ...def, surface });
/** 非落地的安放方式 */
const mounted = (mount: Exclude<Mount, "floor">, def: ObjectDef, elevation?: number): ObjectDef => ({ ...def, mount, ...(elevation !== undefined ? { elevation } : {}) });

export const CATALOG: ObjectDef[] = [
  // 工位与桌
  top(p("desk-straight", "desk", 120, 60, 74, "desk")),
  top(p("desk-l", "desk", 160, 160, 74, "desk-l")),
  top(p("standing-desk", "desk", 140, 70, 105, "desk-standing")),
  top(p("bench-desk", "desk", 240, 140, 110, "bench-desk"), 74),
  // 座椅
  p("chair", "seating", 55, 55, 95, "chair", "$chair"),
  p("meeting-chair", "seating", 55, 55, 85, "chair", "$fabric"),
  p("sofa-2", "seating", 160, 85, 85, "sofa", "$fabric"),
  p("sofa-3", "seating", 220, 85, 85, "sofa", "$fabric"),
  { ...p("sofa-sectional", "seating", 280, 200, 85, "sofa-l", "$fabric"), notch: [0, 0.46, 0.664, 0.54] },
  p("armchair", "seating", 85, 85, 85, "armchair", "$fabric"),
  p("lounge-chair", "seating", 80, 85, 80, "lounge-chair", "$wood"),
  p("bean-bag", "seating", 90, 90, 70, "beanbag", "$fabric"),
  p("ottoman", "seating", 50, 50, 42, "stool", "$fabric"),
  top(p("booth-seat", "seating", 130, 170, 110, "booth-seat", "$wood"), 75),
  p("stool", "seating", 40, 40, 75, "stool", "$chair"),
  p("bar-stool", "seating", 45, 45, 100, "stool", "$wood"),
  // 桌几
  top(p("meeting-table-6", "table", 240, 120, 75, "table-rect", "$wood")),
  top(p("meeting-table-8", "table", 300, 120, 75, "table-rect", "$wood")),
  top(p("round-table-4", "table", 120, 120, 75, "table-round", "$wood")),
  top(p("dining-table", "table", 180, 90, 75, "table-rect", "$wood")),
  top(p("bar-table", "table", 120, 60, 105, "table-rect", "$wood", true)),
  top(p("coffee-table", "table", 100, 60, 45, "coffee-table", "$wood")),
  top(p("coffee-table-round", "table", 90, 90, 40, "table-round", "$wood")),
  top(p("side-table", "table", 45, 45, 55, "table-round", "$wood")),
  // 储物
  top(p("cabinet", "storage", 90, 45, 180, "cabinet", "$frame")),
  top(p("credenza", "storage", 160, 45, 75, "cabinet", "$wood")),
  p("locker", "storage", 40, 50, 180, "locker", "$metal"),
  p("locker-bank", "storage", 120, 50, 190, "locker-bank", "$metal"),
  p("bookshelf", "storage", 120, 35, 200, "bookshelf", "$wood"),
  p("shelf-open", "storage", 120, 35, 160, "shelf-grid", "$wood"),
  top(p("pedestal", "storage", 40, 50, 60, "cabinet", "$frame")),
  // 办公设备
  mounted("table", p("monitor", "office", 55, 20, 50, "monitor", "$frame")),
  mounted("table", p("dual-monitor", "office", 110, 26, 52, "monitor-dual", "$frame")),
  mounted("table", p("laptop", "office", 34, 24, 22, "laptop", "$metal")),
  p("whiteboard", "office", 180, 50, 190, "whiteboard", "$frame", true),
  p("tv-screen", "office", 160, 45, 180, "screen", "$screen", true),
  p("meeting-tv", "office", 200, 55, 190, "screen", "$screen"),
  p("projector-screen", "office", 200, 12, 200, "screen", "$screen", true),
  p("printer", "office", 60, 60, 110, "printer", "$metal"),
  p("copier", "office", 110, 65, 115, "printer", "$desk"),
  top(p("reception-counter", "office", 240, 80, 110, "counter", "$wood", true)),
  p("air-conditioner", "office", 50, 35, 180, "box", "$desk"),
  // 茶水与卫浴
  top(p("kitchen-counter", "kitchen", 180, 60, 110, "sink", "$wood", true), 90),
  top(p("kitchen-island", "kitchen", 240, 100, 92, "island", "$stone", true)),
  top(p("coffee-station", "kitchen", 120, 60, 133, "counter", "$wood"), 90),
  mounted("table", p("coffee-machine", "kitchen", 40, 45, 50, "appliance", "$frame")),
  mounted("table", p("microwave", "kitchen", 50, 38, 30, "appliance", "$metal")),
  mounted("table", p("fruit-bowl", "kitchen", 30, 30, 15, "bowl", "$stone")),
  p("water-dispenser", "kitchen", 35, 35, 130, "water", "$metal"),
  p("fridge", "kitchen", 60, 65, 180, "fridge", "$metal"),
  p("vending-machine", "kitchen", 90, 75, 190, "fridge", "$fabric"),
  top(p("sink-counter", "kitchen", 120, 60, 115, "sink", "$desk"), 90),
  p("toilet", "kitchen", 45, 72, 80, "toilet", "$desk"),
  // 绿植
  p("plant", "plant", 60, 60, 150, "plant", "$leaf"),
  p("plant-small", "plant", 30, 30, 50, "plant", "$leaf"),
  p("plant-tree", "plant", 60, 60, 210, "plant-tree", "$leaf"),
  p("plant-palm", "plant", 70, 70, 170, "plant-palm", "$leaf"),
  p("snake-plant", "plant", 40, 40, 95, "plant-spiky", "$leaf"),
  p("planter-box", "plant", 160, 40, 90, "planter", "$wood", true),
  p("green-wall", "plant", 200, 12, 220, "green-wall", "$leaf", true),
  mounted("table", p("plant-trailing", "plant", 26, 26, 30, "plant", "$leaf")),
  mounted("table", p("vase", "plant", 18, 18, 40, "plant", "$stone")),
  // 灯具
  p("floor-lamp", "lighting", 45, 45, 175, "lamp", "$desk"),
  p("floor-lamp-tripod", "lighting", 55, 55, 160, "lamp", "$wood"),
  mounted("table", p("desk-lamp", "lighting", 20, 24, 42, "lamp", "$frame")),
  mounted("ceiling", p("pendant-light", "lighting", 50, 50, 240, "pendant", "$frame"), 140),
  mounted("ceiling", p("pendant-linear", "lighting", 160, 20, 240, "pendant-linear", "$frame", true), 170),
  // 装饰
  mounted("flat", p("rug", "decor", 200, 140, 1, "rug", "$fabric", true)),
  mounted("flat", p("rug-round", "decor", 200, 200, 1, "rug-round", "$fabric", true)),
  mounted("wall", p("wall-art", "decor", 120, 6, 195, "art", "$frame"), 115),
  p("logo-wall", "decor", 300, 30, 250, "logo-wall", "$wood", true),
  p("coat-rack", "decor", 50, 50, 180, "coat-rack", "$wood"),
  p("trash-bin", "decor", 36, 36, 64, "bin", "$metal"),
  p("recycling-station", "decor", 116, 36, 64, "cabinet", "$metal"),
  // 休闲娱乐
  p("ping-pong", "leisure", 274, 153, 91, "ping-pong", "$accent"),
  p("foosball", "leisure", 140, 75, 95, "foosball", "$wood"),
  // 隔断
  p("partition", "partition", 120, 30, 150, "partition", "$frame", true),
  p("glass-partition", "partition", 200, 8, 220, "glass", "$glass", true),
  p("acoustic-panel", "partition", 120, 6, 220, "acoustic", "$fabric", true),
  p("phone-booth", "partition", 110, 110, 220, "booth", "$frame"),
  p("focus-pod", "partition", 220, 160, 230, "pod", "$frame"),
  // 建筑构件
  p("elevator", "building", 220, 240, 240, "elevator", "$metal", true),
  p("stairs-straight", "building", 120, 480, 290, "stairs", "$desk", true),
  p("stairs-u", "building", 260, 560, 300, "stairs", "$desk", true),
  p("custom", "decor", 100, 100, 100, "box", "$frame", true),
];

export const CATALOG_BY_KEY: Record<string, ObjectDef> = Object.fromEntries(CATALOG.map((d) => [d.key, d]));

/** 物件的 3D 规格：优先用精细规格，没有则用占位盒。 */
export function specFor(def: ObjectDef): ObjectSpec {
  const rich = PROP_SPECS[def.key];
  if (rich) return rich;
  return def.model.kind === "procedural" ? def.model.spec : boxSpec(def.key, def.w, def.d, def.h, "$desk");
}

export function catalogDef(typeKey: string): ObjectDef {
  return CATALOG_BY_KEY[typeKey] ?? CATALOG_BY_KEY.custom;
}

/** 物件库里的工位预设（放置的是座位，不是物件） */
export interface SeatPreset {
  /** 显示名用 seatPresetName(style, t) */
  style: SeatStyle;
  w: number;
  h: number;
}
export const SEAT_PRESETS: SeatPreset[] = [
  { style: "desk-basic", w: 120, h: 60 },
  { style: "desk-l", w: 160, h: 120 },
  { style: "desk-l-left", w: 160, h: 120 },
  { style: "bench", w: 140, h: 70 },
];
export const SEAT_PRESET_BY_STYLE: Record<SeatStyle, SeatPreset> = Object.fromEntries(SEAT_PRESETS.map((p) => [p.style, p])) as Record<SeatStyle, SeatPreset>;
