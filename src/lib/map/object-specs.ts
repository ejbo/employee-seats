/**
 * 内置的参数化 3D 规格（ObjectSpec DSL）：工位部件、物件库道具、楼梯 / 电梯构件。
 * 坐标：cm，y 向上，原点在脚印中心的地面；part.pos 是部件中心；正面朝 +z。
 */
import type { ObjectSpec, Part } from "./object-spec";
import type { SeatStyle } from "./types";
import { elevatorPlan, FLOOR_TO_FLOOR, stairPlan } from "./fixtures";

const box = (size: Part["size"], pos: NonNullable<Part["pos"]>, color: string, extra: Partial<Part> = {}): Part => ({ shape: "box", size, pos, color, ...extra });
const soft = (size: Part["size"], pos: NonNullable<Part["pos"]>, color: string, extra: Partial<Part> = {}): Part => ({ shape: "rbox", size, pos, color, ...extra });
const cyl = (r: number, h: number, pos: NonNullable<Part["pos"]>, color: string, extra: Partial<Part> = {}): Part => ({ shape: "cylinder", size: [r * 2, h, r * 2], pos, color, ...extra });
const ball = (size: Part["size"], pos: NonNullable<Part["pos"]>, color: string, extra: Partial<Part> = {}): Part => ({ shape: "sphere", size, pos, color, ...extra });
const spec = (id: string, w: number, d: number, height: number, parts: Part[]): ObjectSpec => ({ id, footprint: [w, d], height, parts });
const feet = (w: number, d: number, h: number): Part[] => [-1, 1].flatMap((x) => [-1, 1].map((z) => soft([4, h, 4], [x * (w / 2 - 7), h / 2, z * (d / 2 - 7)], "$metal")));

/**
 * L 形桌的比例：主桌面深度占总深度的 main，侧翼宽度占总宽度的 wing。
 * 工位（座位）用 L_SEAT，物件库的 L 形桌用 L_PROP；2D 符号与 3D 规格共用。
 */
export interface LDeskRatio {
  main: number;
  wing: number;
}
export const L_SEAT: LDeskRatio = { main: 0.55, wing: 0.45 };
export const L_PROP: LDeskRatio = { main: 0.4, wing: 0.4 };

/**
 * L 形桌面轮廓（2D 局部坐标：原点左上角，y 向下 = 3D 的 +z）。
 * 主桌面在上沿（显示器一侧），侧翼在右（wingRight）或左，伸到下沿；人坐在另一侧的缺口里。
 */
export function lDeskOutline(w: number, d: number, wingRight: boolean, r: LDeskRatio = L_SEAT): [number, number][] {
  const md = d * r.main;
  const ww = w * r.wing;
  return wingRight
    ? [
        [0, 0],
        [w, 0],
        [w, d],
        [w - ww, d],
        [w - ww, md],
        [0, md],
      ]
    : [
        [0, 0],
        [w, 0],
        [w, md],
        [ww, md],
        [ww, d],
        [0, d],
      ];
}

const DESK_TOP_Y = 72;
const leg = (x: number, z: number): Part => soft([4, 70, 4], [x, 35, z], "$metal");

/**
 * 工位桌：桌面 + 横梁 + 挡板 + 金属腿；座位朝向：椅子在 +z（2D 里的下方）。
 * L 桌的侧翼在脚印之内（与 2D 符号同一轮廓 lDeskOutline）。
 */
