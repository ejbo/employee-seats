/**
 * 内置的参数化 3D 规格（ObjectSpec DSL）：工位部件与物件库道具。
 * 坐标：cm，y 向上，原点在脚印中心的地面；part.pos 是部件中心。
 */
import type { ObjectSpec, Part } from "./object-spec";
import type { SeatStyle } from "./types";

const box = (size: [number, number, number], pos: [number, number, number], color: Part["color"], extra: Partial<Part> = {}): Part => ({ shape: "box", size, pos, color, ...extra });
const rbox = (size: [number, number, number], pos: [number, number, number], color: Part["color"], radius = 2, extra: Partial<Part> = {}): Part => ({ shape: "rbox", size, pos, color, radius, ...extra });
const cyl = (r: number, h: number, pos: [number, number, number], color: Part["color"], extra: Partial<Part> = {}): Part => ({ shape: "cylinder", size: [r * 2, h, r * 2], pos, color, radius: r, ...extra });
const sphere = (r: number, pos: [number, number, number], color: Part["color"], extra: Partial<Part> = {}): Part => ({ shape: "sphere", size: [r * 2, r * 2, r * 2], pos, color, radius: r, ...extra });

const DESK_H = 74;
const TOP_T = 3;

/**
 * L 形桌的比例：主桌面深度占总深度的 main，侧翼宽度占总宽度的 wing。
 * 工位（座位）用 L_SEAT，物件库的 L 形桌用 L_PROP（与 deskCorner.glb 一致）；2D 符号与 3D 规格共用。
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

/** 工位桌：桌面 + 前挡板 + 两侧板；L 桌的侧翼在脚印之内（与 2D 符号同一轮廓）。座位朝向：椅子在 +z（2D 里的下方）。 */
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
      rbox([w, TOP_T, md], [0, DESK_H - TOP_T / 2, mainZ], "$desk", 1.5, { name: "top" }),
      // 侧翼伸进主桌面下 2cm、顶面低 0.2cm：接缝不露缝也不 z-fighting
      rbox([ww, TOP_T, wd + 2], [wingX, DESK_H - TOP_T / 2 - 0.2, wingZ - 1], "$desk", 1.5, { name: "wing" }),
      box([w - 4, DESK_H - 12, 2], [0, (DESK_H - 12) / 2, -d / 2 + 2], "$frame", { name: "modesty" }),
      // 外侧板贯通主桌面 + 侧翼；内侧板只撑主桌面；侧翼靠缺口一侧再立一块
      box([2, DESK_H - 4, d - 6], [sx * (w / 2 - 2), (DESK_H - 4) / 2, 0], "$frame"),
      box([2, DESK_H - 4, md - 6], [-sx * (w / 2 - 2), (DESK_H - 4) / 2, mainZ], "$frame"),
      box([2, DESK_H - 4, wd - 4], [sx * (w / 2 - ww + 1), (DESK_H - 4) / 2, wingZ + 1], "$frame"),
    ];
    return { id: `desk:${style}:${w}x${d}:${ratio.main}/${ratio.wing}`, footprint: [w, d], height: DESK_H, parts };
  }
  const parts: Part[] = [
    rbox([w, TOP_T, d], [0, DESK_H - TOP_T / 2, 0], "$desk", 1.5, { name: "top" }),
    box([w - 4, DESK_H - 12, 2], [0, (DESK_H - 12) / 2, -d / 2 + 2], "$frame", { name: "modesty" }),
    box([2, DESK_H - 4, d - 6], [-w / 2 + 2, (DESK_H - 4) / 2, 0], "$frame"),
    box([2, DESK_H - 4, d - 6], [w / 2 - 2, (DESK_H - 4) / 2, 0], "$frame"),
  ];
  if (style === "bench") {
    // 长条工位：中间加一道矮隔板
    parts.push(box([w, 30, 2], [0, DESK_H + 15, -d / 2 + 1], "$fabric"));
  }
  return { id: `desk:${style}:${w}x${d}`, footprint: [w, d], height: DESK_H, parts };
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

