"use client";

/**
 * ObjectSpec DSL 渲染器：
 * - <ProceduralObject> 单件（物件库道具、自定义物件预览、编辑器里的放置预览）
 * - <ProceduralInstances> 整层批量：所有部件按「形状 × 材质类」分组成 InstancedMesh（单位几何体 + 每实例矩阵 + 每实例颜色），
 *   整层工位与家具只有十来个 draw call。材质类：实体 / 玻璃（半透明）/ 灯光（$light，自发光、不受光照、不投影）。
 *
 * 实例矩阵直接写进 InstancedMesh（不经过每个实例一个 React 组件），所以上万个部件也只是一次循环；
 * 实例矩阵是网格的局部坐标，父级的入场缩放（grow-in）自然生效，不需要逐帧重算。
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { CONE_TOP, type ObjectSpec, type Part, type PartShape } from "@/lib/map/object-spec";
import type { Palette3D } from "@/lib/map3d/palette";

const M = 0.01;

export interface ColorCtx {
  accent?: string | null;
  /** 显示器点亮 */
  lit?: boolean;
  /** 桌面颜色覆盖（预留 / 悬停） */
  deskOverride?: string | null;
  /** 向地板色混合的比例（部门筛选变暗） */
  dim?: number;
}

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
export function mixColor(a: string, b: string, t: number): string {
  _c1.set(a);
  _c2.set(b);
  return `#${_c1.lerp(_c2, t).getHexString()}`;
}

const _gray = new THREE.Color();
/** 白模：任意颜色按亮度压成浅灰，再往桌面白靠 */
function clayOf(color: string, p: Palette3D): string {
  _gray.set(color);
  const l = 0.299 * _gray.r + 0.587 * _gray.g + 0.114 * _gray.b;
  _gray.setRGB(l, l, l);
  return mixColor(`#${_gray.getHexString()}`, p.desk, 0.7);
}

export function resolveColor(color: string, p: Palette3D, ctx: ColorCtx = {}): string {
  // 白模：不用部门色 / 自定义色；悬停高亮仍然保留一点
  if (p.clay) ctx = { ...ctx, accent: null, deskOverride: ctx.deskOverride ? mixColor(p.desk, p.info, 0.35) : null };
  let out: string;
  if (!color.startsWith("$")) out = p.clay ? clayOf(color, p) : color;
  else {
    switch (color) {
      case "$desk":
        out = ctx.deskOverride ?? p.desk;
        break;
      case "$frame":
        out = p.deskEdge;
        break;
      case "$chair":
        out = ctx.accent ?? p.chair;
        break;
      case "$accent":
        // 白模里强调色也压成灰
        out = ctx.accent ?? (p.clay ? p.frame : p.info);
        break;
      case "$screen":
        out = ctx.lit ? p.screenOn : p.monitor;
        break;
      case "$metal":
        out = p.metal;
        break;
      case "$leaf":
        out = p.leaf;
        break;
      case "$pot":
        out = p.pot;
        break;
      case "$wood":
        out = p.wood;
        break;
      case "$fabric":
        out = p.fabric;
        break;
      case "$glass":
        out = p.glass;
        break;
      case "$stone":
        out = p.marble;
        break;
      case "$cushion":
        out = p.cushion;
        break;
      case "$light":
        out = p.light;
        break;
      default:
        out = p.desk;
    }
  }
  return ctx.dim ? mixColor(out, p.floor, ctx.dim) : out;
}

// ── 单位几何体 ───────────────────────────────────────────────────────────────
const UNIT: Record<PartShape, THREE.BufferGeometry> = {
  box: new THREE.BoxGeometry(1, 1, 1),
  rbox: new RoundedBoxGeometry(1, 1, 1, 2, 0.06),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
  cone: new THREE.CylinderGeometry(0.5 * CONE_TOP, 0.5, 1, 20),
  sphere: new THREE.SphereGeometry(0.5, 14, 10),
};
export function unitGeometry(shape: PartShape): THREE.BufferGeometry {
  return UNIT[shape];
}

/** 部件的材质类：玻璃半透明，灯光自发光 */
export type PartClass = "solid" | "glass" | "light";
export function partClass(part: Pick<Part, "color">): PartClass {
  return part.color === "$glass" ? "glass" : part.color === "$light" ? "light" : "solid";
}

function partScale(part: Part): [number, number, number] {
  return [part.size[0] * M, part.size[1] * M, part.size[2] * M];
}
function partPos(part: Part): [number, number, number] {
  const p = part.pos ?? [0, 0, 0];
  return [p[0] * M, p[1] * M, p[2] * M];
}

// ── 单件 ───────────────────────────────────────────────────────────────────
const matCache = new Map<string, THREE.Material>();
export function materialFor(color: string, opacity: number, cls: PartClass): THREE.Material {
  const key = `${color}:${opacity}:${cls}`;
  let m = matCache.get(key);
  if (!m) {
    if (cls === "light") m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false });
    else {
      const glassy = cls === "glass";
      m = new THREE.MeshStandardMaterial({ color, roughness: glassy ? 0.15 : 0.7, metalness: glassy ? 0.1 : 0, transparent: opacity < 1 || glassy, opacity: glassy ? Math.min(opacity, 0.35) : opacity, depthWrite: opacity >= 1 && !glassy });
    }
    matCache.set(key, m);
  }
  return m;
}

