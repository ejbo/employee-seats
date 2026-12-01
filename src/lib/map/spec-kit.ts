/**
 * 写内置规格（ObjectSpec）用的小工具：部件构造、整体平移 / 抬高、朝向换算。纯函数，不依赖 three。
 * 坐标同 object-spec.ts：cm，y 向上，原点在脚印中心的地面，part.pos 是部件中心，正面朝 +z。
 */
import type { ObjectSpec, Part } from "./object-spec";

type Pos = NonNullable<Part["pos"]>;

export const box = (size: Part["size"], pos: Pos, color: string, extra: Partial<Part> = {}): Part => ({ shape: "box", size, pos, color, ...extra });
export const soft = (size: Part["size"], pos: Pos, color: string, extra: Partial<Part> = {}): Part => ({ shape: "rbox", size, pos, color, ...extra });
/** 圆柱：r = 半径 */
export const cyl = (r: number, h: number, pos: Pos, color: string, extra: Partial<Part> = {}): Part => ({ shape: "cylinder", size: [r * 2, h, r * 2], pos, color, ...extra });
/** 锥台：r = 底面半径（顶面 × CONE_TOP）；倒置（上大下小）传 flip */
export const cone = (r: number, h: number, pos: Pos, color: string, flip = false, extra: Partial<Part> = {}): Part => ({ shape: "cone", size: [r * 2, h, r * 2], pos, color, ...(flip ? { rot: [Math.PI, 0, 0] as [number, number, number] } : {}), ...extra });
export const ball = (size: Part["size"], pos: Pos, color: string, extra: Partial<Part> = {}): Part => ({ shape: "sphere", size, pos, color, ...extra });
export const spec = (id: string, w: number, d: number, height: number, parts: Part[]): ObjectSpec => ({ id, footprint: [w, d], height, parts });
/** 四条细腿（家具四角向内 7cm） */
export const feet = (w: number, d: number, h: number, color = "$metal"): Part[] => [-1, 1].flatMap((x) => [-1, 1].map((z) => soft([4, h, 4], [x * (w / 2 - 7), h / 2, z * (d / 2 - 7)], color)));

/**
 * 先绕自身 x 轴倾斜 pitch（正值让 +z 端向下、+y 端向 +z），再绕竖直轴转 yaw：换算成 three 的 XYZ 欧拉角。
 * 用来摆放向外伸展的叶片、斜撑的灯脚（Ry(yaw) · Rx(pitch) 的分解）。
 */
export function yawPitch(yaw: number, pitch: number): [number, number, number] {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  // R = Ry · Rx；three 的 XYZ 分解：b = asin(m13)，a = atan2(-m23, m33)，c = atan2(-m12, m11)
  const m13 = sy * cp;
  const m23 = -sp;
  const m33 = cy * cp;
  const m12 = sy * sp;
  const m11 = cy;
  const b = Math.asin(Math.max(-1, Math.min(1, m13)));
  return [round(Math.atan2(-m23, m33)), round(b), round(Math.atan2(-m12, m11))];
}

/** 整体平移（cm） */
export function shift(parts: Part[], dx: number, dy: number, dz: number): Part[] {
  return parts.map((p) => {
    const [x, y, z] = p.pos ?? [0, p.size[1] / 2, 0];
    return { ...p, pos: [x + dx, y + dy, z + dz] };
  });
}

/** 规格整体抬高（桌面上的物件：工位装饰按桌面高度摆放） */
export function lift(s: ObjectSpec, dy: number, id = `${s.id}@${dy}`): ObjectSpec {
  return { ...s, id, height: (s.height ?? 0) + dy, parts: shift(s.parts, 0, dy, 0) };
}

/** 绕竖直轴转 180°（正面朝 -z）：位置取反、欧拉角按 Ry(π)·R 换算 */
export function turnAround(parts: Part[]): Part[] {
  return parts.map((p) => {
    const [x, y, z] = p.pos ?? [0, p.size[1] / 2, 0];
    const r = p.rot ?? [0, 0, 0];
    return { ...p, pos: [-x, y, -z], rot: [-r[0], r[1] + Math.PI, r[2]] };
  });
}

function round(v: number): number {
  // || 0：把 -0 规整成 0
  return Math.round(v * 1e4) / 1e4 || 0;
}