export const MONITOR: ObjectSpec = {
  id: "monitor",
  footprint: [55, 20],
  height: 45,
  parts: [
    cyl(9, 1.5, [0, DESK_H + 0.75, 0], "$metal"),
    box([3, 18, 2], [0, DESK_H + 10, 0], "$metal"),
    rbox([55, 33, 2.5], [0, DESK_H + 33, 0], "$frame", 1.5),
    box([50, 28, 0.6], [0, DESK_H + 33, 1.6], "$screen", { name: "screen" }),
  ],
};

export const KEYBOARD: ObjectSpec = {
  id: "keyboard",
  footprint: [42, 14],
  height: 2,
  parts: [rbox([42, 1.8, 14], [0, DESK_H + 0.9, 0], "$frame", 0.8), box([12, 1, 8], [30, DESK_H + 0.5, 0], "$frame")],
};

/** 五星轮办公椅：座垫 + 靠背（部门色）+ 立柱 + 五星脚。正面朝 +z（靠背在 -z），与 chairDesk.glb、2D 符号一致。 */
export const CHAIR: ObjectSpec = {
  id: "chair",
  footprint: [50, 50],
  height: 95,
  parts: [
    rbox([46, 6, 46], [0, 45, 0], "$chair", 3, { name: "seat" }),
    rbox([44, 46, 5], [0, 70, -20], "$chair", 3, { name: "back" }),
    cyl(2.5, 40, [0, 22, 0], "$metal"),
    cyl(4, 2, [0, 2, 0], "$metal"),
    ...[0, 72, 144, 216, 288].map<Part>((deg) => ({
      shape: "box",
      size: [26, 2, 4],
      pos: [Math.cos((deg * Math.PI) / 180) * 12, 2, Math.sin((deg * Math.PI) / 180) * 12],
      rot: [0, -(deg * Math.PI) / 180, 0],
      color: "$metal",
    })),
    box([4, 2, 18], [-24, 66, -8], "$frame"),
    box([4, 2, 18], [24, 66, -8], "$frame"),
  ],
};

export const PLANT_SMALL: ObjectSpec = {
  id: "plant-small",
  footprint: [16, 16],
  height: 30,
  parts: [cyl(7, 12, [0, DESK_H + 6, 0], "$pot"), sphere(9, [0, DESK_H + 20, 0], "$leaf", { segments: 10 }), sphere(6, [5, DESK_H + 24, 3], "$leaf", { segments: 8 })],
};

/** 一个完整工位（桌 + 显示器 + 椅子）合成一个规格：物件库缩略图用，与 3D 视图里的摆法一致。 */
export function workstationSpec(style: SeatStyle, w: number, d: number): ObjectSpec {
  const desk = deskSpec(style, w, d);
  const lay = seatLayout(style, w, d);
  // 椅子转 180°（面朝桌子）
  const chair = CHAIR.parts.map<Part>((p) => {
    const [x, y, z] = p.pos ?? [0, 0, 0];
    return { ...p, pos: [-x + lay.chair[0], y, -z + lay.chair[1]], rot: [p.rot?.[0] ?? 0, (p.rot?.[1] ?? 0) + Math.PI, p.rot?.[2] ?? 0] };
  });
  const monitor = MONITOR.parts.map<Part>((p) => {
    const [x, y, z] = p.pos ?? [0, 0, 0];
    return { ...p, pos: [x + lay.monitor[0], y, z + lay.monitor[1]] };
  });
  const depth = Math.max(d, d / 2 + lay.chair[1] + 28);
  return { id: `workstation:${style}:${w}x${d}`, footprint: [w, depth], height: 110, parts: [...desk.parts, ...monitor, ...chair] };
}

