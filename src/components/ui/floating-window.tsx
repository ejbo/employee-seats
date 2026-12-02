"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronUp, Minus, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/i18n/client";
import type { WindowRect } from "@/stores/assistant-window-store";
import { Button } from "./button";

const MARGIN = 8;
const MIN_W = 320;
const MIN_H = 360;
/** 窄屏（手机）改成底部面板：不能拖动 / 改大小 */
const SHEET_BELOW = 640;

type Dir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** 窗口整个留在视口里（视口变小时跟着缩，视口变回来时用回记住的大小）。 */
export function clampRect(r: WindowRect, vw: number, vh: number): WindowRect {
  const w = clamp(r.w, Math.min(MIN_W, vw - 2 * MARGIN), vw - 2 * MARGIN);
  const h = clamp(r.h, Math.min(MIN_H, vh - 2 * MARGIN), vh - 2 * MARGIN);
  return { x: clamp(r.x, MARGIN, vw - w - MARGIN), y: clamp(r.y, MARGIN, vh - h - MARGIN), w, h };
}

/** 默认：右下角，顶栏（56px）以下。 */
export function defaultRect(vw: number, vh: number): WindowRect {
  const w = Math.min(420, vw - 32);
  const h = Math.min(640, vh - 56 - 32);
  return { x: vw - w - 16, y: vh - h - 16, w, h };
}

/** 按方向改大小：拖动的那条边动，对边不动；不小于最小尺寸、不出视口。 */
export function resizeRect(start: WindowRect, dir: Dir, dx: number, dy: number, vw: number, vh: number): WindowRect {
  let { x, y, w, h } = start;
  if (dir.includes("e")) w = clamp(start.w + dx, MIN_W, vw - MARGIN - start.x);
  if (dir.includes("s")) h = clamp(start.h + dy, MIN_H, vh - MARGIN - start.y);
  if (dir.includes("w")) {
    const right = start.x + start.w;
    x = clamp(start.x + dx, MARGIN, right - MIN_W);
    w = right - x;
  }
  if (dir.includes("n")) {
    const bottom = start.y + start.h;
    y = clamp(start.y + dy, MARGIN, bottom - MIN_H);
    h = bottom - y;
  }
  return { x, y, w, h };
}

function subscribeViewport(cb: () => void) {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
}
const viewportSnapshot = () => `${window.innerWidth}x${window.innerHeight}`;

function useViewport() {
  const size = useSyncExternalStore(subscribeViewport, viewportSnapshot, () => "1280x800");
  const [vw, vh] = size.split("x").map(Number);
  return { vw, vh };
}

const HANDLES: { dir: Dir; className: string }[] = [
  { dir: "n", className: "-top-1 left-3 right-3 h-2 cursor-ns-resize" },
  { dir: "s", className: "-bottom-1 left-3 right-3 h-2 cursor-ns-resize" },
  { dir: "w", className: "-left-1 top-3 bottom-3 w-2 cursor-ew-resize" },
  { dir: "e", className: "-right-1 top-3 bottom-3 w-2 cursor-ew-resize" },
  { dir: "nw", className: "-left-1 -top-1 h-4 w-4 cursor-nwse-resize" },
  { dir: "ne", className: "-right-1 -top-1 h-4 w-4 cursor-nesw-resize" },
  { dir: "sw", className: "-left-1 -bottom-1 h-4 w-4 cursor-nesw-resize" },
  { dir: "se", className: "-right-1 -bottom-1 h-4 w-4 cursor-nwse-resize" },
];

interface Gesture {
  mode: Dir | "move";
  sx: number;
  sy: number;
  start: WindowRect;
  /** 最近一次的位置（松手时保存它：快速拖动时 pointerup 可能早于重新渲染） */
  last: WindowRect | null;
}

/**
 * 不挡页面的浮动窗口：没有遮罩、不变暗、不困住焦点，页面照常可点、可滚、可拖地图。拖标题栏移动，
 * 拖边 / 角改大小，可收起成右下角的标题条、可关闭（内容保持挂载，重新打开还在）。焦点在窗口里时 Esc 关闭，
 * 键盘事件不再冒泡到页面（编辑器快捷键不会误触）。窄屏变成底部面板，同样不遮页面。
 */
