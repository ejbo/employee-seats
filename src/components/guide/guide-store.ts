import { create } from "zustand";
import type { GuideStep, TourId } from "./steps";

/**
 * 当前在放哪一趟指引 + 当前页面能重放什么（由页面登记，用户菜单据此显示「使用指引」）。
 */
interface GuideState {
  run: { tour: TourId; steps: GuideStep[]; nonce: number } | null;
  replay: (() => void) | null;
  start: (tour: TourId, steps: GuideStep[]) => void;
  stop: () => void;
  setReplay: (fn: (() => void) | null) => void;
}

let nonce = 0;

export const useGuideStore = create<GuideState>((set) => ({
  run: null,
  replay: null,
  start: (tour, steps) => set({ run: { tour, steps, nonce: ++nonce } }),
  stop: () => set({ run: null }),
  setReplay: (fn) => set({ replay: fn }),
}));
