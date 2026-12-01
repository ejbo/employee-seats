"use client";

/**
 * 楼梯 / 电梯的 3D 模型（与 2D 共用 lib/map/fixtures 的规划）。
 * - 楼梯：实心踏步（实例化）+ 前缘防滑条 + 休息平台 + 斜扶手与立柱；高于剖切高度的踏步不画
 * - 电梯：轿厢（拉丝钢）+ 中分门 + 到站灯；渲染风格下门周期性开合，开门时轿厢点亮、灯光洒到门外
 * 场景是按需渲染（frameloop=demand），有电梯动画时用 30fps 的定时器 invalidate。
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Instance, Instances } from "@react-three/drei";
import * as THREE from "three";
import { doorOpenAt, fixturePhase, type Fixture, type Frame, type StairPlan } from "@/lib/map/fixtures";
import type { Palette3D } from "@/lib/map3d/palette";
import { useInstanceFrames } from "./grow-in";

const M = 0.01;
const PERIOD = 10;
type V3 = [number, number, number];
interface Box {
  pos: V3;
  scale: V3;
  rotX?: number;
}

function frameProps(f: Frame): { position: V3; rotation: V3 } {
  return { position: [f.cx * M, 0, f.cy * M], rotation: [0, (-f.rot * Math.PI) / 180, 0] };
}

export function Fixtures3D({ fixtures, p, wallHeight, animate, detailed }: { fixtures: Fixture[]; p: Palette3D; /** 当前墙高（m），也是剖切高度 */ wallHeight: number; animate: boolean; detailed: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const stairs = fixtures.filter((f) => f.kind === "stairs");
  const elevators = fixtures.filter((f) => f.kind === "elevator");
  const hasElevator = elevators.length > 0;
  useEffect(() => {
    if (!animate || !hasElevator) return;
    const id = window.setInterval(() => invalidate(), 1000 / 30);
    return () => window.clearInterval(id);
  }, [animate, hasElevator, invalidate]);
  return (
    <group>
      {stairs.length > 0 && <StairsMeshes fixtures={stairs} p={p} cut={Math.max(wallHeight * 100, 160)} detailed={detailed} />}
      {elevators.map((f) => (
        <ElevatorMesh key={f.id} fixture={f} p={p} height={wallHeight} animate={animate} />
      ))}
    </group>
  );
}

// ── 楼梯 ────────────────────────────────────────────────────────────────────
function stairBoxes(plan: StairPlan, cut: number, standalone: boolean) {
  const steps: Box[] = [];
  const noses: Box[] = [];
  const landings: Box[] = [];
  const rails: Box[] = [];
  const posts: Box[] = [];
  plan.flights.forEach((f, fi) => {
    const visible = f.steps.filter((s) => s.top <= cut);
    for (const s of visible) {
      const t = Math.min(s.top, 32);
      steps.push({ pos: [(s.x + s.w / 2) * M, ((s.top - t / 2) * M), (s.y + s.h / 2) * M], scale: [s.w * M, t * M, s.h * M] });
      noses.push({ pos: [(s.x + s.w / 2) * M, (s.top + 0.4) * M, (s.nose + (f.dir === -1 ? -2.5 : 2.5)) * M], scale: [s.w * M - 0.03, 0.008, 0.04] });
    }
    if (visible.length < 2) return;
    const xs = plan.well ? [fi === 0 ? plan.well.x - 5 : plan.well.x + plan.well.w + 5] : standalone ? [f.x + 5, f.x + f.w - 5] : [f.x + f.w - 5];
    const first = visible[0];
    const last = visible[visible.length - 1];
    const z0 = first.y + first.h / 2;
    const z1 = last.y + last.h / 2;
    const h0 = first.top + 90;
    const h1 = last.top + 90;
    const len = Math.hypot(z1 - z0, h1 - h0) * M;
    for (const x of xs) {
      rails.push({ pos: [x * M, ((h0 + h1) / 2) * M, ((z0 + z1) / 2) * M], scale: [0.045, 0.045, len + 0.06], rotX: Math.atan2(-(h1 - h0), z1 - z0) });
      visible.forEach((s, i) => {
        if (i % 3 === 0 || i === visible.length - 1) posts.push({ pos: [x * M, (s.top + 45) * M, (s.y + s.h / 2) * M], scale: [0.03, 0.9, 0.03] });
      });
    }
  });
  for (const l of plan.landings) if (l.top <= cut) landings.push({ pos: [(l.x + l.w / 2) * M, (l.top - 7) * M, (l.y + l.h / 2) * M], scale: [l.w * M, 0.14, l.h * M] });
  return { steps, noses, landings, rails, posts };
}

