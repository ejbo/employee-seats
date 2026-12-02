"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useAssistantWindow } from "@/stores/assistant-window-store";
import { useAiStatus } from "@/hooks/use-ai-status";
import { useT } from "@/i18n/client";
import { FloatingWindow } from "@/components/ui/floating-window";
import { AiReminder } from "@/components/ai-settings/ai-reminder";
import { AssistantChat } from "./assistant-panel";

/**
 * 助手浮窗：有可用的模型就是对话（演示访客自带 key 时随请求带上）；没有时只有一句话指回顶栏「AI 模型」
 * （AI 只在那里配置）。
 */
export function AssistantWindow({ onClosed }: { onClosed: () => void }) {
  const { open, minimized, rect, focusRequest, close, setMinimized, setRect } = useAssistantWindow();
  const { ai, chat, headers } = useAiStatus(open);
  const t = useT("assistant");

  return (
    <FloatingWindow
      open={open}
      minimized={minimized}
      rect={rect}
      onRectChange={setRect}
      onMinimizedChange={setMinimized}
      onClose={() => {
        close();
        onClosed();
      }}
      focusRequest={focusRequest}
      titleId="assistant-window-title"
      title={
        <>
          <Sparkles className="h-4 w-4 shrink-0" />
          {t("title")}
        </>
      }
    >
      {chat ? (
        <AssistantChat active={open} aiHeaders={headers} onHandOff={() => setMinimized(true)} />
      ) : ai ? (
        <AiReminder className="m-4 text-sm" />
      ) : (
        <Loader2 className="m-4 h-4 w-4 animate-spin text-muted-foreground" />
      )}
    </FloatingWindow>
  );
}
