/**
 * 物件库里「让办公室有生活气息」的那批道具的参数化规格：升降桌、休闲家具、绿植、灯具、茶水设备、娱乐设施……
 * 与 object-specs.ts 同一套约定（cm，y 向上，原点在脚印中心的地面，正面朝 +z）。
 * 桌面物件（台灯、咖啡机…）从 y = 0 建模，渲染时按下面桌面的高度抬起（mount.ts）；
 * 吊灯 / 挂画按真实安装高度建模（部件悬空，下方可以放家具）。
 * 横放的细长部件用盒子沿 x / z 建模，不靠旋转：「渲染」风格的俯视投影只认绕竖直轴的旋转。
 */
import type { ObjectSpec, Part } from "./object-spec";
import { ball, box, cone, cyl, shift, soft, spec, yawPitch } from "./spec-kit";

const PI = Math.PI;
const SOIL = "#5d4632";
const LEAF_2 = "#7fae6f";
const LEAF_3 = "#5c8f55";

// ── 工位与桌 ────────────────────────────────────────────────────────────────
export const STANDING_DESK = spec("standing-desk", 140, 70, 105, [
  soft([140, 3, 70], [0, 103.5, 0], "$desk", { name: "top" }),
  ...[-1, 1].flatMap((s) => [soft([7, 96, 5], [s * 52, 54, -6], "$frame"), soft([6, 4, 62], [s * 52, 2, -4], "$frame"), box([5, 3, 54], [s * 52, 100.5, -4], "$metal")]),
  box([98, 4, 4], [0, 97, -14], "$metal"),
  box([90, 6, 14], [0, 93, -22], "$metal"),
  soft([11, 2, 5], [54, 101, 33], "$frame"),
  box([4, 0.5, 1.5], [54, 102.2, 34.5], "$light"),
]);

export const BENCH_DESK = spec("bench-desk", 240, 140, 110, [
  soft([240, 3, 140], [0, 72.5, 0], "$desk", { name: "top" }),
  ...[-116, 116].flatMap((x) => [box([4, 70, 4], [x, 35, -62], "$metal"), box([4, 70, 4], [x, 35, 62], "$metal"), box([4, 4, 128], [x, 3, 0], "$metal"), box([4, 4, 128], [x, 69, 0], "$metal")]),
  box([4, 70, 4], [0, 35, 0], "$metal"),
  box([226, 6, 16], [0, 64, 0], "$frame"),
  soft([234, 36, 3], [0, 92, 0], "$fabric"),
  box([236, 2, 5], [0, 110, 0], "$metal"),
  ...[-1, 1].map((s) => box([2, 38, 5], [s * 118, 92, 0], "$metal")),
  ...[-60, 60].flatMap((x) => [-1, 1].map((s) => cyl(3, 0.4, [x, 74.2, s * 14], "$metal"))),
]);

// ── 座椅 ────────────────────────────────────────────────────────────────────
export const LOUNGE_CHAIR = spec("lounge-chair", 80, 85, 80, [
  soft([76, 8, 70], [0, 30, 4], "$wood"),
  soft([70, 11, 62], [0, 38, 7], "$cushion"),
  soft([74, 46, 8], [0, 58, -32], "$wood", { rot: [-0.24, 0, 0] }),
  soft([64, 40, 10], [0, 60, -26], "$cushion", { rot: [-0.24, 0, 0] }),
  soft([30, 18, 8], [0, 49, -16], "$fabric", { rot: [-0.24, 0, 0] }),
  ...[-1, 1].flatMap((s) => [soft([7, 5, 58], [s * 37, 51, 2], "$wood"), box([4, 20, 4], [s * 37, 38, 24], "$wood")]),
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => cyl(1.8, 26, [sx * 31, 13, sz * 30], "$metal", { rot: [sz * 0.14, 0, -sx * 0.14] }))),
]);

/** 转角沙发：靠背沿后沿（-z）与右侧（+x），右侧是贵妃位。 */
export const SOFA_SECTIONAL = spec("sofa-sectional", 280, 200, 85, [
  soft([280, 22, 92], [0, 24, -54], "$fabric"),
  soft([94, 22, 108], [93, 24, 46], "$fabric"),
  soft([276, 46, 18], [0, 60, -91], "$fabric"),
  soft([18, 46, 190], [131, 60, 5], "$fabric"),
  soft([16, 36, 92], [-132, 46, -54], "$fabric"),
  ...[-84, 0].map((x) => soft([82, 12, 64], [x, 41, -44], "$chair")),
  soft([76, 12, 160], [83, 41, 14], "$chair"),
  ...[-84, 0, 80].map((x) => soft([78, 34, 12], [x, 65, -76], "$chair", { rot: [-0.13, 0, 0] })),
  soft([12, 34, 90], [117, 65, 40], "$chair"),
  soft([26, 26, 10], [-112, 63, -70], "$cushion", { rot: [-0.2, 0.3, -0.15] }),
  soft([26, 26, 10], [104, 63, -72], "$cushion", { rot: [-0.2, -0.5, 0.1] }),
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => soft([5, 13, 5], [sx * 130, 6.5, sz === -1 ? -92 : 92], "$frame"))),
]);