// ── 物件库道具 ──────────────────────────────────────────────────────────────
function table(id: string, w: number, d: number, h: number, round = false): ObjectSpec {
  const legs: Part[] = round
    ? [cyl(4, h - 4, [0, (h - 4) / 2, 0], "$metal"), cyl(Math.min(w, d) * 0.3, 2, [0, 1, 0], "$metal")]
    : [
        cyl(2.5, h - 3, [-w / 2 + 8, (h - 3) / 2, -d / 2 + 8], "$metal"),
        cyl(2.5, h - 3, [w / 2 - 8, (h - 3) / 2, -d / 2 + 8], "$metal"),
        cyl(2.5, h - 3, [-w / 2 + 8, (h - 3) / 2, d / 2 - 8], "$metal"),
        cyl(2.5, h - 3, [w / 2 - 8, (h - 3) / 2, d / 2 - 8], "$metal"),
      ];
  const top: Part = round ? cyl(w / 2, 3, [0, h - 1.5, 0], "$wood", { segments: 32 }) : rbox([w, 3, d], [0, h - 1.5, 0], "$wood", 2);
  return { id, footprint: [w, d], height: h, parts: [top, ...legs] };
}

function sofa(id: string, w: number, d: number, seats: number): ObjectSpec {
  const parts: Part[] = [
    rbox([w, 20, d], [0, 10, 0], "$fabric", 4),
    rbox([w, 42, 18], [0, 36, -d / 2 + 9], "$fabric", 5),
    rbox([14, 34, d - 4], [-w / 2 + 7, 30, 0], "$fabric", 4),
    rbox([14, 34, d - 4], [w / 2 - 7, 30, 0], "$fabric", 4),
  ];
  const inner = w - 28;
  for (let i = 0; i < seats; i++) {
    const cw = inner / seats;
    parts.push(rbox([cw - 4, 12, d - 30], [-inner / 2 + cw * (i + 0.5), 26, 6], "$fabric", 4));
  }
  return { id, footprint: [w, d], height: 85, parts };
}

function cabinet(id: string, w: number, d: number, h: number, doors = 2): ObjectSpec {
  const parts: Part[] = [rbox([w, h, d], [0, h / 2, 0], "$wood", 1)];
  for (let i = 0; i < doors; i++) {
    const cw = w / doors;
    parts.push(box([cw - 3, h - 6, 1], [-w / 2 + cw * (i + 0.5), h / 2, d / 2 + 0.5], "$desk"));
    parts.push(cyl(1, 6, [-w / 2 + cw * (i + 0.5) + (i % 2 === 0 ? cw / 2 - 4 : -cw / 2 + 4), h / 2, d / 2 + 1.5], "$metal"));
  }
  return { id, footprint: [w, d], height: h, parts };
}

function bookshelf(id: string, w: number, d: number, h: number): ObjectSpec {
  const parts: Part[] = [box([2, h, d], [-w / 2 + 1, h / 2, 0], "$wood"), box([2, h, d], [w / 2 - 1, h / 2, 0], "$wood"), box([w, 2, d], [0, h - 1, 0], "$wood"), box([w, 1, d], [0, 0.5, 0], "$wood"), box([w - 4, h, 1], [0, h / 2, -d / 2 + 0.5], "$wood")];
  const shelves = Math.max(2, Math.round(h / 35));
  for (let i = 1; i < shelves; i++) parts.push(box([w - 4, 2, d - 2], [0, (h / shelves) * i, 0], "$wood"));
  // 几本书
  for (let i = 0; i < shelves; i++) for (let b = 0; b < 4; b++) parts.push(box([w / 6, 20, d * 0.6], [-w / 2 + 6 + (b + 0.5) * (w / 6) * 1.1, (h / shelves) * i + 12, 0], b % 2 ? "$accent" : "$fabric"));
  return { id, footprint: [w, d], height: h, parts };
}

