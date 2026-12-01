"use client";

/**
 * 「图纸」风格的 3D 地面：把导入的原图纸铺在楼板上（与 2D 同样的增强：去色 + 色阶，暗色主题反相）。
 * 在 canvas 里逐像素处理一次，最长边不超过 4096px。
 */
import { useEffect, useState } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { withBasePath } from "@/lib/base-path";

const M = 0.01;
const MAX_SIDE = 4096;

export function processDrawing(img: HTMLImageElement, opts: { enhance: boolean; isDark: boolean }): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, c.width, c.height);
  if (!opts.enhance && !opts.isDark) return c;
  const data = g.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    let v = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
    if (opts.enhance) v = Math.min(1, Math.max(0, v * 1.55 - 0.38));
    if (opts.isDark) v = 0.8 - 0.73 * v;
    const out = Math.round(v * 255);
    px[i] = px[i + 1] = px[i + 2] = out;
  }
  g.putImageData(data, 0, 0);
  return c;
}

export function DrawingUnderlay({ fileKey, x, y, w, h, opacity, enhance, isDark }: { fileKey: string; x: number; y: number; w: number; h: number; opacity: number; enhance: boolean; isDark: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (cancelled) return;
      const t = new THREE.CanvasTexture(processDrawing(img, { enhance, isDark }));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      setTexture(t);
      invalidate();
    };
    img.src = withBasePath(`/api/files/${fileKey}`);
    return () => {
      cancelled = true;
    };
  }, [enhance, fileKey, invalidate, isDark]);
  useEffect(() => () => texture?.dispose(), [texture]);
  if (!texture) return null;
  return (
    <mesh position={[(x + w / 2) * M, 0.003, (y + h / 2) * M]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[w * M, h * M]} />
      <meshStandardMaterial map={texture} roughness={1} transparent={opacity < 1} opacity={opacity} depthWrite={opacity >= 1} />
    </mesh>
  );
}