export const BEAN_BAG = spec("bean-bag", 90, 90, 70, [
  ball([88, 50, 86], [0, 25, 3], "$cushion"),
  ball([78, 54, 44], [0, 42, -20], "$cushion", { rot: [-0.35, 0, 0] }),
  ball([52, 14, 44], [0, 47, 10], "$cushion"),
]);

export const OTTOMAN = spec("ottoman", 50, 50, 42, [cyl(24, 34, [0, 17, 0], "$fabric"), cyl(23, 8, [0, 38, 0], "$cushion"), ball([4, 2, 4], [0, 42, 0], "$frame")]);

/** 卡座：两条高背长椅面对面，中间一张桌（桌面可以放东西）。 */
export const BOOTH_SEAT = spec("booth-seat", 130, 170, 110, [
  ...[-1, 1].flatMap((s) => [soft([130, 40, 48], [0, 20, s * 61], "$wood"), soft([124, 10, 44], [0, 45, s * 59], "$cushion"), soft([130, 70, 12], [0, 75, s * 79], "$fabric"), soft([118, 26, 6], [0, 66, s * 72], "$cushion", { rot: [s * 0.12, 0, 0] })]),
  soft([120, 4, 64], [0, 73, 0], "$stone"),
  cyl(5, 66, [0, 38, 0], "$metal"),
  soft([50, 3, 36], [0, 1.5, 0], "$metal"),
]);

export const BAR_STOOL = spec("bar-stool", 45, 45, 100, [
  cyl(19, 5, [0, 73.5, 0], "$wood", { segments: 24 }),
  soft([34, 16, 3], [0, 92, -16], "$wood", { rot: [-0.12, 0, 0] }),
  ...[-1, 1].map((s) => box([2.5, 22, 2.5], [s * 13, 84, -16], "$metal")),
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => cyl(1.4, 72, [sx * 15, 36, sz * 15], "$metal", { rot: [-sz * 0.12, 0, sx * 0.12] }))),
  box([34, 1.8, 1.8], [0, 26, 17], "$metal"),
  box([1.8, 1.8, 34], [17, 26, 0], "$metal"),
  box([1.8, 1.8, 34], [-17, 26, 0], "$metal"),
]);

// ── 桌 ────────────────────────────────────────────────────────────────────────
export const SIDE_TABLE = spec("side-table", 45, 45, 55, [cyl(22, 3, [0, 53.5, 0], "$wood", { segments: 24 }), cyl(2, 50, [0, 27, 0], "$metal"), cyl(15, 2, [0, 1, 0], "$metal")]);

export const COFFEE_TABLE_ROUND = spec("coffee-table-round", 90, 90, 40, [
  cyl(44, 3, [0, 38.5, 0], "$stone", { segments: 32 }),
  cyl(31, 36, [0, 19, 0], "$wood", { segments: 32 }),
  soft([24, 2, 16], [12, 41, 6], "#7f9aa8", { rot: [0, 0.5, 0] }),
]);

export const DINING_TABLE = spec("dining-table", 180, 90, 75, [
  soft([180, 4, 90], [0, 73, 0], "$wood"),
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box([6, 71, 6], [sx * 80, 35.5, sz * 36], "$wood"))),
  ...[-1, 1].map((s) => box([150, 7, 2], [0, 67.5, s * 36], "$wood")),
  soft([150, 0.6, 30], [0, 75.3, 0], "$fabric"),
]);

// ── 储物 ────────────────────────────────────────────────────────────────────
export const CREDENZA = spec("credenza", 160, 45, 75, [
  soft([160, 60, 44], [0, 41, 0], "$wood"),
  soft([162, 4, 46], [0, 73, 0], "$desk"),
  ...[0, 1, 2, 3].flatMap((i) => [box([38, 54, 1], [-57 + i * 38, 41, 22.3], "$desk"), soft([1.5, 12, 2], [-57 + i * 38 + (i % 2 ? -15 : 15), 44, 23.6], "$frame")]),
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => cyl(1.5, 11, [sx * 74, 5.5, sz * 17], "$metal"))),
]);

export const LOCKER_BANK = spec("locker-bank", 120, 50, 190, [
  soft([120, 182, 50], [0, 97, 0], "$metal"),
  box([116, 6, 46], [0, 3, 0], "$frame"),
  ...[0, 1, 2].flatMap((c) =>
    [0, 1, 2, 3].flatMap((r) => {
      const x = -39 + c * 39;
      const y = 30 + r * 44;
      return [box([37, 42, 1], [x, y, 25.3], c === 1 ? "$fabric" : "$desk"), box([6, 2, 2], [x + 12, y + 10, 26.3], "$frame")];
    }),
  ),
]);

