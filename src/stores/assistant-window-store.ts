/**
 * AI 助手浮窗的界面状态：开着没有、收起没有、位置与大小。按浏览器记在 localStorage 里
 * （读写都包在 try/catch 里；存不了就只在本页有效）。只在浏览器里用（助手浮窗不做服务端渲染）。
 */
import { create } from "zustand";

export interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface AssistantWindowState {
  open: boolean;
  minimized: boolean;
  /** null = 默认位置（右下角） */
  rect: WindowRect | null;
  /** 用户主动打开时加一：浮窗据此把焦点放进去（刷新后恢复打开时不抢焦点） */
  focusRequest: number;
  show: () => void;
  close: () => void;
  setMinimized: (minimized: boolean) => void;
  setRect: (rect: WindowRect) => void;
}

const STORAGE_KEY = "seats.assistant.window";

type Persisted = Pick<AssistantWindowState, "open" | "minimized" | "rect">;

function isRect(v: unknown): v is WindowRect {
  const r = v as WindowRect | null;
  return !!r && [r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n));
}

function load(): Partial<Persisted> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as Partial<Persisted>;
    return { open: v.open === true, minimized: v.minimized === true, rect: isRect(v.rect) ? v.rect : null };
  } catch {
    return {};
  }
}

function save(s: Persisted) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ open: s.open, minimized: s.minimized, rect: s.rect }));
  } catch {
    // 隐私模式 / 存储已满：只在本页有效
  }
}

export const useAssistantWindow = create<AssistantWindowState>()((set, get) => {
  const commit = (patch: Partial<Persisted>) => {
    set(patch);
    save(get());
  };
  return {
    open: false,
    minimized: false,
    rect: null,
    focusRequest: 0,
    ...load(),
    show: () => {
      set((s) => ({ focusRequest: s.focusRequest + 1 }));
      commit({ open: true, minimized: false });
    },
    close: () => commit({ open: false, minimized: false }),
    setMinimized: (minimized) => {
      if (!minimized) set((s) => ({ focusRequest: s.focusRequest + 1 }));
      commit({ minimized });
    },
    setRect: (rect) => commit({ rect }),
  };
});
