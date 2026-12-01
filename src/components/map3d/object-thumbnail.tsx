"use client";

/**
 * 物件库卡片用的 3D 缩略图：一个离屏 WebGLRenderer 串行渲染（只占一个 WebGL 上下文），结果缓存成 data URL。
 * 与 3D 视图看到的一致：有 glTF 的用 glTF（meshopt 解码器内置，不访问外网），否则用程序化规格。
 * WebGL 不可用 / 加载失败时返回 null，调用方显示 2D 俯视符号兜底。
 */
import { useEffect, useSyncExternalStore } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { ObjectSpec } from "@/lib/map/object-spec";
import { readPalette, type Palette3D } from "@/lib/map3d/palette";
import { withBasePath } from "@/lib/base-path";
import { useTheme } from "@/components/theme/theme-provider";
import { resolveColor, unitGeometry } from "./procedural-object";

export type ThumbSource = { kind: "spec"; spec: ObjectSpec } | { kind: "glb"; url: string; fallback: ObjectSpec };

const W = 160;
const H = 120;
const M = 0.01;

// ── 外部存储（useSyncExternalStore）──────────────────────────────────────────
const cache = new Map<string, string | null>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let queue: Promise<void> = Promise.resolve();

function emit() {
  for (const l of listeners) l();
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** 规格内容的短哈希（编辑后缩略图跟着刷新） */
export function specKey(spec: ObjectSpec): string {
  const s = JSON.stringify(spec.parts) + spec.footprint.join("x") + (spec.height ?? "");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

// ── 渲染 ───────────────────────────────────────────────────────────────────
let renderer: THREE.WebGLRenderer | null | undefined;
function getRenderer(): THREE.WebGLRenderer | null {
  if (renderer !== undefined) return renderer;
  try {
    const canvas = document.createElement("canvas");
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setSize(W, H, false);
    r.toneMapping = THREE.NeutralToneMapping;
    r.setClearColor(0x000000, 0);
    renderer = r;
  } catch {
    renderer = null;
  }
  return renderer;
}

const gltfCache = new Map<string, Promise<THREE.Object3D>>();
function loadGlb(url: string): Promise<THREE.Object3D> {
  let p = gltfCache.get(url);
  if (!p) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    p = loader.loadAsync(withBasePath(url)).then((g) => g.scene);
    gltfCache.set(url, p);
  }
  return p;
}

function buildSpec(spec: ObjectSpec, palette: Palette3D): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  for (const part of spec.parts) {
    const glassy = part.color === "$glass";
    const mat = new THREE.MeshStandardMaterial({ color: resolveColor(part.color, palette), roughness: glassy ? 0.15 : 0.7, transparent: glassy, opacity: glassy ? 0.35 : 1 });
    materials.push(mat);
    const mesh = new THREE.Mesh(unitGeometry(part.shape), mat);
    const [x, y, z] = part.pos ?? [0, 0, 0];
    mesh.position.set(x * M, y * M, z * M);
    if (part.rot) mesh.rotation.set(part.rot[0], part.rot[1], part.rot[2]);
    mesh.scale.set(part.size[0] * M, part.size[1] * M, part.size[2] * M);
    group.add(mesh);
  }
  return { group, dispose: () => materials.forEach((m) => m.dispose()) };
}

function shoot(r: THREE.WebGLRenderer, object: THREE.Object3D, palette: Palette3D): string {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(palette.isDark ? "#4a4f5a" : "#ffffff", palette.isDark ? "#15151a" : "#c4c8ce", 1.1));
  const sun = new THREE.DirectionalLight("#ffffff", 1.7);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  scene.add(object);
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(0.05, box.getSize(new THREE.Vector3()).length() / 2);
  const fov = 26;
  const camera = new THREE.PerspectiveCamera(fov, W / H, 0.01, 100);
  const dir = new THREE.Vector3(1, 0.9, 1.35).normalize();
  camera.position.copy(center).addScaledVector(dir, (radius / Math.sin((fov / 2) * (Math.PI / 180))) * 0.98);
  camera.lookAt(center);
  r.render(scene, camera);
  scene.remove(object);
  return r.domElement.toDataURL("image/webp", 0.92);
}

async function render(key: string, source: ThumbSource): Promise<void> {
  const r = getRenderer();
  if (!r) {
    cache.set(key, null);
    return;
  }
  const palette = readPalette();
  try {
    if (source.kind === "glb") {
      try {
        const scene = (await loadGlb(source.url)).clone(true);
        cache.set(key, shoot(r, scene, palette));
        return;
      } catch {
        // glTF 失败：用程序化规格
      }
    }
    const spec = source.kind === "spec" ? source.spec : source.fallback;
    const { group, dispose } = buildSpec(spec, palette);
    cache.set(key, shoot(r, group, palette));
    dispose();
  } catch {
    cache.set(key, null);
  }
}

function request(key: string, source: ThumbSource) {
  if (cache.has(key) || pending.has(key)) return;
  pending.add(key);
  queue = queue
    .then(() => render(key, source))
    .then(() => new Promise<void>((res) => setTimeout(res, 0)))
    .finally(() => {
      pending.delete(key);
      emit();
    });
}

/** 返回缩略图 data URL；渲染中为 undefined，失败为 null。 */
export function useObjectThumbnail(key: string, source: ThumbSource | null): string | null | undefined {
  const { theme } = useTheme();
  const fullKey = `${theme}:${key}`;
  const url = useSyncExternalStore(
    subscribe,
    () => cache.get(fullKey),
    () => undefined,
  );
  useEffect(() => {
    if (!source) return;
    // 不用 rAF：后台标签页里 rAF 不触发，离屏渲染本身不需要它
    const id = setTimeout(() => request(fullKey, source), 0);
    return () => clearTimeout(id);
  }, [fullKey, source]);
  return url;
}

export function ObjectThumbnail({ thumbKey, source, fallback, className }: { thumbKey: string; source: ThumbSource | null; fallback: React.ReactNode; className?: string }) {
  const url = useObjectThumbnail(thumbKey, source);
  if (!url) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element -- 本地离屏渲染出的 data URL
  return <img src={url} alt="" draggable={false} className={className} width={W} height={H} />;
}
