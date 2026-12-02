"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { useGuideStore } from "./guide-store";
import { findAnchor } from "./dom";
import { placeCard, resolveCurrent, spotlightBox, visibleSteps, type GuideStep } from "./steps";

const CARD_W = 288;

/** 挂在应用外壳里：有指引在放时，把它画到 body 上 */
export function GuideOverlay() {
  const run = useGuideStore((s) => s.run);
  const stop = useGuideStore((s) => s.stop);
  if (!run) return null;
  return createPortal(<GuideTour key={run.nonce} steps={run.steps} onClose={stop} />, document.body);
}

/**
 * 高亮 + 小卡片。打开时整页挡住指针、接管键盘（Esc 关、←/→ 翻页、Tab 在卡片内循环），
 * 关掉后什么都不留。位置每帧跟着锚点走（窗口缩放、滚动、版面变化都能跟上）。
 */
function GuideTour({ steps, onClose }: { steps: GuideStep[]; onClose: () => void }) {
  const [visibleIds, setVisibleIds] = useState<string[] | null>(null);
  const [requested, setRequested] = useState<string | null>(null);
  const currentId = visibleIds ? resolveCurrent(steps, visibleIds, requested) : null;
  const step = steps.find((s) => s.id === currentId) ?? null;
  const index = visibleIds && currentId ? visibleIds.indexOf(currentId) : -1;
  const count = visibleIds?.length ?? 0;
  const last = index === count - 1;

  const cardRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const stepRef = useRef<GuideStep | null>(null);
  const closeRef = useRef(onClose);
  const textId = useId();
  const t = useT("guide");

  useEffect(() => {
    stepRef.current = step;
    closeRef.current = onClose;
  }, [step, onClose]);

  /** 翻页；最后一步再往后 = 完成（只有按钮会这样，方向键停在最后一步） */
  const go = useCallback(
    (delta: 1 | -1, finish = false) => {
      if (!visibleIds || index < 0) return;
      const to = index + delta;
      if (to >= visibleIds.length) {
        if (finish) onClose();
      } else if (to >= 0) setRequested(visibleIds[to]);
    },
    [index, onClose, visibleIds],
  );

  // 每帧：哪些步骤在屏幕上 → 高亮框和卡片的位置（直接写样式，不走渲染）
  useEffect(() => {
    let raf = 0;
    let visKey: string | null = null;
    let spotCss = "";
    let cardCss = "";
    let shown = false;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const ids = visibleSteps(steps, (a) => findAnchor([a]) !== null).map((s) => s.id);
      const key = ids.join("|");
      if (key !== visKey) {
        visKey = key;
        if (ids.length === 0) {
          cancelAnimationFrame(raf);
          closeRef.current();
          return;
        }
        setVisibleIds(ids);
      }
      const s = stepRef.current;
      const spot = spotRef.current;
      const card = cardRef.current;
      if (!s || !spot || !card) return;
      const el = findAnchor(s.anchors);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vp = { w: window.innerWidth, h: window.innerHeight };
      const box = spotlightBox({ x: r.left, y: r.top, w: r.width, h: r.height }, vp);
      const p = placeCard(box, { w: Math.min(CARD_W, vp.w - 24), h: card.offsetHeight }, vp, s.side);
      const nextSpot = `${box.x},${box.y},${box.w},${box.h}`;
      if (nextSpot !== spotCss) {
        spotCss = nextSpot;
        spot.style.transform = `translate(${box.x}px, ${box.y}px)`;
        spot.style.width = `${box.w}px`;
        spot.style.height = `${box.h}px`;
      }
      const nextCard = `${p.x},${p.y},${p.w}`;
      if (nextCard !== cardCss) {
        cardCss = nextCard;
        card.style.transform = `translate(${p.x}px, ${p.y}px)`;
        card.style.width = `${p.w}px`;
      }
      // 第一次就位后才显示并打开过渡，避免从左上角飞进来
      if (!shown) {
        shown = true;
        requestAnimationFrame(() => {
          card.setAttribute("data-ready", "");
          spot.setAttribute("data-ready", "");
        });
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [steps]);

  // 焦点：打开时进卡片，关闭后还给原来的元素
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (currentId) primaryRef.current?.focus({ preventScroll: true });
  }, [currentId]);

  // 键盘：打开期间所有按键都不传给页面（编辑器快捷键、⌘K 等），只认 Esc / ← / → / Tab
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(-1);
      } else if (e.key === "Tab") {
        const items = Array.from(cardRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []);
        if (items.length === 0) return;
        e.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        const to = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + items.length) % items.length;
        items[to].focus();
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const card = cardRef.current;
      if (card && !card.contains(e.target as Node)) primaryRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", swallowKey, true);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", swallowKey, true);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [go, onClose]);

  return (
    <div data-guide className="fixed inset-0 z-[70] print:hidden">
      {/* 挡住下面的地图：打开期间不能拖、不能点 */}
      <div className="absolute inset-0" onPointerDown={(e) => e.preventDefault()} onClick={() => primaryRef.current?.focus()} />
      <div
        ref={spotRef}
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 rounded-[10px] opacity-0 shadow-[0_0_0_200vmax_rgb(9_9_11/0.45)] outline-2 outline-white/80 data-ready:opacity-100 dark:shadow-[0_0_0_200vmax_rgb(0_0_0/0.6)] dark:outline-white/35 motion-safe:data-ready:transition-[transform,width,height,opacity] motion-safe:data-ready:duration-200 motion-safe:data-ready:ease-out"
      />
      {step && (
        <div
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-label={t("label")}
          aria-describedby={textId}
          className="fixed left-0 top-0 rounded-xl border border-border bg-surface p-3 dark:border-border-strong dark:bg-surface-2 text-foreground opacity-0 shadow-pop data-ready:opacity-100 motion-safe:data-ready:transition-[transform,opacity] motion-safe:data-ready:duration-200 motion-safe:data-ready:ease-out"
          style={{ width: CARD_W }}
        >
          <p id={textId} aria-live="polite" className="text-sm font-medium leading-snug">
            {t(`steps.${step.id}`)}
          </p>
          <div className="mt-3 flex items-center gap-2">
            {count > 1 && (
              <div className="flex items-center gap-1" role="img" aria-label={t("stepOf", { current: index + 1, count })}>
                {visibleIds?.map((id) => (
                  <span
                    key={id}
                    className={cn("h-1.5 rounded-full motion-safe:transition-all", id === currentId ? "w-4 bg-foreground" : "w-1.5 bg-border-strong")}
                  />
                ))}
              </div>
            )}
            <div className="ml-auto flex items-center gap-1">
              {!last && (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground" onClick={onClose}>
                  {t("skip")}
                </Button>
              )}
              {index > 0 && (
                <Button variant="outline" size="sm" className="h-7 px-2.5" onClick={() => go(-1)}>
                  {t("prev")}
                </Button>
              )}
              <Button ref={primaryRef} size="sm" className="h-7 px-3" onClick={() => go(1, true)}>
                {last ? t("done") : t("next")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function swallowKey(e: KeyboardEvent) {
  e.stopPropagation();
}