export function deskSpec(style: SeatStyle, w: number, d: number, ratio: LDeskRatio = L_SEAT): ObjectSpec {
  if (style === "desk-l" || style === "desk-l-left") {
    const sx = style === "desk-l" ? 1 : -1;
    const md = d * ratio.main;
    const ww = w * ratio.wing;
    const wd = d - md;
    const mainZ = -d / 2 + md / 2;
    const wingX = sx * (w / 2 - ww / 2);
    const wingZ = -d / 2 + md + wd / 2;
    const parts: Part[] = [
      soft([w, 4, md], [0, DESK_TOP_Y, mainZ], "$desk", { name: "top" }),
      // 侧翼伸进主桌面下 2cm、顶面低 0.2cm：接缝不露缝也不 z-fighting
      soft([ww, 4, wd + 2], [wingX, DESK_TOP_Y - 0.2, wingZ - 1], "$desk", { name: "wing" }),
      box([w - 12, 5, 3], [0, 66, -d / 2 + 8], "$metal"),
      box([w - 18, 22, 2], [0, 56, -d / 2 + 5], "$frame", { name: "modesty" }),
      cyl(3, 0.4, [-sx * (w / 2 - 16), 74.2, -d / 2 + 10], "$metal"),
      // 腿：主桌面两个后角 + 缺口一侧的前角 + 侧翼两个前角
      leg(-(w / 2 - 7), -d / 2 + 7),
      leg(w / 2 - 7, -d / 2 + 7),
      leg(-sx * (w / 2 - 7), -d / 2 + md - 7),
      leg(sx * (w / 2 - 7), d / 2 - 7),
      leg(sx * (w / 2 - ww + 7), d / 2 - 7),
    ];
    return spec(`desk:${style}:${w}x${d}:${ratio.main}/${ratio.wing}`, w, d, 74, parts);
  }
  const parts: Part[] = [
    soft([w, 4, d], [0, DESK_TOP_Y, 0], "$desk", { name: "top" }),
    box([w - 12, 5, 3], [0, 66, -d / 2 + 8], "$metal"),
    ...feet(w, d, 70),
    box([w - 18, 22, 2], [0, 56, -d / 2 + 5], "$frame", { name: "modesty" }),
    cyl(3, 0.4, [w / 2 - 16, 74.2, -d / 2 + 10], "$metal"),
  ];
  if (style === "bench") parts.push(soft([w - 4, 28, 3], [0, 88, -d / 2 + 2], "$fabric"), box([w - 2, 2, 4], [0, 75, -d / 2 + 2], "$metal"));
  return spec(`desk:${style}:${w}x${d}`, w, d, style === "bench" ? 102 : 74, parts);
}

/** 工位上各件东西的摆放（cm，桌面中心为原点，+z = 椅子一侧 / 2D 的下方）。 */
export interface SeatLayout {
  chair: [number, number];
  monitor: [number, number];
  keyboard: [number, number];
  plant: [number, number];
  /** 名牌：贴在桌面上，宽 w（高 w / 2） */
  plate: { x: number; z: number; w: number };
  /** 命中盒（桌 + 椅）：中心 z 与深度 */
  hit: { z: number; d: number };
}

/**
 * 直桌 / 长条桌：椅子在桌外（+z），显示器、键盘、名牌都在桌面中线上。
 * L 形桌：人坐在缺口里，正对主桌面；名牌放在侧翼上，整套都不出脚印。
 */
export function seatLayout(style: SeatStyle, w: number, d: number): SeatLayout {
  if (style === "desk-l" || style === "desk-l-left") {
    const sx = style === "desk-l" ? 1 : -1;
    const md = d * L_SEAT.main;
    const ww = w * L_SEAT.wing;
    const wd = d - md;
    const nx = -sx * (ww / 2); // 缺口中线
    const wingX = sx * (w / 2 - ww / 2);
    return {
      chair: [nx, -d / 2 + md + 22],
      monitor: [nx, -d / 2 + 12],
      keyboard: [nx - 4, -d / 2 + md - 12],
      plant: [sx * (w / 2 - 14), -d / 2 + 14],
      plate: { x: wingX, z: -d / 2 + md + wd / 2, w: Math.min(ww * 0.9, wd * 1.8, 110) },
      hit: { z: 0, d },
    };
  }
  return {
    chair: [0, d / 2 + 28],
    monitor: [0, -d / 2 + 12],
    keyboard: [-4, d * 0.12],
    plant: [-w / 2 + 14, -d / 2 + 14],
    plate: { x: 0, z: d * 0.12, w: Math.min(w * 0.85, 110) },
    hit: { z: 25, d: d + 50 },
  };
}