export const PROP_SPECS: Record<string, ObjectSpec> = {
  "desk-straight": deskSpec("desk-basic", 120, 60),
  "desk-l": deskSpec("desk-l", 160, 160, L_PROP),
  chair: CHAIR,
  monitor: { ...MONITOR, parts: MONITOR.parts.map((p) => ({ ...p, pos: [p.pos![0], p.pos![1] - DESK_H, p.pos![2]] as [number, number, number] })), height: 45 },
  "meeting-table-6": table("meeting-table-6", 240, 120, 75),
  "meeting-table-8": table("meeting-table-8", 300, 120, 75),
  "round-table-4": table("round-table-4", 120, 120, 75, true),
  "sofa-2": sofa("sofa-2", 160, 85, 2),
  "sofa-3": sofa("sofa-3", 220, 85, 3),
  armchair: sofa("armchair", 85, 85, 1),
  "coffee-table": table("coffee-table", 100, 55, 42),
  cabinet: cabinet("cabinet", 80, 45, 110, 2),
  locker: cabinet("locker", 40, 50, 180, 1),
  bookshelf: bookshelf("bookshelf", 100, 35, 200),
  whiteboard: { id: "whiteboard", footprint: [180, 8], height: 190, parts: [box([180, 120, 3], [0, 130, 0], "$desk"), box([184, 124, 1], [0, 130, -2], "$metal"), box([180, 4, 8], [0, 70, 0], "$metal"), box([3, 70, 3], [-80, 35, 0], "$metal"), box([3, 70, 3], [80, 35, 3], "$metal")] },
  "tv-screen": { id: "tv-screen", footprint: [140, 12], height: 180, parts: [rbox([140, 80, 4], [0, 140, 0], "$frame", 1), box([134, 74, 0.6], [0, 140, 2.5], "$screen"), box([6, 100, 6], [0, 50, -3], "$metal"), box([60, 2, 12], [0, 1, 0], "$metal")] },
  plant: { id: "plant", footprint: [50, 50], height: 150, parts: [cyl(18, 40, [0, 20, 0], "$pot"), cyl(3, 40, [0, 60, 0], "$wood"), sphere(28, [0, 100, 0], "$leaf", { segments: 12 }), sphere(20, [14, 122, 6], "$leaf", { segments: 10 }), sphere(18, [-12, 118, -8], "$leaf", { segments: 10 })] },
  printer: { id: "printer", footprint: [60, 60], height: 100, parts: [rbox([60, 90, 60], [0, 45, 0], "$frame", 3), box([50, 4, 40], [0, 92, 0], "$desk"), box([44, 8, 30], [0, 96, 0], "$frame"), box([30, 1, 20], [0, 100.5, 0], "$screen")] },
  "water-dispenser": { id: "water-dispenser", footprint: [35, 35], height: 130, parts: [rbox([35, 100, 35], [0, 50, 0], "$desk", 2), cyl(12, 30, [0, 115, 0], "$glass", { segments: 16 }), box([10, 6, 4], [0, 70, 18], "$accent"), box([10, 6, 4], [0, 62, 18], "$screen")] },
  fridge: { id: "fridge", footprint: [60, 65], height: 170, parts: [rbox([60, 170, 65], [0, 85, 0], "$metal", 2), box([2, 60, 3], [24, 130, 33], "$frame"), box([2, 60, 3], [24, 60, 33], "$frame"), box([58, 1, 64], [0, 110, 0], "$frame")] },
  partition: { id: "partition", footprint: [120, 6], height: 140, parts: [box([120, 140, 4], [0, 70, 0], "$fabric"), box([124, 3, 6], [0, 141, 0], "$metal"), box([3, 140, 6], [-60, 70, 0], "$metal"), box([3, 140, 6], [60, 70, 0], "$metal")] },
  "phone-booth": { id: "phone-booth", footprint: [110, 110], height: 220, parts: [rbox([110, 220, 110], [0, 110, 0], "$frame", 4), box([70, 180, 1], [0, 110, 55.5], "$glass"), box([90, 4, 40], [0, 100, -20], "$desk"), rbox([36, 40, 36], [0, 30, 10], "$chair", 3)] },
  "reception-counter": { id: "reception-counter", footprint: [240, 80], height: 110, parts: [rbox([240, 110, 60], [0, 55, -10], "$wood", 2), box([240, 4, 80], [0, 112, 0], "$desk"), box([200, 3, 60], [0, 74, -10], "$desk"), box([240, 6, 6], [0, 30, 20], "$accent")] },
  "meeting-chair": {
    id: "meeting-chair",
    footprint: [50, 52],
    height: 85,
    parts: [
      rbox([46, 6, 46], [0, 46, -2], "$chair", 3),
      rbox([44, 38, 4], [0, 68, -22], "$chair", 3),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => cyl(1.5, 43, [sx * 19, 21.5, sz * 19], "$metal"))),
    ],
  },
  stool: { id: "stool", footprint: [40, 40], height: 75, parts: [cyl(18, 5, [0, 72.5, 0], "$chair", { segments: 24 }), cyl(2.5, 68, [0, 36, 0], "$metal"), cyl(12, 1.5, [0, 28, 0], "$metal", { segments: 24 }), cyl(17, 2, [0, 1, 0], "$metal", { segments: 24 })] },
  "bar-table": table("bar-table", 120, 60, 105),
  pedestal: {
    id: "pedestal",
    footprint: [40, 50],
    height: 60,
    parts: [
      rbox([40, 54, 50], [0, 31, 0], "$frame", 1.5),
      ...[0, 1, 2].map((i) => box([36, 15, 1], [0, 14 + i * 17, 25.5], "$desk")),
      ...[0, 1, 2].map((i) => box([12, 1.5, 2], [0, 19 + i * 17, 26.5], "$metal")),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => sphere(2, [sx * 16, 2, sz * 20], "$metal"))),
    ],
  },
  "kitchen-counter": {
    id: "kitchen-counter",
    footprint: [180, 60],
    height: 110,
    parts: [
      box([180, 86, 58], [0, 43, -1], "$wood"),
      box([182, 4, 60], [0, 88, 0], "$desk"),
      box([50, 2, 36], [-40, 90, 2], "$metal"),
      cyl(1.5, 20, [-40, 100, -18], "$metal"),
      box([2, 2, 14], [-40, 110, -12], "$metal"),
      ...[0, 1, 2].map((i) => box([56, 78, 1], [-60 + i * 60, 41, 28.5], "$desk")),
    ],
  },
  "trash-bin": { id: "trash-bin", footprint: [30, 30], height: 60, parts: [cyl(14, 56, [0, 28, 0], "$metal", { segments: 20 }), cyl(15, 4, [0, 58, 0], "$frame", { segments: 20 })] },
  "floor-lamp": { id: "floor-lamp", footprint: [40, 40], height: 160, parts: [cyl(15, 2, [0, 1, 0], "$metal", { segments: 24 }), cyl(1.5, 130, [0, 66, 0], "$metal"), cyl(18, 28, [0, 145, 0], "$fabric", { segments: 24 })] },
  "plant-small": { id: "plant-small", footprint: [30, 30], height: 50, parts: [cyl(11, 20, [0, 10, 0], "$pot", { segments: 16 }), sphere(14, [0, 32, 0], "$leaf", { segments: 10 }), sphere(9, [6, 40, 3], "$leaf", { segments: 8 })] },
  rug: { id: "rug", footprint: [200, 140], height: 1, parts: [box([200, 1, 140], [0, 0.5, 0], "$wood"), box([184, 1.2, 124], [0, 0.6, 0], "$fabric")] },
  "projector-screen": { id: "projector-screen", footprint: [200, 12], height: 200, parts: [cyl(5, 206, [0, 195, 0], "$frame", { rot: [0, 0, Math.PI / 2] }), box([200, 140, 0.5], [0, 122, 0], "$desk"), box([200, 2, 2], [0, 52, 0], "$frame")] },
  "air-conditioner": { id: "air-conditioner", footprint: [50, 35], height: 180, parts: [rbox([50, 180, 35], [0, 90, 0], "$desk", 3), box([40, 30, 1], [0, 150, 17.6], "$frame"), box([12, 4, 1], [0, 120, 17.6], "$screen"), box([40, 50, 1], [0, 40, 17.6], "$metal")] },
  custom: { id: "custom", footprint: [100, 100], height: 100, parts: [rbox([100, 100, 100], [0, 50, 0], "$desk", 2)] },
};