/** 格子展示架：书、小绿植、收纳盒、花瓶错落摆放。 */
export const OPEN_SHELF = (() => {
  const parts: Part[] = [...[-1, 1].map((s) => box([3, 160, 35], [s * 58.5, 80, 0], "$wood")), ...[0, 1, 2, 3, 4].map((i) => box([120, 3, 35], [0, 1.5 + i * 39, 0], "$wood")), ...[-28.5, 0, 28.5].map((x) => box([2, 156, 33], [x, 80, 0], "$wood"))];
  const books = ["#8eaaa0", "#cfaa7f", "#748b9e", "#ad7d72", "#d4c9b5"];
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++) {
      const x = -43 + c * 28.6;
      const y = 3 + r * 39;
      switch ((r * 3 + c * 2) % 5) {
        case 0:
          for (let b = 0; b < 3; b++) parts.push(soft([4, 22 + (b % 2) * 4, 22], [x - 6 + b * 5, y + 12 + (b % 2) * 2, 0], books[(r + c + b) % books.length]));
          break;
        case 1:
          parts.push(cyl(5, 8, [x, y + 4, 2], "$stone"), ball([13, 13, 13], [x, y + 13, 2], "$leaf"));
          break;
        case 2:
          parts.push(soft([20, 14, 26], [x, y + 7, 1], c % 2 ? "$fabric" : "$cushion"));
          break;
        case 3:
          parts.push(cone(5, 16, [x, y + 8, 0], "$stone", true), ball([5, 7, 5], [x, y + 19, 0], "#d9a36a"));
          break;
        default:
          break;
      }
    }
  return spec("shelf-open", 120, 35, 160, parts);
})();

// ── 办公设备 ────────────────────────────────────────────────────────────────
export const COPIER = spec("copier", 110, 65, 115, [
  soft([75, 92, 62], [-17, 46, 0], "$desk"),
  box([70, 6, 56], [-17, 3, 0], "$frame"),
  ...[0, 1, 2].flatMap((i) => [box([68, 15, 1], [-17, 14 + i * 18, 31.3], "$desk"), box([20, 2, 2], [-17, 19 + i * 18, 32.3], "$metal")]),
  box([73, 6, 58], [-17, 95, 0], "$frame"),
  soft([73, 4, 58], [-17, 100, 0], "$desk"),
  soft([50, 9, 36], [-17, 106.5, -6], "$frame"),
  soft([22, 2, 14], [10, 102, 24], "$screen", { rot: [0.35, 0, 0] }),
  box([3, 1, 1], [-46, 98, 31.5], "$light"),
  box([30, 2, 42], [36, 78, 0], "$frame"),
  box([22, 1.2, 30], [36, 79.6, 0], "$desk"),
]);

/** 会议电视：移动支架 + 视频会议条，屏幕上是一路视频会议。 */
export const MEETING_TV = spec("meeting-tv", 200, 55, 190, [
  soft([190, 110, 6], [0, 125, -4], "$frame"),
  box([182, 102, 0.6], [0, 125, -0.8], "$screen"),
  ...[0, 1].flatMap((r) => [0, 1].map((c) => box([86, 47, 0.4], [-44 + c * 88, 149 - r * 49, -0.4], ["#6d8fa6", "#a8b9a0", "#c7a78b", "#8f9fc0"][r * 2 + c]))),
  soft([90, 7, 8], [0, 184, -3], "$frame"),
  ball([5, 5, 5], [0, 184, 1], "$screen"),
  box([70, 3, 0.5], [0, 184, 1.1], "$metal"),
  ...[-1, 1].flatMap((s) => [box([6, 150, 5], [s * 55, 75, -10], "$metal"), soft([10, 4, 52], [s * 55, 2, 0], "$metal"), ball([5, 5, 5], [s * 55, 2.5, 22], "$frame"), ball([5, 5, 5], [s * 55, 2.5, -22], "$frame")]),
  soft([84, 3, 30], [0, 88, 2], "$metal"),
  soft([30, 5, 20], [0, 92, 2], "$frame"),
]);

// ── 桌面物件（从 y = 0 建模，摆到桌面上时整体抬高） ───────────────────────────
export const DUAL_MONITOR = spec("dual-monitor", 110, 26, 52, [
  soft([16, 2, 12], [0, 1, -6], "$metal"),
  cyl(1.8, 40, [0, 21, -9], "$metal"),
  box([56, 3, 3], [0, 34, -8], "$metal"),
  ...[-1, 1].flatMap((s) => [
    soft([53, 32, 3], [s * 27.5, 34, -4], "$frame", { rot: [0, -s * 0.18, 0] }),
    box([49, 28, 0.5], [s * 27.5, 34, -2.4], "$screen", { rot: [0, -s * 0.18, 0] }),
    box([16, 1, 0.5], [s * 27.5 - 8, 41, -2.1], "#91b9c6", { rot: [0, -s * 0.18, 0] }),
    box([24, 1, 0.5], [s * 27.5 - 4, 37, -2.1], "#6d909f", { rot: [0, -s * 0.18, 0] }),
  ]),
]);

