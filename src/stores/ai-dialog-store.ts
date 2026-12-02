/**
 * 顶栏「AI 模型」对话框开着没有。全站只有这一个 AI 配置处：别处的提示语点「AI 模型」也是打开它
 * （components/ai-settings/ai-reminder.tsx）；旧的 /admin/ai 链接跳到 `/?ai` 打开它。
 */
import { create } from "zustand";

interface AiDialogState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useAiDialog = create<AiDialogState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

export function openAiDialog(): void {
  useAiDialog.getState().setOpen(true);
}
