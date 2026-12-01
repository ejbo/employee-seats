"use client";

import { createContext, useContext, useEffect } from "react";
import { useGuideStore } from "./guide-store";
import { GuideOverlay } from "./guide-tour";
import { autoStartAllowed, findAnchor, overlayOpen, safeStorage, typing } from "./dom";
import { markSeen, readSeen, type GuideStep, type TourId } from "./steps";

const GuideUserContext = createContext<string | null>(null);

/** 应用外壳里挂一次：提供当前用户（已看过记录按人存）并画出正在放的指引 */
export function GuideProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  return (
    <GuideUserContext.Provider value={userId}>
      {children}
      <GuideOverlay />
    </GuideUserContext.Provider>
  );
}

const FIRST_DELAY_MS = 900;
const RETRY_MS = 500;
const IDLE_MS = 800;
const MAX_TRIES = 20;

/**
 * 第一次来时自动放一遍：等页面空闲（没按着指针、刚才没操作、没开对话框 / 菜单、没在输入）
 * 且至少有一步在屏幕上才开始。开着对话框（如户型图向导）时一直等，关掉再放；
 * 其余情况一直在操作就这次作罢（不记为看过，下次再试）。读不到 / 写不进存储就不自动放。
 */
export function useGuideAutoStart(tour: TourId, steps: GuideStep[], enabled: boolean, isIdle?: () => boolean) {
  const userId = useContext(GuideUserContext);
  useEffect(() => {
    if (!enabled || !userId || steps.length === 0) return;
    const storage = safeStorage();
    const seen = readSeen(storage, userId);
    if (!seen || seen.has(tour) || !autoStartAllowed()) return;

    let last = performance.now();
    let down = false;
    let tries = 0;
    let timer = 0;
    const touch = () => {
      last = performance.now();
    };
    const onDown = () => {
      down = true;
      touch();
    };
    const onUp = () => {
      down = false;
      touch();
    };
    const opts = { capture: true, passive: true } as const;
    window.addEventListener("pointerdown", onDown, opts);
    window.addEventListener("pointerup", onUp, opts);
    window.addEventListener("pointercancel", onUp, opts);
    window.addEventListener("keydown", touch, opts);
    window.addEventListener("wheel", touch, opts);

    const check = () => {
      const g = useGuideStore.getState();
      const visible = document.visibilityState === "visible";
      const overlay = overlayOpen();
      const ready =
        visible &&
        !overlay &&
        !down &&
        performance.now() - last >= IDLE_MS &&
        !g.run &&
        !typing() &&
        (!isIdle || isIdle()) &&
        steps.some((s) => findAnchor(s.anchors));
      if (ready) {
        if (markSeen(storage, userId, tour)) g.start(tour, steps);
        return;
      }
      // 后台标签页、开着对话框时不计次
      if (visible && !overlay) tries++;
      if (tries < MAX_TRIES) timer = window.setTimeout(check, RETRY_MS);
    };
    timer = window.setTimeout(check, FIRST_DELAY_MS);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", onDown, opts);
      window.removeEventListener("pointerup", onUp, opts);
      window.removeEventListener("pointercancel", onUp, opts);
      window.removeEventListener("keydown", touch, opts);
      window.removeEventListener("wheel", touch, opts);
    };
  }, [enabled, userId, tour, steps, isIdle]);
}