export const LAPTOP = spec("laptop", 34, 24, 22, [
  soft([32, 1.6, 22], [0, 0.8, 1], "$metal"),
  box([27, 0.3, 10], [0, 1.7, -1], "$frame"),
  box([10, 0.2, 6], [0, 1.7, 7.5], "$frame"),
  soft([32, 21, 1], [0, 11, -10], "$metal", { rot: [-0.25, 0, 0] }),
  box([29, 18, 0.3], [0, 11.3, -9.3], "$screen", { rot: [-0.25, 0, 0] }),
]);

export const DESK_LAMP = spec("desk-lamp", 20, 24, 42, [
  cyl(8, 2, [0, 1, -4], "$frame"),
  box([1.6, 27, 1.6], [0, 15, -7], "$metal", { rot: [-0.25, 0, 0] }),
  ball([3, 3, 3], [0, 28, -10], "$metal"),
  box([1.6, 1.6, 20], [0, 32, -1], "$metal", { rot: [-0.35, 0, 0] }),
  cone(6.5, 9, [0, 33, 8], "$frame"),
  ball([7, 3, 7], [0, 29, 8], "$light"),
]);

export const COFFEE_MACHINE = spec("coffee-machine", 40, 45, 50, [
  soft([36, 42, 40], [0, 21, -2], "$frame"),
  box([30, 16, 1], [0, 32, 18.3], "$metal"),
  box([10, 4, 0.5], [0, 36, 18.9], "$light"),
  box([7, 4, 7], [0, 24, 15], "$metal"),
  soft([28, 3, 14], [0, 1.5, 14], "$metal"),
  cyl(3.5, 7, [-6, 6.5, 13], "$desk"),
  cyl(3.5, 7, [6, 6.5, 13], "$desk"),
  cone(9, 8, [-8, 46, -10], "$glass", true),
  cyl(7, 4, [-8, 44, -10], "#6b4a33"),
]);

export const MICROWAVE = spec("microwave", 50, 38, 30, [
  soft([50, 30, 38], [0, 15, 0], "$metal"),
  box([34, 22, 0.6], [-6, 15, 19.2], "$screen"),
  box([10, 24, 0.6], [19, 15, 19.2], "$frame"),
  box([7, 3, 0.4], [19, 23, 19.6], "$light"),
  box([2, 18, 2], [11, 15, 20], "$metal"),
]);

export const FRUIT_BOWL = spec("fruit-bowl", 30, 30, 15, [
  cone(14, 7, [0, 3.5, 0], "$stone", true),
  ball([8, 8, 8], [-4, 8, -2], "#e0a33a"),
  ball([7.5, 7.5, 7.5], [4, 8.5, 2], "#c0483a"),
  ball([7, 7, 7], [0, 9, 5], "#9cbc4a"),
  soft([16, 3, 4], [2, 11.5, -4], "#e8cf5a", { rot: [0, 0.4, 0.2] }),
]);

export const VASE = spec("vase", 18, 18, 40, [
  cone(7, 18, [0, 9, 0], "$stone"),
  ...[-1, 0, 1].map((i) => box([0.6, 16, 0.6], [i * 2, 25, i], LEAF_3, { rot: [i * 0.08, 0, -i * 0.15] })),
  ball([6, 5, 6], [-4, 34, -1], "#e9a6a6"),
  ball([6, 5, 6], [3, 36, 2], "#f3d37a"),
  ball([5, 4, 5], [0, 32, 3], "#f4efe8"),
  ball([8, 4, 5], [4, 26, -2], LEAF_2, { rot: [0, 0.5, 0.4] }),
]);

/** 桌面 / 搁板上的垂吊绿植（绿萝）。 */
export const PLANT_TRAILING = spec("plant-trailing", 26, 26, 30, [
  cyl(9, 12, [0, 6, 0], "$stone"),
  cyl(8, 1, [0, 12, 0], SOIL),
  ball([24, 14, 24], [0, 17, 0], "$leaf"),
  ball([14, 10, 14], [4, 23, 3], LEAF_2),
  soft([4, 16, 3], [10, 8, 5], LEAF_2, { rot: [0, 0.6, 0.15] }),
  soft([4, 12, 3], [-9, 9, -6], "$leaf", { rot: [0, -0.4, -0.15] }),
]);

// ── 茶水 ────────────────────────────────────────────────────────────────────
/** 中岛：石材台面两侧落地（瀑布边），一侧出挑 27cm 放吧台凳，另一侧是柜门 + 嵌入水槽。 */
export const KITCHEN_ISLAND = spec("kitchen-island", 240, 100, 92, [
  soft([224, 84, 70], [0, 44, -13], "$wood"),
  box([216, 6, 62], [0, 3, -13], "$frame"),
  soft([240, 4, 100], [0, 90, 0], "$stone"),
  ...[-1, 1].map((s) => box([4, 88, 100], [s * 118, 44, 0], "$stone")),
  ...[0, 1, 2, 3].flatMap((i) => [box([52, 72, 1], [-81 + i * 54, 44, -48.5], "$desk"), box([14, 1.5, 2], [-81 + i * 54, 76, -49.6], "$metal")]),
  soft([50, 1, 34], [-55, 92.2, -20], "$metal"),
  soft([42, 0.6, 26], [-55, 92.5, -20], "$frame"),
  box([3, 1.6, 7], [-55, 92.8, -39], "$metal"),
]);

