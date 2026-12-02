/**
 * 手动搭建 / 编辑自定义物件（ObjectSpec DSL）的纯函数：模板、加部件、包围盒、整体缩放、保存前整理。
 * 坐标同 object-spec.ts：cm，y 向上，原点在脚印中心的地面，part.pos 是部件中心。
 */
import type { ObjectCategory } from "./catalog";
import type { ObjectSpec, Part, PartShape } from "./object-spec";
import { boxSpec } from "./object-spec";
import { PROP_SPECS } from "./object-specs";

/** 与 storedSpecSchema 一致的上限 */
export const SPEC_LIMITS = { maxParts: 40, footprint: [5, 600] as const, height: [2, 400] as const, partMin: 0.5 };

export type TemplateKey = "box" | "desk" | "meeting" | "round" | "cabinet" | "shelf" | "sofa" | "standing" | "lounge" | "credenza" | "plant" | "tree" | "pendant" | "floor-lamp";

export interface ObjectTemplate {
  /** 显示名在 objects 词典 templates.<key> */
  key: TemplateKey;
  category: ObjectCategory;
  spec: ObjectSpec;
}

// 内置规格里的部件名（top / modesty …）是内部标识，模板里去掉，列表里按形状显示
const tpl = (key: TemplateKey, category: ObjectCategory, spec: ObjectSpec | undefined): ObjectTemplate => {
  const base = spec ?? boxSpec(key, 100, 100, 100);
  return { key, category, spec: { ...base, parts: base.parts.map(({ name: _internal, ...p }) => (void _internal, p)) } };
};

/** 从内置物件里挑几个当起点（复制后可随意改） */
export const OBJECT_TEMPLATES: ObjectTemplate[] = [
  tpl("box", "decor", boxSpec("box", 100, 60, 80, "$frame")),
  tpl("desk", "desk", PROP_SPECS["desk-straight"]),
  tpl("meeting", "table", PROP_SPECS["meeting-table-6"]),
  tpl("round", "table", PROP_SPECS["round-table-4"]),
  tpl("cabinet", "storage", PROP_SPECS.cabinet),
  tpl("shelf", "storage", PROP_SPECS.bookshelf),
  tpl("sofa", "seating", PROP_SPECS["sofa-2"]),
  tpl("standing", "desk", PROP_SPECS["standing-desk"]),
  tpl("lounge", "seating", PROP_SPECS["lounge-chair"]),
  tpl("credenza", "storage", PROP_SPECS.credenza),
  tpl("plant", "plant", PROP_SPECS.plant),
  tpl("tree", "plant", PROP_SPECS["plant-tree"]),
  tpl("pendant", "lighting", PROP_SPECS["pendant-light"]),
  tpl("floor-lamp", "lighting", PROP_SPECS["floor-lamp-tripod"]),
];

export function cloneSpec(spec: ObjectSpec, id = spec.id): ObjectSpec {
  return { id, footprint: [spec.footprint[0], spec.footprint[1]], height: spec.height, parts: spec.parts.map((p) => ({ ...p, size: [...p.size] as Part["size"], pos: p.pos ? ([...p.pos] as [number, number, number]) : undefined, rot: p.rot ? ([...p.rot] as [number, number, number]) : undefined })) };
}

export interface SpecBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** 部件的轴对齐包围盒（绕 y 旋转时按旋转后的投影计算；x/z 旋转忽略）。 */
export function partBounds(p: Part): SpecBounds {
  const [x, y, z] = p.pos ?? [0, p.size[1] / 2, 0];
  const ry = p.rot?.[1] ?? 0;
  const c = Math.abs(Math.cos(ry));
  const s = Math.abs(Math.sin(ry));
  const hx = (p.size[0] * c + p.size[2] * s) / 2;
  const hz = (p.size[0] * s + p.size[2] * c) / 2;
  const hy = (p.shape === "sphere" ? p.size[0] : p.size[1]) / 2;
  return { minX: x - hx, maxX: x + hx, minY: y - hy, maxY: y + hy, minZ: z - hz, maxZ: z + hz };
}

export function specBounds(spec: ObjectSpec): SpecBounds | null {
  if (spec.parts.length === 0) return null;
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const p of spec.parts) {
    const pb = partBounds(p);
    b.minX = Math.min(b.minX, pb.minX);
    b.maxX = Math.max(b.maxX, pb.maxX);
    b.minY = Math.min(b.minY, pb.minY);
    b.maxY = Math.max(b.maxY, pb.maxY);
    b.minZ = Math.min(b.minZ, pb.minZ);
    b.maxZ = Math.max(b.maxZ, pb.maxZ);
  }
  return b;
}

const DEFAULT_SIZE: Record<PartShape, [number, number, number]> = {
  box: [40, 40, 40],
  rbox: [40, 40, 40],
  cylinder: [30, 40, 30],
  cone: [30, 30, 30],
  sphere: [30, 30, 30],
};