export const MONITOR = spec("monitor", 55, 20, 50, [
  soft([24, 2, 16], [0, 75, 0], "$metal"), box([4, 20, 4], [0, 85, -2], "$metal"),
  soft([55, 33, 4], [0, 107, 0], "$frame"), box([50, 28, 0.5], [0, 107.5, 2.2], "$screen"),
  box([15, 1, 0.6], [-13, 116, 2.6], "#91b9c6"), box([22, 1, 0.6], [-9, 112, 2.6], "#6d909f"), ball([1, 1, 1], [23, 93, 2.3], "#93cba7"),
]);
export const KEYBOARD = spec("keyboard", 56, 16, 3, [soft([40, 2, 14], [0, 75, 0], "$frame"), ...[-4, 0, 4].map((z) => box([34, 0.4, 1.5], [0, 76.2, z], "$metal")), soft([14, 0.5, 18], [30, 74.3, 0], "$fabric"), ball([6, 3, 10], [30, 76, 0], "$desk")]);
/** 五星轮办公椅：座垫 + 靠背（部门色）+ 立柱 + 五星脚。正面朝 +z（靠背在 -z），与 2D 符号一致；摆到工位时转 180° 面向桌子。 */
export const CHAIR = spec("chair", 55, 55, 95, [
  soft([46, 7, 44], [0, 46, 0], "$chair", { name: "seat" }), soft([43, 39, 7], [0, 70, -20], "$chair", { rot: [0.1, 0, 0], name: "back" }),
  soft([31, 3, 1.5], [0, 68, -15.5], "$fabric"), cyl(3, 37, [0, 24, 0], "$metal"), cyl(5, 10, [0, 10, 0], "$frame"),
  ...[0, 72, 144, 216, 288].flatMap((deg) => { const a = deg * Math.PI / 180; return [soft([24, 3, 4], [Math.cos(a) * 11, 5, Math.sin(a) * 11], "$metal", { rot: [0, -a, 0] }), ball([6, 6, 6], [Math.cos(a) * 23, 3, Math.sin(a) * 23], "$frame")]; }),
  ...[-1, 1].flatMap((side) => [box([3, 16, 3], [side * 24, 54, -9], "$metal"), soft([5, 4, 22], [side * 24, 63, -5], "$frame")]),
]);
export const PLANT_SMALL = spec("plant-small", 16, 16, 30, [cyl(7, 12, [0, 80, 0], "$pot"), cyl(6, 1, [0, 86, 0], "#68513c"), ball([15, 18, 15], [0, 95, 0], "$leaf"), ball([9, 15, 9], [4, 99, 2], "#86af7e")]);


/** 一个完整工位（桌 + 显示器 + 椅子）合成一个规格：物件库缩略图用，与 3D 视图里的摆法一致。 */
export function workstationSpec(style: SeatStyle, w: number, d: number): ObjectSpec {
  const desk = deskSpec(style, w, d);
  const lay = seatLayout(style, w, d);
  // 椅子转 180°（面朝桌子）
  const chair = CHAIR.parts.map<Part>((p) => {
    const [x, y, z] = p.pos ?? [0, 0, 0];
    return { ...p, pos: [-x + lay.chair[0], y, -z + lay.chair[1]], rot: [-(p.rot?.[0] ?? 0), (p.rot?.[1] ?? 0) + Math.PI, p.rot?.[2] ?? 0] };
  });
  const monitor = MONITOR.parts.map<Part>((p) => {
    const [x, y, z] = p.pos ?? [0, 0, 0];
    return { ...p, pos: [x + lay.monitor[0], y, z + lay.monitor[1]] };
  });
  const depth = Math.max(d, d / 2 + lay.chair[1] + 28);
  return { id: `workstation:${style}:${w}x${d}`, footprint: [w, depth], height: 110, parts: [...desk.parts, ...monitor, ...chair] };
}