// ── 装饰 ────────────────────────────────────────────────────────────────────
export const RUG_ROUND = spec("rug-round", 200, 200, 1, [cyl(100, 1, [0, 0.5, 0], "$fabric", { segments: 40 }), cyl(90, 1.1, [0, 0.55, 0], "$stone", { segments: 40 }), cyl(64, 1.2, [0, 0.6, 0], "$fabric", { segments: 40 })]);

/** 挂画：下沿离地 115cm，下方可以放沙发 / 矮柜。 */
export const WALL_ART = spec("wall-art", 120, 6, 195, [
  soft([120, 80, 3], [0, 155, -0.5], "$frame"),
  box([112, 72, 0.6], [0, 155, 1.2], "$desk"),
  box([54, 46, 0.5], [-20, 152, 1.6], "$cushion"),
  box([36, 28, 0.5], [22, 166, 1.7], "$fabric"),
  box([24, 24, 0.5], [26, 141, 1.8], "$wood"),
  box([70, 2, 0.5], [-4, 128, 1.9], "$frame"),
]);

export const COAT_RACK = spec("coat-rack", 50, 50, 180, [
  cone(22, 4, [0, 2, 0], "$frame"),
  cyl(2, 172, [0, 88, 0], "$wood"),
  ball([5, 5, 5], [0, 175, 0], "$wood"),
  ...[0, 1, 2, 3].map((i) => {
    const a = (i * PI) / 2 + PI / 4;
    return box([1.6, 1.6, 12], [Math.sin(a) * 5, 166, Math.cos(a) * 5], "$metal", { rot: [0, a, 0] });
  }),
  soft([30, 62, 14], [0, 128, 10], "$fabric"),
  soft([16, 8, 15], [0, 158, 10], "$fabric"),
  soft([20, 24, 8], [-6, 142, -10], "$cushion", { rot: [0, 0.3, 0.1] }),
  ball([24, 10, 24], [0, 174, 0], "$frame"),
]);

/** 形象墙：深色背板 + 木格栅 + 标识牌，脚下一条灯带。 */
export const LOGO_WALL = (() => {
  const parts: Part[] = [box([300, 250, 14], [0, 125, -8], "$frame")];
  for (let i = 0; i < 20; i++) parts.push(box([9, 246, 4], [-142.5 + i * 15, 125, 1], "$wood"));
  parts.push(
    soft([118, 40, 5], [0, 150, 5.5], "$desk"),
    cyl(13, 3, [-38, 150, 8.5], "$accent", { rot: [PI / 2, 0, 0] }),
    box([56, 7, 1], [16, 156, 8.5], "$accent"),
    box([42, 4, 1], [9, 144, 8.5], "$frame"),
    box([290, 2, 3], [0, 4, 6], "$light"),
  );
  return spec("logo-wall", 300, 30, 250, parts);
})();

// ── 绿植 ────────────────────────────────────────────────────────────────────
/** 琴叶榕：高花盆 + 细树干 + 层层叶团。 */
export const PLANT_TREE = (() => {
  const parts: Part[] = [cone(24, 42, [0, 21, 0], "$pot", true), cyl(22, 2, [0, 41, 0], SOIL), cyl(2.5, 120, [0, 100, 0], "$wood")];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 6 + (i % 3) * 3;
    parts.push(ball([30, 26, 24], [Math.cos(a) * r, 108 + i * 10, Math.sin(a) * r], i % 3 === 1 ? LEAF_2 : i % 3 === 2 ? LEAF_3 : "$leaf", { rot: [0, a, 0.3] }));
  }
  parts.push(ball([34, 30, 34], [0, 192, 0], "$leaf"));
  return spec("plant-tree", 60, 60, 210, parts);
})();

/** 虎尾兰：白瓷筒盆里一丛直立的剑形叶。 */
export const SNAKE_PLANT = (() => {
  const parts: Part[] = [cyl(15, 30, [0, 15, 0], "$stone"), cyl(14, 1, [0, 30, 0], SOIL)];
  for (let i = 0; i < 8; i++) {
    const a = i * 2.3;
    const h = 44 + ((i * 7) % 4) * 6;
    const r = 4 + (i % 3) * 3;
    parts.push(soft([6, h, 1.5], [Math.cos(a) * r, 30 + h / 2, Math.sin(a) * r], i % 2 ? LEAF_3 : "$leaf", { rot: yawPitch(a, 0.1 + (i % 3) * 0.06) }));
  }
  return spec("snake-plant", 40, 40, 95, parts);
})();