function BoxBatch({ items, color, roughness = 0.8, metalness = 0, shadows = true }: { items: { frame: Frame; box: Box }[]; color: string; roughness?: number; metalness?: number; shadows?: boolean }) {
  const { frames, phase } = useInstanceFrames();
  if (!items.length) return null;
  return (
    <Instances key={`${items.length}:${phase}`} limit={items.length} frames={frames} castShadow={shadows} receiveShadow frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} />
      {items.map(({ frame, box }, i) => (
        <group key={i} {...frameProps(frame)}>
          <Instance position={box.pos} scale={box.scale} rotation={[box.rotX ?? 0, 0, 0]} />
        </group>
      ))}
    </Instances>
  );
}

function StairsMeshes({ fixtures, p, cut, detailed }: { fixtures: Fixture[]; p: Palette3D; cut: number; detailed: boolean }) {
  const batches = useMemo(() => {
    const out = { steps: [] as { frame: Frame; box: Box }[], noses: [] as { frame: Frame; box: Box }[], landings: [] as { frame: Frame; box: Box }[], rails: [] as { frame: Frame; box: Box }[], posts: [] as { frame: Frame; box: Box }[] };
    for (const f of fixtures) {
      if (f.kind !== "stairs") continue;
      const b = stairBoxes(f.plan, cut, f.source === "object");
      for (const key of Object.keys(out) as (keyof typeof out)[]) for (const box of b[key]) out[key].push({ frame: f.frame, box });
    }
    return out;
  }, [cut, fixtures]);
  return (
    <group>
      <BoxBatch items={batches.steps} color={p.stone} roughness={0.85} />
      <BoxBatch items={batches.landings} color={p.stone} roughness={0.85} />
      {detailed && <BoxBatch items={batches.noses} color={p.stoneNose} roughness={0.6} shadows={false} />}
      <BoxBatch items={batches.rails} color={p.rail} roughness={0.45} />
      <BoxBatch items={batches.posts} color={p.steelDark} roughness={0.4} metalness={0.4} />
    </group>
  );
}

// ── 电梯 ────────────────────────────────────────────────────────────────────
let spill: THREE.CanvasTexture | null = null;
/** 门外地面的光斑：上实下虚的渐变 */
function spillTexture(): THREE.CanvasTexture {
  if (spill) return spill;
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  spill = new THREE.CanvasTexture(c);
  return spill;
}