function table(id: string, w: number, d: number, h: number, round = false): ObjectSpec {
  const parts = round ? [cyl(w / 2, 4, [0, h - 2, 0], "$wood"), cyl(7, h - 6, [0, (h - 6) / 2 + 2, 0], "$metal"), cyl(w * 0.29, 3, [0, 1.5, 0], "$frame")] : [soft([w, 5, d], [0, h - 2.5, 0], "$wood"), ...feet(w - 10, d - 8, h - 5), box([w - 28, 6, 5], [0, h - 12, 0], "$metal")];
  if (h > 60 && w > 150) parts.push(soft([25, 0.6, 10], [0, h + 0.3, 0], "$frame"), box([14, 0.3, 1], [0, h + 0.7, 0], "$metal"));
  return spec(id, w, d, h, parts);
}
function sofa(id: string, w: number, seats: number): ObjectSpec {
  const inner = w - 28, cw = inner / seats;
  const parts = [soft([w, 20, 79], [0, 25, 0], "$fabric"), ...feet(w, 80, 15), soft([w - 4, 48, 16], [0, 60, -33], "$fabric"), ...[-1, 1].map((s) => soft([14, 35, 81], [s * (w / 2 - 7), 46, 0], "$fabric"))];
  for (let i = 0; i < seats; i++) { const x = -inner / 2 + cw * (i + 0.5); parts.push(soft([cw - 3, 13, 57], [x, 40, 7], "$chair"), soft([cw - 3, 33, 12], [x, 63, -22], "$chair", { rot: [-0.13, 0, 0] })); }
  parts.push(soft([25, 25, 10], [-inner / 2 + 19, 57, -10], "#c69270", { rot: [0, 0, -0.18] }));
  return spec(id, w, 85, 85, parts);
}
function cabinet(id: string, w: number, d: number, h: number, doors = 2): ObjectSpec {
  const parts = [soft([w, h - 6, d], [0, h / 2 + 3, 0], "$wood"), box([w - 8, 6, d - 8], [0, 3, 0], "$frame")];
  for (let i = 0; i < doors; i++) { const cw = w / doors, x = -w / 2 + cw * (i + 0.5); parts.push(soft([cw - 2, h - 10, 2], [x, h / 2 + 3, d / 2 - 1], "$desk"), soft([2, 13, 3], [x + cw / 2 - 7, h * 0.5, d / 2 + 0.5], "$metal")); if (doors === 1) for (let j = 0; j < 3; j++) parts.push(box([cw * 0.55, 1, 0.6], [x, h - 15 - j * 4, d / 2 + 0.2], "$metal")); }
  return spec(id, w, d, h, parts);
}
function shelf(): ObjectSpec {
  const parts = [box([4, 200, 35], [-58, 100, 0], "$wood"), box([4, 200, 35], [58, 100, 0], "$wood"), box([112, 192, 2], [0, 100, -16], "$frame")];
  const colors = ["#8eaaa0", "#cfaa7f", "#748b9e", "#d4c9b5", "#ad7d72"];
  for (let i = 0; i < 6; i++) { parts.push(box([120, 3, 35], [0, 2 + i * 39, 0], "$wood")); if (i < 5) for (let j = 0; j < 7; j++) parts.push(soft([9 + j % 3, 23 + j % 4 * 3, 23], [-46 + j * 14, 16 + i * 39 + j % 4 * 1.5, 2], colors[(i + j) % colors.length])); }
  return spec("bookshelf", 120, 35, 200, parts);
}
const counter = (id: string, w = 120): ObjectSpec => spec(id, w, 60, 90, [soft([w, 83, 56], [0, 45, 0], "$wood"), box([w - 10, 7, 50], [0, 3.5, 0], "$frame"), soft([w, 5, 60], [0, 87.5, 0], "$desk"), ...[-1, 1].map((s) => soft([w / 2 - 3, 75, 2], [s * w / 4, 47, 28], "$desk")), ...[-1, 1].map((s) => box([14, 2, 3], [s * w / 4, 76, 30], "$metal"))]);
const bin = (id: string, accent: string): ObjectSpec => spec(id, 36, 36, 64, [soft([32, 54, 32], [0, 28, 0], "$metal"), soft([36, 8, 36], [0, 58, 0], accent), soft([22, 1, 15], [0, 62.5, 0], "$frame"), box([12, 9, 1], [0, 36, 16.5], accent), soft([15, 2, 7], [0, 3, 17], "$frame")]);