/** 散尾葵：一圈向外下垂的羽状叶。 */
export const PLANT_PALM = (() => {
  const parts: Part[] = [cyl(20, 38, [0, 19, 0], "$pot"), cyl(19, 1, [0, 38, 0], SOIL), cyl(1.6, 70, [0, 72, 0], LEAF_3)];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    const y = 96 + (i % 3) * 16;
    const r = 15;
    parts.push(ball([12, 4, 40], [Math.sin(a) * r, y, Math.cos(a) * r], i % 2 ? LEAF_2 : "$leaf", { rot: yawPitch(a, 0.45 - (i % 3) * 0.12) }));
  }
  parts.push(ball([14, 34, 14], [0, 150, 0], "$leaf"));
  return spec("plant-palm", 70, 70, 170, parts);
})();

export const PLANTER_BOX = spec("planter-box", 160, 40, 90, [
  soft([160, 44, 40], [0, 22, 0], "$wood"),
  box([162, 3, 42], [0, 45.5, 0], "$frame"),
  box([152, 2, 32], [0, 45, 0], SOIL),
  ...[0, 1, 2, 3, 4, 5].map((i) => ball([30, 34, 28], [-65 + i * 26, 60, i % 2 ? 4 : -4], i % 3 === 1 ? LEAF_2 : i % 3 === 2 ? LEAF_3 : "$leaf")),
  ...[0, 1, 2].map((i) => soft([4, 34, 1.5], [-45 + i * 45, 68, 0], LEAF_3, { rot: yawPitch(i, 0.15) })),
]);

/** 植物墙：木槽 + 一面墙的叶团，顶上一条洗墙灯。 */
export const GREEN_WALL = (() => {
  const parts: Part[] = [box([200, 220, 4], [0, 110, -4], "$frame"), soft([200, 22, 12], [0, 11, 0], "$wood"), box([196, 2, 4], [0, 219, 0], "$light")];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) parts.push(ball([32, 46, 10], [-84 + c * 28 + (r % 2 ? 12 : 0), 50 + r * 44, 1], (r + c) % 3 === 0 ? LEAF_2 : (r + c) % 3 === 1 ? "$leaf" : LEAF_3));
  return spec("green-wall", 200, 12, 220, parts);
})();

// ── 灯具 ────────────────────────────────────────────────────────────────────
/** 吊灯：灯罩下沿离地 140cm（餐桌 / 中岛上方），吊线到 240cm 的天花。 */
export const PENDANT_LIGHT = spec("pendant-light", 50, 50, 240, [
  cone(22, 20, [0, 150, 0], "$wood"),
  ball([10, 10, 10], [0, 141, 0], "$light"),
  cyl(10, 0.6, [0, 160.3, 0], "$light"),
  cyl(0.5, 78, [0, 199, 0], "$frame"),
  cyl(5, 2, [0, 239, 0], "$frame"),
]);

/** 条形吊灯：会议桌上方，下沿离地 170cm。 */
export const PENDANT_LINEAR = spec("pendant-linear", 160, 20, 240, [
  soft([150, 6, 10], [0, 175, 0], "$frame"),
  box([146, 1, 7], [0, 171.6, 0], "$light"),
  box([140, 0.6, 3], [0, 178.3, 0], "$light"),
  ...[-1, 1].flatMap((s) => [cyl(0.4, 61, [s * 60, 208.5, 0], "$frame"), cyl(4, 1.5, [s * 60, 239.2, 0], "$frame")]),
]);

/** 三脚落地灯：木三脚架 + 鼓形灯罩（顶面透光）。 */
export const FLOOR_LAMP_TRIPOD = spec("floor-lamp-tripod", 55, 55, 160, [
  ...[0, 1, 2].map((i) => {
    const a = (i / 3) * PI * 2;
    return cyl(1.4, 132, [Math.sin(a) * 11, 67, Math.cos(a) * 11], "$wood", { rot: yawPitch(a + PI, 0.17) });
  }),
  ball([5, 5, 5], [0, 128, 0], "$metal"),
  cyl(22, 28, [0, 144, 0], "$desk"),
  cyl(20, 0.6, [0, 158.4, 0], "$light"),
  cyl(20, 0.6, [0, 129.6, 0], "$light"),
]);

// ── 隔断 ────────────────────────────────────────────────────────────────────
export const GLASS_PARTITION = spec("glass-partition", 200, 8, 220, [
  box([200, 6, 6], [0, 3, 0], "$metal"),
  box([200, 5, 6], [0, 217.5, 0], "$metal"),
  ...[-98, 0, 98].map((x) => box([4, 220, 6], [x, 110, 0], "$metal")),
  box([194, 208, 1.2], [0, 111, 0], "$glass"),
  box([194, 10, 1.6], [0, 140, 0], "$stone"),
]);

/** 吸音墙板：贴墙的毛毡竖条，几种颜色交替。 */
export const ACOUSTIC_PANEL = spec("acoustic-panel", 120, 6, 220, [
  box([120, 216, 2], [0, 110, -2], "$wood"),
  ...[0, 1, 2, 3, 4, 5].map((i) => soft([18, 206 - (i % 3) * 14, 4], [-50 + i * 20, 110 + (i % 3) * 4, 1], ["$fabric", "$chair", "$stone"][i % 3])),
]);

