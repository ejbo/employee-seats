"use client";

/**
 * 入场动画：墙 / 家具 / 楼梯电梯从地面「长」出来（y 方向 0 → 1，缓出，0.9s）。
 * trigger 变化时重播（切换显示风格）；系统开启「减弱动态效果」时直接到位。
 *
 * 里面的 drei <Instances> 平时只在挂载后算两帧实例矩阵（frames={2}，省 CPU）；但父级在长高时
 * 世界矩阵每帧都在变，只算两帧会把父级的 0.001 缩放「烤」进实例（家具变成几十米高的柱子）。
 * 所以长高期间让它们每帧重算，长完后换 key 重新挂载、在静止状态下再算两帧：用 useInstanceFrames()。
 */
import { createContext, useContext, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";

const DURATION = 0.9;

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

const GrowingContext = createContext(false);

/** 实例批次的 frames / key 后缀：长高期间每帧更新，静止后两帧。 */
export function useInstanceFrames(): { frames: number; phase: string } {
  const growing = useContext(GrowingContext);
  return { frames: growing ? Infinity : 2, phase: growing ? "grow" : "still" };
}

export function GrowIn({ trigger, onDone, children }: { trigger: string; onDone?: () => void; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const state = useRef<{ trigger: string | null; start: number | null }>({ trigger: null, start: null });
  const [doneFor, setDoneFor] = useState<string | null>(null);
  useFrame(({ clock, invalidate }) => {
    const g = ref.current;
    if (!g) return;
    const s = state.current;
    const finish = () => {
      setDoneFor(trigger);
      onDone?.();
    };
    if (s.trigger !== trigger) {
      s.trigger = trigger;
      s.start = reducedMotion() ? null : clock.elapsedTime;
      if (s.start === null) {
        g.scale.y = 1;
        finish();
        return;
      }
    }
    if (s.start === null) return;
    const t = Math.min(1, (clock.elapsedTime - s.start) / DURATION);
    g.scale.y = Math.max(0.001, 1 - Math.pow(1 - t, 3));
    if (t >= 1) {
      s.start = null;
      finish();
    }
    invalidate();
  });
  return (
    <GrowingContext.Provider value={doneFor !== trigger}>
      <group ref={ref}>{children}</group>
    </GrowingContext.Provider>
  );
}
