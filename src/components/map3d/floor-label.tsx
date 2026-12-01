"use client";

import { useEffect, useMemo } from "react";
import type { LabelEl } from "@/lib/map/types";
import { labelTexture } from "@/lib/map3d/label-texture";

export function FloorLabel({ label, color }: { label: LabelEl; color: string }) {
  const texture = useMemo(() => labelTexture(label.text, "", { fg: label.color ?? color, sub: color, bg: "rgba(0,0,0,0)" }), [label.text, label.color, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  const w = Math.max(label.fontSize * 2, label.text.length * label.fontSize) / 100;
  return <group position={[label.x / 100, 0.03, label.y / 100]} rotation={[0, -label.rotation * Math.PI / 180, 0]}><mesh position={[w / 2, 0, -label.fontSize / 200]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[w, Math.max(0.3, w / 2)]} /><meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} /></mesh></group>;
}