/** 新部件：放在现有部件的正上方中央（空规格则落在地面）。 */
export function newPart(spec: ObjectSpec, shape: PartShape): Part {
  const b = specBounds(spec);
  const size = [...DEFAULT_SIZE[shape]] as [number, number, number];
  const fit = Math.min(1, (spec.footprint[0] * 0.8) / size[0], (spec.footprint[1] * 0.8) / size[2]);
  if (fit < 1) {
    size[0] = round1(size[0] * fit);
    size[2] = round1(size[2] * fit);
    if (shape === "sphere") size[1] = size[0];
  }
  const h = shape === "sphere" ? size[0] : size[1];
  const top = b ? Math.max(0, b.maxY) : 0;
  const part: Part = { shape, size, pos: [0, round1(top + h / 2), 0], color: "$accent" };
  if (shape === "rbox") part.radius = 3;
  return part;
}

/** 整体缩放到新的宽 / 深 / 高（每个轴独立缩放部件的尺寸与位置）。 */
export function scaleSpec(spec: ObjectSpec, w: number, d: number, h: number): ObjectSpec {
  // 高度以部件实际最高点为准（加了部件后 spec.height 可能已经过时）
  const curH = specBounds(spec)?.maxY ?? spec.height ?? h;
  const sx = w / (spec.footprint[0] || w);
  const sz = d / (spec.footprint[1] || d);
  const sy = h / (curH || h);
  return {
    ...spec,
    footprint: [w, d],
    height: h,
    parts: spec.parts.map((p) => {
      const pos = p.pos ?? [0, p.size[1] / 2, 0];
      const next: Part = { ...p, size: [p.size[0] * sx, p.size[1] * sy, p.size[2] * sz], pos: [pos[0] * sx, pos[1] * sy, pos[2] * sz] };
      if (p.shape === "sphere") {
        const k = Math.min(sx, sy, sz);
        next.size = [p.size[0] * k, p.size[0] * k, p.size[0] * k];
      }
      if (p.radius !== undefined) next.radius = p.radius * Math.min(sx, sy, sz);
      return next;
    }),
  };
}

/** 让脚印与总高贴合部件（编辑部件后「尺寸跟着部件走」）；部件整体平移到脚印中心、落地。 */
export function fitToParts(spec: ObjectSpec): ObjectSpec {
  const b = specBounds(spec);
  if (!b) return spec;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const dy = b.minY;
  return {
    ...spec,
    footprint: [round1(clamp(b.maxX - b.minX, ...SPEC_LIMITS.footprint)), round1(clamp(b.maxZ - b.minZ, ...SPEC_LIMITS.footprint))],
    height: round1(clamp(b.maxY - dy, ...SPEC_LIMITS.height)),
    parts: spec.parts.map((p) => {
      const pos = p.pos ?? [0, p.size[1] / 2, 0];
      return { ...p, pos: [round1(pos[0] - cx), round1(pos[1] - dy), round1(pos[2] - cz)] };
    }),
  };
}

/** 保存前整理：数字保留 1 位小数、尺寸不小于下限、没有沉到地下的部件、部件数不超过上限。 */
export function cleanSpec(spec: ObjectSpec, id = spec.id): ObjectSpec {
  const parts = spec.parts.slice(0, SPEC_LIMITS.maxParts).map((p) => {
    const size = p.size.map((v) => round1(Math.max(SPEC_LIMITS.partMin, v))) as Part["size"];
    if (p.shape === "sphere") size[1] = size[2] = size[0];
    const half = (p.shape === "sphere" ? size[0] : size[1]) / 2;
    const pos = p.pos ?? [0, half, 0];
    const out: Part = { shape: p.shape, size, pos: [round1(pos[0]), round1(Math.max(half, pos[1])), round1(pos[2])], color: p.color };
    if (p.rot && p.rot.some((v) => v !== 0)) out.rot = [round3(p.rot[0]), round3(p.rot[1]), round3(p.rot[2])];
    if (p.radius !== undefined) out.radius = round1(Math.max(0, p.radius));
    if (p.segments !== undefined) out.segments = Math.round(p.segments);
    if (p.name) out.name = p.name.slice(0, 40);
    return out;
  });
  const height = spec.height ?? specBounds({ ...spec, parts })?.maxY ?? 10;
  return {
    id,
    footprint: [round1(clamp(spec.footprint[0], ...SPEC_LIMITS.footprint)), round1(clamp(spec.footprint[1], ...SPEC_LIMITS.footprint))],
    height: round1(clamp(height, ...SPEC_LIMITS.height)),
    parts,
  };
}

/** 保存前的阻断问题（空数组 = 可以保存）；文案在 objects 词典 problems.<code>（tooManyParts 带 { max: SPEC_LIMITS.maxParts }）。 */
export type SpecProblem = "name" | "noParts" | "tooManyParts";
export function specProblems(spec: ObjectSpec, name: string): SpecProblem[] {
  const out: SpecProblem[] = [];
  if (!name.trim()) out.push("name");
  if (spec.parts.length === 0) out.push("noParts");
  if (spec.parts.length > SPEC_LIMITS.maxParts) out.push("tooManyParts");
  return out;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}
