"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Sparkles } from "lucide-react";
import { useAssistantWindow } from "@/stores/assistant-window-store";
import type { AssistantState } from "./state";

const AssistantWindow = dynamic(() => import("./assistant-window").then((m) => m.AssistantWindow), { ssr: false });

/**
 * 右下角的「AI 助手」入口与浮窗。浮窗第一次打开时才加载；关上后保持挂载（对话还在）。
 * 开关、收起、位置与大小按浏览器记住（stores/assistant-window-store.ts）。
 */
export default function AssistantDock({ state, admin }: { state: AssistantState; admin: boolean }) {
  const open = useAssistantWindow((s) => s.open);
  const show = useAssistantWindow((s) => s.show);
  const [mounted, setMounted] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  return (
    <>
      {!open && (
        <button
          ref={launcher}
          type="button"
          data-tour="assistant"
          aria-label="AI 助手"
          title="AI 助手"
          onClick={() => {
            setMounted(true);
            show();
          }}
          className="fixed bottom-4 right-4 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-pop transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:ring-offset-2 active:scale-95 motion-reduce:transition-none print:hidden"
        >
          <Sparkles className="h-5 w-5" />
        </button>
      )}
      {(open || mounted) && (
        <AssistantWindow
          state={state}
          admin={admin}
          onClosed={() => {
            setMounted(true);
            // 关闭后把焦点还给入口按钮（它在下一帧才重新出现）
            requestAnimationFrame(() => launcher.current?.focus());
          }}
        />
      )}
    </>
  );
}