/** 楼梯（物件库预览用；楼层里由 fixtures 画，带扶手和剖切） */
function stairsSpec(id: string, w: number, d: number, h: number, switchback: boolean): ObjectSpec {
  const plan = stairPlan(w, d, { switchback });
  const parts: Part[] = [];
  for (const f of plan?.flights ?? []) {
    for (const s of f.steps) {
      const t = Math.min(s.top, 32);
      parts.push(box([s.w, t, s.h], [s.x + s.w / 2, s.top - t / 2, s.y + s.h / 2], "$desk"), box([s.w, 1.5, 3], [s.x + s.w / 2, s.top + 0.5, s.nose + (f.dir === -1 ? -1.5 : 1.5)], "$metal"));
    }
  }
  for (const l of plan?.landings ?? []) parts.push(box([l.w, 14, l.h], [l.x + l.w / 2, l.top - 7, l.y + l.h / 2], "$desk"));
  return spec(id, w, d, h, parts);
}

/** 电梯：井道 + 轿厢 + 中分门（预览用；楼层里由 fixtures 画，带开关门动画） */
function elevatorSpec(w: number, d: number, h: number): ObjectSpec {
  const plan = elevatorPlan(w, d);
  const t = 10, half = plan.doorW / 2, side = (w / 2 - half);
  return spec("elevator", w, d, h, [
    box([w, h, t], [0, h / 2, -d / 2 + t / 2], "$frame"),
    ...[-1, 1].map((sgn) => box([t, h, d], [sgn * (w / 2 - t / 2), h / 2, 0], "$frame")),
    ...[-1, 1].map((sgn) => box([side, h, t], [sgn * (half + side / 2), h / 2, d / 2 - t / 2], "$frame")),
    box([plan.doorW, h - 215, t], [0, 215 + (h - 215) / 2, d / 2 - t / 2], "$frame"),
    box([plan.car.w, 4, plan.car.h], [0, 2, plan.car.y + plan.car.h / 2], "$metal"),
    ...[-1, 1].map((sgn) => box([half - 1, 210, 3], [sgn * half / 2, 105, d / 2 - t - 2], "$metal")),
    box([12, 6, 2], [half + 18, 120, d / 2 + 1], "#34d399"),
  ]);
}

