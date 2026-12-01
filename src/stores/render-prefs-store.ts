import { create } from "zustand";

/** 「图纸」风格的个人显示偏好（只影响本人当前会话，不保存）。 */
interface RenderPrefsState {
  /** 原图纸不透明度 0..1 */
  drawingOpacity: number;
  /** 原图纸增强：去色 + 色阶（暗色主题下反相） */
  enhance: boolean;
  /** 在原图纸上叠加矢量墙体 / 房间（默认关：原图里已经有了） */
  vectorOverlay: boolean;
  set: (patch: Partial<Omit<RenderPrefsState, "set">>) => void;
}

export const useRenderPrefs = create<RenderPrefsState>((set) => ({
  drawingOpacity: 1,
  enhance: true,
  vectorOverlay: false,
  set: (patch) => set(patch),
}));
