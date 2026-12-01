"use client";

/** 物件规格的 3D 预览（物件编辑器 / 照片生成用）：可拖动旋转；选中的部件用半透明蓝色罩出来，地面画出占地框。 */
import { useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { specHeight, type ObjectSpec } from "@/lib/map/object-spec";
import { readPalette, type Palette3D } from "@/lib/map3d/palette";
import { useTheme } from "@/components/theme/theme-provider";
import { ProceduralObject } from "./procedural-object";

const M = 0.01;
/** 选中部件的包围框（单位立方体的 12 条棱） */
const BOX_EDGES = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));

export function ObjectPreview({ spec, highlightPart = null }: { spec: ObjectSpec; highlightPart?: number | null }) {
  const { theme } = useTheme();
  const [palette, setPalette] = useState<Palette3D>(() => readPalette());
  useEffect(() => {
    const id = requestAnimationFrame(() => setPalette(readPalette()));
    return () => cancelAnimationFrame(id);
  }, [theme]);
  const size = Math.max(spec.footprint[0], spec.footprint[1], specHeight(spec), 20) * M;
  const part = highlightPart !== null ? spec.parts[highlightPart] : undefined;
  const footprint = useMemo(() => {
    const [w, d] = spec.footprint;
    const pts = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
      [-w / 2, -d / 2],
    ].map(([x, z]) => new THREE.Vector3(x * M, 0.002, z * M));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [spec.footprint]);
  useEffect(() => () => footprint.dispose(), [footprint]);
  return (
    <Canvas dpr={[1, 1.5]} shadows camera={{ position: [size * 1.6, size * 1.3, size * 1.8], fov: 40, near: 0.05, far: 50 }} gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping }} style={{ background: palette.canvas }}>
      <hemisphereLight args={[palette.isDark ? "#3a3f4a" : "#ffffff", palette.isDark ? "#15151a" : "#cfd3d8", 0.9]} />
      <directionalLight position={[3, 5, 4]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[size * 4, size * 4]} />
        <meshStandardMaterial color={palette.floor} roughness={0.95} />
      </mesh>
      <gridHelper args={[size * 4, Math.max(4, Math.round(size * 4)), palette.grid, palette.grid]} position={[0, 0.001, 0]} />
      <lineLoop geometry={footprint}>
        <lineBasicMaterial color={palette.info} />
      </lineLoop>
      <ProceduralObject spec={spec} position={[0, 0, 0]} p={palette} />
      {part && (
        <lineSegments
          geometry={BOX_EDGES}
          position={(part.pos ?? [0, 0, 0]).map((v) => v * M) as [number, number, number]}
          rotation={part.rot ?? [0, 0, 0]}
          scale={part.size.map((v) => v * M * 1.04 + 0.006) as [number, number, number]}
          renderOrder={10}
        >
          <lineBasicMaterial color={palette.info} transparent opacity={0.95} depthTest={false} />
        </lineSegments>
      )}
      <OrbitControls makeDefault target={[0, size * 0.4, 0]} enablePan={false} minDistance={size * 0.6} maxDistance={size * 6} />
    </Canvas>
  );
}