function ElevatorMesh({ fixture, p, height, animate }: { fixture: Fixture; p: Palette3D; height: number; animate: boolean }) {
  const { car, doorW, frontY } = fixture.kind === "elevator" ? fixture.plan : { car: { x: 0, y: 0, w: 0, h: 0 }, doorW: 0, frontY: 0 };
  const standalone = fixture.source === "object";
  const { W, D } = fixture.frame;
  const H = height;
  const doorH = Math.min(H, 2.1);
  const carH = Math.min(H, 2.3);
  const leafW = (doorW / 2) * M;
  const left = useRef<THREE.Mesh>(null);
  const right = useRef<THREE.Mesh>(null);
  const floorMat = useRef<THREE.MeshStandardMaterial>(null);
  const lanternMat = useRef<THREE.MeshStandardMaterial>(null);
  const spillMat = useRef<THREE.MeshBasicMaterial>(null);
  const phase = useMemo(() => fixturePhase(fixture.id, PERIOD), [fixture.id]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const open = animate ? doorOpenAt(t, PERIOD) : 0;
    const slide = open * (leafW - 0.03);
    if (left.current) left.current.position.x = -leafW / 2 - slide;
    if (right.current) right.current.position.x = leafW / 2 + slide;
    if (floorMat.current) floorMat.current.emissiveIntensity = open * 0.7;
    if (spillMat.current) spillMat.current.opacity = open * 0.5;
    const u = (((t % PERIOD) + PERIOD) % PERIOD) / PERIOD;
    if (lanternMat.current) lanternMat.current.emissiveIntensity = animate && u > 0.44 && u < 0.9 ? 2.4 : 0.3;
  });

  const cx = (car.x + car.w / 2) * M;
  const cz = (car.y + car.h / 2) * M;
  const wallT = 0.1;
  const half = (doorW / 2) * M;
  const side = (W / 2) * M - half;
  const outside = (frontY + (standalone ? 1 : 15)) * M;
  return (
    <group {...frameProps(fixture.frame)}>
      {standalone && (
        <group>
          {(
            [
              [[0, H / 2, (-D / 2) * M + wallT / 2], [W * M, H, wallT]],
              [[(-W / 2) * M + wallT / 2, H / 2, 0], [wallT, H, D * M]],
              [[(W / 2) * M - wallT / 2, H / 2, 0], [wallT, H, D * M]],
              [[-(half + side / 2), H / 2, (D / 2) * M - wallT / 2], [side, H, wallT]],
              [[half + side / 2, H / 2, (D / 2) * M - wallT / 2], [side, H, wallT]],
              ...(H > doorH + 0.05 ? [[[0, doorH + (H - doorH) / 2, (D / 2) * M - wallT / 2], [doorW * M, H - doorH, wallT]] as [V3, V3]] : []),
            ] as [V3, V3][]
          ).map(([pos, size], i) => (
            <mesh key={i} position={pos} castShadow receiveShadow>
              <boxGeometry args={size} />
              <meshStandardMaterial color={p.wall} roughness={0.85} />
            </mesh>
          ))}
          <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[W * M - wallT, D * M - wallT]} />
            <meshStandardMaterial color={p.shaft} roughness={1} />
          </mesh>
        </group>
      )}
      {/* 轿厢 */}
      <mesh position={[cx, 0.015, cz]} receiveShadow>
        <boxGeometry args={[car.w * M, 0.03, car.h * M]} />
        <meshStandardMaterial ref={floorMat} color={p.steel} metalness={0.45} roughness={0.4} emissive={p.carLight} emissiveIntensity={0} />
      </mesh>
      <mesh position={[cx, carH / 2, car.y * M + 0.01]} castShadow receiveShadow>
        <boxGeometry args={[car.w * M, carH, 0.02]} />
        <meshStandardMaterial color={p.steel} metalness={0.6} roughness={0.32} />
      </mesh>
      {[car.x * M + 0.01, (car.x + car.w) * M - 0.01].map((x, i) => (
        <mesh key={i} position={[x, carH / 2, cz]} castShadow receiveShadow>
          <boxGeometry args={[0.02, carH, car.h * M]} />
          <meshStandardMaterial color={p.steel} metalness={0.6} roughness={0.32} />
        </mesh>
      ))}
      <mesh position={[cx, Math.min(0.9, carH - 0.06), car.y * M + 0.05]}>
        <boxGeometry args={[car.w * M - 0.14, 0.03, 0.03]} />
        <meshStandardMaterial color={p.steelDark} metalness={0.7} roughness={0.25} />
      </mesh>
      {/* 门套 + 中分门 */}
      {[-1, 1].map((sgn) => (
        <mesh key={sgn} position={[sgn * (half + 0.03), doorH / 2, (frontY - 6) * M]} castShadow>
          <boxGeometry args={[0.06, doorH, 0.12]} />
          <meshStandardMaterial color={p.steelDark} metalness={0.5} roughness={0.35} />
        </mesh>
      ))}
      <mesh ref={left} position={[-leafW / 2, doorH / 2, (frontY - 8) * M]}>
        <boxGeometry args={[leafW - 0.005, doorH, 0.03]} />
        <meshStandardMaterial color={p.steel} metalness={0.65} roughness={0.28} />
      </mesh>
      <mesh ref={right} position={[leafW / 2, doorH / 2, (frontY - 8) * M]}>
        <boxGeometry args={[leafW - 0.005, doorH, 0.03]} />
        <meshStandardMaterial color={p.steel} metalness={0.65} roughness={0.28} />
      </mesh>
      {/* 到站灯 */}
      <mesh position={[half + 0.18, Math.max(0.3, Math.min(H - 0.1, 2.25)), outside]}>
        <boxGeometry args={[0.1, 0.05, 0.02]} />
        <meshStandardMaterial ref={lanternMat} color={p.lantern} emissive={p.lantern} emissiveIntensity={0.3} toneMapped={false} />
      </mesh>
      {/* 门外光斑 */}
      <mesh position={[0, 0.007, outside + 0.45]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[doorW * M + 0.6, 0.9]} />
        <meshBasicMaterial ref={spillMat} map={spillTexture()} color={p.carLight} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