export const PROP_SPECS: Record<string, ObjectSpec> = {
  "desk-straight": deskSpec("desk-basic", 120, 60), "desk-l": deskSpec("desk-l", 160, 160, L_PROP), chair: CHAIR,
  monitor: { ...MONITOR, parts: MONITOR.parts.map((p) => ({ ...p, pos: [p.pos![0], p.pos![1] - 74, p.pos![2]] })) },
  "meeting-table-6": table("meeting-table-6", 240, 120, 75), "meeting-table-8": table("meeting-table-8", 300, 120, 75), "round-table-4": table("round-table-4", 120, 120, 75, true),
  "sofa-2": sofa("sofa-2", 160, 2), "sofa-3": sofa("sofa-3", 220, 3), armchair: sofa("armchair", 85, 1), "coffee-table": table("coffee-table", 100, 60, 45),
  cabinet: cabinet("cabinet", 90, 45, 180), locker: cabinet("locker", 40, 50, 180, 1), bookshelf: shelf(),
  whiteboard: spec("whiteboard", 180, 50, 190, [soft([180, 115, 5], [0, 130, 0], "$metal"), box([172, 107, 1], [0, 130, 3], "$desk"), box([160, 3, 10], [0, 71, 4], "$metal"), ...[-1, 1].flatMap((s) => [box([4, 72, 4], [s * 74, 36, 0], "$metal"), soft([8, 4, 50], [s * 74, 3, 0], "$frame")]), box([35, 2, 0.4], [-45, 155, 3.7], "#6a968c"), box([55, 2, 0.4], [-35, 145, 3.7], "#9aafba"), box([26, 2, 0.4], [45, 126, 3.7], "#c69477")]),
  "tv-screen": spec("tv-screen", 160, 45, 180, [soft([160, 91, 5], [0, 134, 0], "$frame"), box([150, 81, 0.6], [0, 135, 3], "$screen"), box([58, 2, 0.8], [-32, 151, 3.5], "#7caaa9"), box([85, 2, 0.8], [-18, 142, 3.5], "#9caebe"), box([7, 100, 6], [0, 50, -2], "$metal"), soft([85, 4, 45], [0, 2, 0], "$metal")]),
  plant: spec("plant", 60, 60, 150, [cyl(22, 40, [0, 20, 0], "$pot"), cyl(20, 2, [0, 41, 0], "#654b36"), cyl(3, 68, [0, 73, 0], "$wood"), ...[0, 1, 2, 3, 4].map((i) => { const a = i * 2.4; return ball([28, 55, 23], [Math.cos(a) * 13, 85 + i * 9, Math.sin(a) * 13], i % 2 ? "#87ae79" : "$leaf", { rot: [0, a, 0.35] }); })]),
  printer: spec("printer", 60, 60, 110, [soft([58, 86, 57], [0, 46, 0], "$desk"), box([50, 5, 50], [0, 4, 0], "$frame"), soft([60, 12, 58], [0, 94, 0], "$frame"), soft([50, 8, 46], [0, 104, -4], "$desk"), box([46, 2, 1], [0, 30, 29], "$metal"), box([46, 2, 1], [0, 53, 29], "$metal"), box([30, 10, 2], [0, 75, 29], "$frame"), soft([17, 7, 12], [17, 100, 22], "$screen", { rot: [0.25, 0, 0] }), box([26, 0.5, 17], [0, 80, 22], "$desk")]),
  "water-dispenser": spec("water-dispenser", 35, 35, 130, [soft([35, 98, 35], [0, 49, 0], "$desk"), soft([23, 32, 2], [0, 66, 17], "$frame"), box([25, 3, 10], [0, 48, 16], "$metal"), ...[-1, 1].map((s) => soft([5, 5, 5], [s * 7, 76, 17], s === 1 ? "#bc776b" : "#7dabc5")), cyl(12, 29, [0, 113.5, 0], "$glass"), cyl(8, 3, [0, 129, 0], "$metal"), box([17, 1, 1], [0, 26, 18], "$metal")]),
  fridge: spec("fridge", 60, 65, 180, [soft([60, 180, 63], [0, 90, 0], "$metal"), soft([56, 55, 3], [0, 150, 31], "$desk"), soft([56, 117, 3], [0, 61, 31], "$desk"), soft([3, 30, 4], [23, 140, 33], "$frame"), soft([3, 40, 4], [23, 95, 33], "$frame")]),
  partition: spec("partition", 120, 30, 150, [soft([116, 140, 5], [0, 80, 0], "$fabric"), box([120, 3, 7], [0, 149, 0], "$metal"), ...[-1, 1].flatMap((s) => [box([4, 150, 6], [s * 58, 75, 0], "$metal"), soft([22, 3, 30], [s * 48, 1.5, 0], "$metal")])]),
  "phone-booth": spec("phone-booth", 110, 110, 220, [soft([110, 7, 110], [0, 3.5, 0], "$wood"), soft([110, 8, 110], [0, 216, 0], "$frame"), box([110, 210, 6], [0, 110, -52], "$fabric"), ...[-1, 1].flatMap((s) => [box([5, 212, 110], [s * 52.5, 110, 0], "$frame"), box([4, 205, 6], [s * 50, 110, 52], "$metal")]), box([94, 202, 2], [0, 110, 52], "$glass"), soft([3, 25, 4], [37, 103, 54], "$metal"), soft([96, 4, 40], [0, 106, -27], "$wood"), cyl(18, 5, [0, 66, 17], "$chair"), cyl(3, 61, [0, 33, 17], "$metal"), cyl(19, 3, [0, 7, 17], "$metal"), box([68, 2, 42], [0, 211, 0], "#f0dab0")]),
  "reception-counter": spec("reception-counter", 240, 80, 110, [soft([240, 104, 35], [0, 54, 20], "$wood"), soft([240, 5, 65], [0, 107.5, 7], "$desk"), soft([230, 4, 55], [0, 74, -10], "$desk"), ...[-1, 1].map((s) => box([8, 104, 76], [s * 116, 52, 0], "$wood")), box([210, 6, 1], [0, 28, 38], "$accent"), box([65, 18, 1], [0, 74, 38], "$desk")]),
  "trash-bin": bin("trash-bin", "$frame"),
  "recycling-station": spec("recycling-station", 116, 36, 64, ["#789d8a", "#7899b1", "#c6a575"].flatMap((color, i) => bin("bin", color).parts.map((p) => ({ ...p, pos: [p.pos![0] + (i - 1) * 40, p.pos![1], p.pos![2]] })))),
  "floor-lamp": spec("floor-lamp", 45, 45, 175, [cyl(20, 4, [0, 2, 0], "$metal"), cyl(2.5, 142, [0, 75, 0], "$metal"), cyl(22, 29, [0, 160, 0], "$desk"), cyl(20, 2, [0, 145, 0], "#ead2a1")]),
  "coffee-station": spec("coffee-station", 120, 60, 133, [...counter("counter").parts, soft([42, 38, 38], [-24, 111, 0], "$frame"), box([34, 25, 2], [-24, 114, 19], "$metal"), box([23, 12, 3], [-24, 105, 20], "$screen"), cyl(4, 6, [-30, 94, 18], "$desk"), cyl(4, 6, [-17, 94, 18], "$desk"), cyl(8, 17, [32, 98.5, -9], "$metal"), box([20, 2, 21], [31, 91, 16], "$wood"), cyl(4, 7, [31, 95, 16], "$desk")]),
  "vending-machine": spec("vending-machine", 90, 75, 190, [soft([90, 190, 75], [0, 95, 0], "$fabric"), box([64, 126, 3], [-8, 111, 37], "$frame"), ...[0, 1, 2, 3].flatMap((row) => [box([60, 3, 16], [-8, 62 + row * 29, 28], "$metal"), ...[0, 1, 2, 3].map((col) => soft([10, 19, 10], [-30 + col * 15, 73 + row * 29, 30], ["#b78e71", "#8bada0", "#c7b27c", "#859bb4"][(row + col) % 4]))]), box([64, 124, 1], [-8, 111, 39], "$glass"), soft([50, 15, 2], [-8, 27, 38], "$frame"), soft([14, 18, 2], [33, 130, 38], "$screen"), box([12, 3, 2], [33, 104, 38], "$metal"), box([66, 12, 2], [-8, 179, 38], "$desk")]),
  "sink-counter": spec("sink-counter", 120, 60, 115, [...counter("sink").parts, soft([48, 2, 37], [0, 91, 0], "$metal"), soft([40, 1, 29], [0, 92, 0], "$frame"), cyl(2.5, 23, [0, 102, -22], "$metal"), box([5, 4, 18], [0, 113, -15], "$metal"), cyl(4, 12, [42, 96, -10], "$pot")]),
  toilet: spec("toilet", 45, 72, 80, [soft([39, 68, 18], [0, 40, -27], "$desk"), soft([43, 5, 22], [0, 77.5, -27], "$desk"), ball([40, 32, 51], [0, 31, 10], "$desk"), soft([25, 28, 32], [0, 14, 8], "$desk"), ball([39, 5, 48], [0, 45, 10], "$metal"), ball([29, 5, 36], [0, 47, 10], "$desk"), cyl(3, 0.6, [10, 80.3, -27], "$metal")]),
  elevator: elevatorSpec(220, 240, 240),
  "stairs-straight": stairsSpec("stairs-straight", 120, 480, 290, false),
  "stairs-u": stairsSpec("stairs-u", 260, 560, FLOOR_TO_FLOOR, true),
  "meeting-chair": spec("meeting-chair", 55, 55, 85, [soft([47, 7, 46], [0, 46, 0], "$fabric"), soft([45, 36, 6], [0, 67, -21], "$fabric", { name: "back" }), ...feet(51, 50, 43)]),
  stool: spec("stool", 40, 40, 75, [cyl(18, 5, [0, 72.5, 0], "$chair", { segments: 24 }), cyl(2.5, 68, [0, 36, 0], "$metal"), cyl(12, 1.5, [0, 28, 0], "$metal", { segments: 24 }), cyl(17, 2, [0, 1, 0], "$metal", { segments: 24 })]),
  "bar-table": table("bar-table", 120, 60, 105),
  pedestal: spec("pedestal", 40, 50, 60, [
    soft([40, 54, 50], [0, 31, 0], "$frame"),
    ...[0, 1, 2].map((i) => box([36, 15, 1], [0, 14 + i * 17, 25.5], "$desk")),
    ...[0, 1, 2].map((i) => box([12, 1.5, 2], [0, 19 + i * 17, 26.5], "$metal")),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => ball([4, 4, 4], [sx * 16, 2, sz * 20], "$metal"))),
  ]),
  "kitchen-counter": spec("kitchen-counter", 180, 60, 110, [
    box([180, 86, 58], [0, 43, -1], "$wood"),
    box([182, 4, 60], [0, 88, 0], "$desk"),
    box([50, 2, 36], [-40, 90, 2], "$metal"),
    cyl(1.5, 20, [-40, 100, -18], "$metal"),
    box([2, 2, 14], [-40, 110, -12], "$metal"),
    ...[0, 1, 2].map((i) => box([56, 78, 1], [-60 + i * 60, 41, 28.5], "$desk")),
  ]),
  "plant-small": spec("plant-small", 30, 30, 50, [cyl(11, 20, [0, 10, 0], "$pot", { segments: 16 }), ball([28, 28, 28], [0, 32, 0], "$leaf", { segments: 10 }), ball([18, 18, 18], [6, 40, 3], "#86af7e", { segments: 8 })]),
  rug: spec("rug", 200, 140, 1, [box([200, 1, 140], [0, 0.5, 0], "$wood"), box([184, 1.2, 124], [0, 0.6, 0], "$fabric")]),
  "projector-screen": spec("projector-screen", 200, 12, 200, [soft([206, 8, 8], [0, 196, 0], "$frame"), box([200, 140, 0.5], [0, 122, 0], "$desk"), box([200, 2, 2], [0, 52, 0], "$frame")]),
  "air-conditioner": spec("air-conditioner", 50, 35, 180, [soft([50, 180, 35], [0, 90, 0], "$desk"), box([40, 30, 1], [0, 150, 17.6], "$frame"), box([12, 4, 1], [0, 120, 17.6], "$screen"), box([40, 50, 1], [0, 40, 17.6], "$metal")]),
  custom: spec("custom", 100, 100, 100, [soft([100, 100, 100], [0, 50, 0], "$desk")]),
};