export function ProceduralObject({
  spec,
  position,
  rotationY = 0,
  scale,
  p,
  ctx,
  opacity = 1,
}: {
  spec: ObjectSpec;
  position: [number, number, number];
  rotationY?: number;
  /** 脚印相对规格的缩放（用户改了物件尺寸） */
  scale?: [number, number, number];
  p: Palette3D;
  ctx?: ColorCtx;
  opacity?: number;
}) {
  const parts = useMemo(() => spec.parts.map((part) => ({ part, color: resolveColor(part.color, p, ctx), cls: partClass(part) })), [ctx, p, spec.parts]);
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      {parts.map(({ part, color, cls }, i) => (
        <mesh key={i} geometry={UNIT[part.shape]} material={materialFor(color, opacity, cls)} position={partPos(part)} rotation={part.rot ?? [0, 0, 0]} scale={partScale(part)} castShadow={cls === "solid"} receiveShadow={cls !== "light"} />
      ))}
    </group>
  );
}

// ── 批量实例 ─────────────────────────────────────────────────────────────────
export interface InstanceItem {
  key: string;
  spec: ObjectSpec;
  position: [number, number, number];
  rotationY: number;
  scale?: [number, number, number];
  ctx?: ColorCtx;
  /** 整件半透明（停用的工位） */
  transparent?: boolean;
}

const SHAPES: PartShape[] = ["box", "rbox", "cylinder", "cone", "sphere"];
const CLASSES: PartClass[] = ["solid", "glass", "light"];

/** 部件自身的局部矩阵（位置 · 旋转 · 尺寸）；规格大多是常量，按部件对象缓存 */
const partMatrixCache = new WeakMap<Part, THREE.Matrix4>();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
function partMatrix(part: Part): THREE.Matrix4 {
  let m = partMatrixCache.get(part);
  if (!m) {
    const r = part.rot ?? [0, 0, 0];
    m = new THREE.Matrix4().compose(_v.set(...partPos(part)), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(...partScale(part)));
    partMatrixCache.set(part, m);
  }
  return m;
}

interface BatchData {
  count: number;
  matrices: Float32Array;
  colors: Float32Array;
}

/** 把一组物件里属于（形状, 材质类）的部件摊平成实例矩阵 + 颜色 */
function collect(items: InstanceItem[], shape: PartShape, cls: PartClass, p: Palette3D): BatchData {
  let count = 0;
  for (const it of items) {
    const itemCls = it.transparent ? "glass" : null;
    for (const part of it.spec.parts) if (part.shape === shape && (itemCls && partClass(part) !== "light" ? itemCls : partClass(part)) === cls) count++;
  }
  const matrices = new Float32Array(count * 16);
  const colors = new Float32Array(count * 3);
  if (!count) return { count, matrices, colors };
  const colorCache = new Map<string, THREE.Color>();
  const base = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  let i = 0;
  for (const it of items) {
    const itemCls = it.transparent ? "glass" : null;
    let based = false;
    for (const part of it.spec.parts) {
      if (part.shape !== shape) continue;
      const pc = partClass(part);
      if ((itemCls && pc !== "light" ? itemCls : pc) !== cls) continue;
      if (!based) {
        base.compose(pos.set(...it.position), q.setFromAxisAngle(up, it.rotationY), it.scale ? scl.set(...it.scale) : scl.set(1, 1, 1));
        based = true;
      }
      m.multiplyMatrices(base, partMatrix(part)).toArray(matrices, i * 16);
      const hex = resolveColor(part.color, p, it.ctx);
      let c = colorCache.get(hex);
      if (!c) {
        c = new THREE.Color(hex);
        colorCache.set(hex, c);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      i++;
    }
  }
  return { count, matrices, colors };
}

/** 容量按 2 的幂取整：数量小幅变化（悬停、改一件家具）时复用同一个 InstancedMesh */
function capacityFor(n: number): number {
  return Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, n))));
}

function BatchMaterial({ cls }: { cls: PartClass }) {
  if (cls === "light") return <meshBasicMaterial color="#ffffff" toneMapped={false} />;
  if (cls === "glass") return <meshStandardMaterial color="#ffffff" roughness={0.15} metalness={0.1} transparent opacity={0.4} depthWrite={false} />;
  return <meshStandardMaterial color="#ffffff" roughness={0.7} />;
}

function ShapeBatch({ shape, cls, data }: { shape: PartShape; cls: PartClass; data: BatchData }) {
  const invalidate = useThree((s) => s.invalidate);
  const ref = useRef<THREE.InstancedMesh>(null);
  const capacity = capacityFor(data.count);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    if (!m.instanceColor || m.instanceColor.count < capacity) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    m.instanceMatrix.array.set(data.matrices);
    m.instanceColor.array.set(data.colors);
    m.count = data.count;
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    invalidate();
  }, [capacity, data, invalidate]);
  // 实例分布在整层，包围球没有意义：关掉视锥剔除
  return (
    <instancedMesh key={capacity} ref={ref} args={[UNIT[shape], undefined, capacity]} castShadow={cls === "solid"} receiveShadow={cls !== "light"} frustumCulled={false}>
      <BatchMaterial cls={cls} />
    </instancedMesh>
  );
}

export function ProceduralInstances({ items, p }: { items: InstanceItem[]; p: Palette3D }) {
  const batches = useMemo(() => {
    const out: { shape: PartShape; cls: PartClass; data: BatchData }[] = [];
    for (const cls of CLASSES) for (const shape of SHAPES) {
      const data = collect(items, shape, cls, p);
      if (data.count) out.push({ shape, cls, data });
    }
    return out;
  }, [items, p]);
  return (
    <group>
      {batches.map((b) => (
        <ShapeBatch key={`${b.cls}:${b.shape}`} shape={b.shape} cls={b.cls} data={b.data} />
      ))}
    </group>
  );
}
