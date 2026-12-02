"use client";

/**
 * 房间地面（程序化贴图）、实例化墙块 + 顶盖、门框 + 门扇。
 */
import { useEffect, useMemo } from "react";
import { Instance, Instances } from "@react-three/drei";
import * as THREE from "three";
import type { RoomEl } from "@/lib/map/types";
import { useT } from "@/i18n/client";
import type { DerivedWalls } from "@/lib/map/walls";
import type { DoorGeom } from "@/lib/map/doors";
import { labelTexture } from "@/lib/map3d/label-texture";
import type { Palette3D } from "@/lib/map3d/palette";
import { floorTextureKind, getFloorTexture } from "@/lib/map3d/textures";
import { useInstanceFrames } from "./grow-in";

const M = 0.01;
/** 剖切高度：墙只到 1.1m，不挡座位 */
export const WALL_H = 1.1;
const CAP_H = 0.02;

/** 3D 房间名的基准字高（cm）：标签平面 2.4 × 1.2 m 上 48px / 128px 的字 */
export const ROOM_LABEL_3D = 45;

/**
 * 房间地面 + 房间名。
 * label = 标签中心（cm）与字高（cm）；null = 不显示（房间里放不下）。
 * variant：
 * - textured：按房间类型的程序化材质（标准 / 渲染）
 * - clay：白模素色地面（「图纸」风格、没有原图纸时）
 * - drawing：不画（地面和房间名都以原图纸为准；「图纸」风格、有原图纸时）
 */
export function RoomFloor({ room, p, label: placement, variant = "textured" }: { room: RoomEl; p: Palette3D; label: { x: number; y: number; fontSize: number } | null; variant?: "textured" | "clay" | "drawing" }) {
  const shape = useMemo(() => {
    const sh = new THREE.Shape();
    room.points.forEach(([x, y], i) => (i === 0 ? sh.moveTo(x * M, y * M) : sh.lineTo(x * M, y * M)));
    sh.closePath();
    return sh;
  }, [room.points]);
  const kind = variant === "textured" ? floorTextureKind(room) : "plain";
  const texture = kind === "plain" ? null : getFloorTexture(kind, p.isDark);
  const tl = useT("labels");
  const name = room.name || tl(`roomType.${room.type}`);
  const label = useMemo(() => labelTexture(name, "", { fg: p.sub, sub: p.sub, bg: "rgba(0,0,0,0)" }), [name, p.sub]);
  useEffect(() => () => label.dispose(), [label]);
  if (variant === "drawing") return null;
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} receiveShadow>
        <shapeGeometry args={[shape]} />
        {texture ? <meshStandardMaterial map={texture} roughness={kind === "marble" ? 0.35 : 0.95} side={THREE.DoubleSide} /> : <meshStandardMaterial color={p.room} roughness={0.95} side={THREE.DoubleSide} />}
      </mesh>
      {placement && (
        // 高于地毯（1.2cm），避免与它 z-fighting
        <mesh position={[placement.x * M, 0.02, placement.y * M]} rotation={[-Math.PI / 2, 0, 0]} scale={placement.fontSize / ROOM_LABEL_3D}>
          <planeGeometry args={[2.4, 1.2]} />
          <meshBasicMaterial map={label} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

/**
 * 墙块：单位盒实例按块缩放；顶盖是第二组实例（略宽、略亮）。
 * 关掉视锥剔除：InstancedMesh 的包围球只在首帧算一次，那时实例矩阵还没就位，放大后墙会被误剔除。
 */
export function WallsInstanced({ derived, p, height = WALL_H, baseboard = false }: { derived: DerivedWalls; p: Palette3D; height?: number; /** 渲染风格：墙脚踢脚线 */ baseboard?: boolean }) {
  const { frames, phase } = useInstanceFrames();
  const items = useMemo(() => {
    const out = derived.pieces.map((w) => ({ position: [(w.x + w.w / 2) * M, height / 2, (w.y + w.h / 2) * M] as [number, number, number], scale: [w.w * M, height, w.h * M] as [number, number, number], rotation: 0 }));
    for (const d of derived.diagonals) {
      const dx = (d.b[0] - d.a[0]) * M;
      const dz = (d.b[1] - d.a[1]) * M;
      out.push({ position: [((d.a[0] + d.b[0]) / 2) * M, height / 2, ((d.a[1] + d.b[1]) / 2) * M], scale: [Math.hypot(dx, dz) + d.thickness * M, height, d.thickness * M], rotation: -Math.atan2(dz, dx) });
    }
    return out;
  }, [derived, height]);
  if (!items.length) return null;
  return (
    <group>
      <Instances key={`wall:${items.length}:${phase}`} limit={items.length} frames={frames} castShadow receiveShadow frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={p.wall} roughness={0.85} />
        {items.map((it, i) => (
          <Instance key={i} position={it.position} scale={it.scale} rotation={[0, it.rotation, 0]} />
        ))}
      </Instances>
      <Instances key={`cap:${items.length}:${phase}`} limit={items.length} frames={frames} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={p.wallCap} roughness={0.6} />
        {items.map((it, i) => (
          <Instance key={i} position={[it.position[0], height + CAP_H / 2, it.position[2]]} scale={[it.scale[0] + 0.02, CAP_H, it.scale[2] + 0.02]} rotation={[0, it.rotation, 0]} />
        ))}
      </Instances>
      {baseboard && (
        <Instances key={`base:${items.length}:${phase}`} limit={items.length} frames={frames} receiveShadow frustumCulled={false}>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color={p.baseboard} roughness={0.5} />
          {items.map((it, i) => (
            <Instance key={i} position={[it.position[0], 0.04, it.position[2]]} scale={[it.scale[0] + 0.016, 0.08, it.scale[2] + 0.016]} rotation={[0, it.rotation, 0]} />
          ))}
        </Instances>
      )}
    </group>
  );
}

/** 门：门框两侧 + 门楣，门扇绕铰链开 35°。 */
export function Doors({ doors, p, height = WALL_H }: { doors: DoorGeom[]; p: Palette3D; height?: number }) {
  if (!doors.length) return null;
  return (
    <group>
      {doors.map((geom) => {
        const w = geom.w * M;
        const cx = ((geom.a[0] + geom.b[0]) / 2) * M;
        const cz = ((geom.a[1] + geom.b[1]) / 2) * M;
        const t = Math.max(0.06, geom.thickness * M);
        const hingeX = geom.hinge === "start" ? -w / 2 : w / 2;
        const open = ((geom.hinge === "start" ? 1 : -1) * geom.swingSign * 35 * Math.PI) / 180;
        return (
          <group key={geom.id} position={[cx, 0, cz]} rotation={[0, (-geom.rotation * Math.PI) / 180, 0]}>
            <mesh position={[-w / 2 - 0.02, height / 2, 0]} castShadow>
              <boxGeometry args={[0.04, height, t + 0.02]} />
              <meshStandardMaterial color={p.frame} roughness={0.7} />
            </mesh>
            <mesh position={[w / 2 + 0.02, height / 2, 0]} castShadow>
              <boxGeometry args={[0.04, height, t + 0.02]} />
              <meshStandardMaterial color={p.frame} roughness={0.7} />
            </mesh>
            <group position={[hingeX, 0, 0]} rotation={[0, open, 0]}>
              <mesh position={[geom.hinge === "start" ? w / 2 : -w / 2, height / 2, 0]} castShadow>
                <boxGeometry args={[w, height, 0.04]} />
                <meshStandardMaterial color={p.doorLeaf} roughness={0.55} />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}