export function FloatingWindow({
  open,
  minimized,
  rect: stored,
  onRectChange,
  onClose,
  onMinimizedChange,
  title,
  titleId,
  actions,
  focusRequest,
  children,
}: {
  open: boolean;
  minimized: boolean;
  rect: WindowRect | null;
  onRectChange: (rect: WindowRect) => void;
  onClose: () => void;
  onMinimizedChange: (minimized: boolean) => void;
  title: ReactNode;
  titleId: string;
  /** 标题栏右侧、收起按钮之前 */
  actions?: ReactNode;
  /** 变化时把焦点放进窗口（[data-autofocus] 优先） */
  focusRequest: number;
  children: ReactNode;
}) {
  const t = useT("assistant.window");
  const { vw, vh } = useViewport();
  const sheet = vw < SHEET_BELOW;
  const [live, setLive] = useState<WindowRect | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const root = useRef<HTMLElement>(null);
  const focused = useRef(0);
  const rect = live ?? clampRect(stored ?? defaultRect(vw, vh), vw, vh);

  useEffect(() => {
    if (!open || minimized || !focusRequest || focused.current === focusRequest) return;
    // 只在真的把焦点放进去之后才记下（开发模式下 effect 会先清理再重跑一次）
    const focusInside = () => {
      const box = root.current;
      if (!box || focused.current === focusRequest) return;
      if (!box.contains(document.activeElement)) {
        const el = box.querySelector<HTMLElement>("[data-autofocus]:not([disabled])") ?? box.querySelector<HTMLElement>("textarea:not([disabled]), input:not([disabled])");
        if (!el) return;
        el.focus();
      }
      focused.current = focusRequest;
    };
    // 第一次打开时窗口内容是按需加载的：多试两次，焦点已在窗口里就不动
    const frame = requestAnimationFrame(focusInside);
    const timers = [150, 500].map((ms) => setTimeout(focusInside, ms));
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
    };
  }, [open, minimized, focusRequest]);

  const begin = (mode: Gesture["mode"], e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || sheet || minimized) return;
    if (mode === "move" && (e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { mode, sx: e.clientX, sy: e.clientY, start: rect, last: null };
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;
    g.last = g.mode === "move" ? clampRect({ ...g.start, x: g.start.x + dx, y: g.start.y + dy }, vw, vh) : resizeRect(g.start, g.mode, dx, dy, vw, vh);
    setLive(g.last);
  };
  const end = (e: ReactPointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g) return;
    move(e);
    gesture.current = null;
    if (g.last) onRectChange(g.last);
    setLive(null);
  };

  const placement = minimized
    ? sheet
      ? "inset-x-0 bottom-0"
      : "bottom-4 right-4 w-72"
    : sheet
      ? "inset-x-0 bottom-0 h-[min(80dvh,640px)]"
      : "";
  return (
    <section
      ref={root}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      hidden={!open}
      data-floating-window
      className={cn("fixed z-40 print:hidden", placement)}
      style={!minimized && !sheet ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h } : undefined}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
        // 焦点在窗口里：按键只属于窗口（不触发地图 / 编辑器的快捷键）
        e.stopPropagation();
      }}
    >
      <div className={cn("flex h-full flex-col overflow-hidden border border-border bg-surface text-foreground shadow-pop", sheet ? "rounded-t-2xl" : "rounded-2xl")}>
        <header
          className={cn("flex h-11 shrink-0 touch-none select-none items-center gap-2 px-3", !minimized && "border-b border-border", !sheet && !minimized && "cursor-grab active:cursor-grabbing", minimized && "cursor-pointer")}
          onDoubleClick={(e) => {
            if (!(e.target as HTMLElement).closest("button, a")) onMinimizedChange(!minimized);
          }}
          onClick={(e) => {
            if (minimized && !(e.target as HTMLElement).closest("button, a")) onMinimizedChange(false);
          }}
          onPointerDown={(e) => begin("move", e)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        >
          <h2 id={titleId} className="flex min-w-0 flex-1 items-center gap-2 truncate text-sm font-semibold">
            {title}
          </h2>
          {!minimized && actions}
          <Button variant="ghost" size="icon-sm" aria-label={minimized ? t("expand") : t("minimize")} title={minimized ? t("expand") : t("minimize")} onClick={() => onMinimizedChange(!minimized)}>
            {minimized ? <ChevronUp className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={t("close")} title={t("close")} onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col" hidden={minimized}>
          {children}
        </div>
      </div>
      {!sheet &&
        !minimized &&
        HANDLES.map((h) => (
          <div key={h.dir} aria-hidden className={cn("absolute touch-none", h.className)} onPointerDown={(e) => begin(h.dir, e)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
        ))}
    </section>
  );
}
