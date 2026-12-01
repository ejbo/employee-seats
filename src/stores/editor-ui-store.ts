import { create } from "zustand";
import type { Tool } from "./editor-store";

/**
 * 编辑器里跨组件的 UI 开关（对话框、物件库等），不进历史、不持久化。
 * 楼层页顶栏也通过它把「导入户型图 / 物件库 / 画房间」带进编辑模式（pendingTool 在编辑器载入后生效）。
 */
interface EditorUiState {
  floorplanWizardOpen: boolean;
  setFloorplanWizardOpen: (open: boolean) => void;
  libraryOpen: boolean;
  setLibraryOpen: (open: boolean) => void;
  toggleLibrary: () => void;
  /** 进入编辑器后要切换到的工具 */
  pendingTool: Tool | null;
  setPendingTool: (tool: Tool | null) => void;
  seatArrayOpen: boolean;
  setSeatArrayOpen: (open: boolean) => void;
}

export const useEditorUiStore = create<EditorUiState>((set) => ({
  floorplanWizardOpen: false,
  setFloorplanWizardOpen: (open) => set({ floorplanWizardOpen: open }),
  libraryOpen: false,
  setLibraryOpen: (open) => set({ libraryOpen: open }),
  toggleLibrary: () => set((s) => ({ libraryOpen: !s.libraryOpen })),
  pendingTool: null,
  setPendingTool: (tool) => set({ pendingTool: tool }),
  seatArrayOpen: false,
  setSeatArrayOpen: (open) => set({ seatArrayOpen: open }),
}));