/** 双人专注舱：玻璃顶（俯视能看到里面），两侧软座面对面、中间小桌，后墙一块屏。 */
export const FOCUS_POD = spec("focus-pod", 220, 160, 230, [
  soft([220, 7, 160], [0, 3.5, 0], "$wood"),
  box([220, 216, 6], [0, 115, -77], "$fabric"),
  ...[-1, 1].map((s) => box([6, 216, 160], [s * 107, 115, 0], "$frame")),
  box([206, 210, 2], [0, 112, 78], "$glass"),
  ...[-1, 1].map((s) => box([4, 210, 6], [s * 52, 112, 78], "$metal")),
  soft([3, 30, 4], [42, 110, 81], "$metal"),
  box([220, 8, 8], [0, 226, -76], "$frame"),
  box([220, 8, 8], [0, 226, 76], "$frame"),
  box([204, 1, 144], [0, 229, 0], "$glass"),
  box([120, 1, 70], [0, 224, 0], "$light"),
  ...[-1, 1].flatMap((s) => [soft([50, 40, 110], [s * 74, 24, -10], "$wood"), soft([46, 10, 106], [s * 74, 48, -10], "$cushion"), soft([10, 48, 106], [s * 98, 72, -10], "$cushion")]),
  soft([56, 4, 80], [0, 73, -12], "$wood"),
  cyl(4, 68, [0, 37, -12], "$metal"),
  box([84, 48, 2], [0, 128, -73], "$screen"),
]);

// ── 休闲娱乐 ────────────────────────────────────────────────────────────────
const TT_TOP = "#2d5f7c";
const TT_LINE = "#f2f2ee";
export const PING_PONG = spec("ping-pong", 274, 153, 91, [
  box([274, 3, 153], [0, 74.5, 0], TT_TOP),
  ...[-1, 1].map((s) => box([274, 0.4, 2], [0, 76.2, s * 75.5], TT_LINE)),
  ...[-1, 1].map((s) => box([2, 0.4, 153], [s * 136, 76.2, 0], TT_LINE)),
  box([274, 0.4, 0.6], [0, 76.2, 0], TT_LINE),
  box([0.8, 15, 151], [0, 83.5, 0], "$desk"),
  box([1.2, 1.2, 151], [0, 91, 0], TT_LINE),
  ...[-1, 1].map((s) => cyl(0.8, 16, [0, 83, s * 75.8], "$metal")),
  ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box([6, 72, 6], [sx * 112, 36, sz * 62], "$metal"))),
  ...[-1, 1].map((sx) => box([6, 6, 124], [sx * 112, 20, 0], "$metal")),
  box([224, 5, 6], [0, 66, 0], "$frame"),
  cyl(8, 1.2, [70, 76.6, 32], "#c0483a"),
  box([3, 1.5, 10], [70, 76.8, 44], "$wood"),
  cyl(8, 1.2, [-90, 76.6, -40], "#2b2b2f"),
  box([3, 1.5, 10], [-90, 76.8, -52], "$wood"),
  ball([4, 4, 4], [-30, 79, 18], "#f6f6f2"),
]);

/** 桌上足球：木箱 + 绿色球场 + 8 根操纵杆（两队各 4 根）。 */
export const FOOSBALL = (() => {
  const parts: Part[] = [
    soft([120, 22, 60], [0, 78, 0], "$wood"),
    box([112, 1, 54], [0, 88, 0], "#5f9a5a"),
    box([1, 0.3, 54], [0, 88.6, 0], TT_LINE),
    ...[-1, 1].flatMap((s) => [box([4, 10, 20], [s * 60, 83, 0], "$frame"), box([8, 74, 8], [s * 52, 37, -24], "$wood"), box([8, 74, 8], [s * 52, 37, 24], "$wood")]),
    box([96, 6, 6], [0, 18, 0], "$wood"),
  ];
  const team = ["#c0483a", "#3f6fa8"];
  for (let i = 0; i < 8; i++) {
    const x = -52.5 + i * 15;
    const side = i % 2 ? 1 : -1;
    parts.push(box([1.6, 1.6, 75], [x, 91, side * 4], "$metal"));
    parts.push(soft([3, 3, 7], [x, 91, side * 41], "$frame"));
    const n = i === 0 || i === 7 ? 1 : 2;
    for (let k = 0; k < n; k++) parts.push(soft([3, 10, 4], [x, 88, n === 1 ? 0 : (k ? 12 : -12)], team[i % 2]));
  }
  return spec("foosball", 140, 75, 95, parts);
})();

