"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, SlidersHorizontal, Sparkles } from "lucide-react";
import { guestKeyHeaders, useGuestKey } from "@/lib/ai/byok-client";
import { useAssistantWindow } from "@/stores/assistant-window-store";
import { FloatingWindow } from "@/components/ui/floating-window";
import { Button } from "@/components/ui/button";
import { AiKeyForm, GuestKeyCard, useOpenAiSettings } from "@/components/ai-settings/ai-key-form";
import { AI_USES } from "@/components/ai-settings/ai-settings";
import { AssistantChat } from "./assistant-panel";
import type { AssistantState } from "./state";

const USES = [...AI_USES.chat, ...AI_USES.vision].join(" · ");
// 演示访客的对话请求带上浏览器里存的 key；其他人什么都不带（用服务器配置的模型）
const byokHeaders = () => guestKeyHeaders();
const noHeaders = () => ({});

/** 助手浮窗：有模型就是对话；没有时管理员 / 访客直接在这里填 key，其他人看到一句说明。 */
export function AssistantWindow({ state, admin, onClosed }: { state: AssistantState; admin: boolean; onClosed: () => void }) {
  const { open, minimized, rect, focusRequest, close, setMinimized, setRect } = useAssistantWindow();
  const guestKey = useGuestKey();
  const openSettings = useOpenAiSettings();
  const [keyView, setKeyView] = useState(false);
  // 刚在窗口里连上：对话出现时把焦点放进输入框
  const [connected, setConnected] = useState(false);
  const ready = state === "ready" || (state === "byok" && Boolean(guestKey));
  const showKey = state === "byok" && (!guestKey || keyView);

  const actions =
    state === "byok" && guestKey ? (
      <Button variant={keyView ? "secondary" : "ghost"} size="icon-sm" aria-label="我的 API key" title="我的 API key" aria-pressed={keyView} onClick={() => setKeyView((v) => !v)}>
        <KeyRound className="h-4 w-4" />
      </Button>
    ) : state === "ready" && admin ? (
      <Button asChild variant="ghost" size="icon-sm" aria-label="AI 模型设置" title="AI 模型设置">
        <Link href="/admin/ai" onClick={openSettings}>
          <SlidersHorizontal className="h-4 w-4" />
        </Link>
      </Button>
    ) : null;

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
          AI 助手
        </>
      }
      actions={actions}
    >
      {showKey ? (
        <div className="space-y-3 p-4">
          {guestKey ? <GuestKeyCard /> : <SetupHeading />}
          {!guestKey && <AiKeyForm mode="guest" autoFocus onConnected={() => setConnected(true)} />}
          {guestKey && (
            <Button size="sm" variant="outline" onClick={() => setKeyView(false)}>
              回到对话
            </Button>
          )}
        </div>
      ) : ready ? (
        <AssistantChat active={open} autoFocus={connected} aiHeaders={state === "byok" ? byokHeaders : noHeaders} onHandOff={() => setMinimized(true)} />
      ) : state === "setup" ? (
        <div className="space-y-3 p-4">
          <SetupHeading />
          <AiKeyForm mode="admin" autoFocus onConnected={() => setConnected(true)} />
        </div>
      ) : (
        <p role="status" className="m-4 rounded-lg bg-muted px-3 py-2 text-sm">
          AI 尚未配置，请联系管理员。
        </p>
      )}
    </FloatingWindow>
  );
}

function SetupHeading() {
  return (
    <div>
      <div className="text-sm font-medium">连接 AI 模型</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{USES}</div>
    </div>
  );
}