// ── 工位装饰（按桌面高度 74cm 建模；workstation-dressing.ts 决定每个工位摆什么） ─────
const DESK_TOP = 74;
export const MUG_COLORS = ["#d9644a", "#3f7cac", "#f2efe9", "#e0b13c", "#5c8f6a"];
const mugs = new Map<string, ObjectSpec>();
export function mugSpec(color: string): ObjectSpec {
  let s = mugs.get(color);
  if (!s) {
    s = spec(`mug:${color}`, 12, 9, 84, [cyl(4, 9, [0, DESK_TOP + 4.5, 0], color), soft([1.5, 5, 4.5], [4.6, DESK_TOP + 4.8, 0], color), cyl(3.4, 0.4, [0, DESK_TOP + 8.6, 0], "#5b3a26")]);
    mugs.set(color, s);
  }
  return s;
}
export const PHOTO_FRAME = spec("photo-frame", 14, 6, 84, [soft([13, 10, 1.4], [0, DESK_TOP + 5.2, 0], "$frame", { rot: [-0.25, 0, 0] }), box([11, 8, 0.3], [0, DESK_TOP + 5.3, 0.6], "#c9b38f", { rot: [-0.25, 0, 0] }), box([1, 6, 4], [0, DESK_TOP + 3, -2.5], "$frame")]);
export const PEN_CUP = spec("pen-cup", 8, 8, 88, [cyl(3.5, 10, [0, DESK_TOP + 5, 0], "$metal"), box([0.6, 7, 0.6], [-1, DESK_TOP + 12, 0.5], "#3f7cac", { rot: [0, 0, 0.12] }), box([0.6, 7, 0.6], [1, DESK_TOP + 12, -0.5], "#c0483a", { rot: [0, 0, -0.1] })]);
export const NOTEBOOK = spec("notebook", 22, 24, 76, [soft([15, 1.2, 21], [0, DESK_TOP + 0.6, 0], "#4d5b6a", { rot: [0, 0.18, 0] }), box([14, 0.3, 20], [0.5, DESK_TOP + 1.3, 0], "#f2efe9", { rot: [0, 0.18, 0] }), box([0.8, 0.8, 13], [9, DESK_TOP + 1.4, 1], "#2b2b2f", { rot: [0, 0.1, 0] })]);
export const BOOK_STACK = spec("book-stack", 24, 18, 83, [soft([22, 3, 16], [0, DESK_TOP + 1.5, 0], "#8eaaa0"), soft([20, 3, 15], [1, DESK_TOP + 4.5, 0.5], "#cfaa7f", { rot: [0, 0.15, 0] }), soft([19, 2.5, 14], [-1, DESK_TOP + 7.3, 0], "#748b9e", { rot: [0, -0.1, 0] })]);
export const SUCCULENT = spec("succulent", 10, 10, 83, [cyl(4, 5, [0, DESK_TOP + 2.5, 0], "$stone"), ball([8, 5, 8], [0, DESK_TOP + 6.5, 0], LEAF_2), ball([4, 4, 4], [1, DESK_TOP + 8.5, 1], "$leaf")]);
export const DESK_LAMP_ON_DESK = { ...DESK_LAMP, id: "desk-lamp@desk", height: DESK_LAMP.height! + DESK_TOP, parts: shift(DESK_LAMP.parts, 0, DESK_TOP, 0) };
export const DUAL_MONITOR_ON_DESK = { ...DUAL_MONITOR, id: "dual-monitor@desk", height: DUAL_MONITOR.height! + DESK_TOP, parts: shift(DUAL_MONITOR.parts, 0, DESK_TOP, 0) };

// 供 object-specs.ts 合并进 PROP_SPECS
export const EXTRA_PROP_SPECS: Record<string, ObjectSpec> = {
  "standing-desk": STANDING_DESK,
  "bench-desk": BENCH_DESK,
  "lounge-chair": LOUNGE_CHAIR,
  "sofa-sectional": SOFA_SECTIONAL,
  "bean-bag": BEAN_BAG,
  ottoman: OTTOMAN,
  "booth-seat": BOOTH_SEAT,
  "bar-stool": BAR_STOOL,
  "side-table": SIDE_TABLE,
  "coffee-table-round": COFFEE_TABLE_ROUND,
  "dining-table": DINING_TABLE,
  credenza: CREDENZA,
  "locker-bank": LOCKER_BANK,
  "shelf-open": OPEN_SHELF,
  copier: COPIER,
  "meeting-tv": MEETING_TV,
  "dual-monitor": DUAL_MONITOR,
  laptop: LAPTOP,
  "desk-lamp": DESK_LAMP,
  "coffee-machine": COFFEE_MACHINE,
  microwave: MICROWAVE,
  "fruit-bowl": FRUIT_BOWL,
  vase: VASE,
  "plant-trailing": PLANT_TRAILING,
  "kitchen-island": KITCHEN_ISLAND,
  "rug-round": RUG_ROUND,
  "wall-art": WALL_ART,
  "coat-rack": COAT_RACK,
  "logo-wall": LOGO_WALL,
  "plant-tree": PLANT_TREE,
  "snake-plant": SNAKE_PLANT,
  "plant-palm": PLANT_PALM,
  "planter-box": PLANTER_BOX,
  "green-wall": GREEN_WALL,
  "pendant-light": PENDANT_LIGHT,
  "pendant-linear": PENDANT_LINEAR,
  "floor-lamp-tripod": FLOOR_LAMP_TRIPOD,
  "glass-partition": GLASS_PARTITION,
  "acoustic-panel": ACOUSTIC_PANEL,
  "focus-pod": FOCUS_POD,
  "ping-pong": PING_PONG,
  foosball: FOOSBALL,
};
