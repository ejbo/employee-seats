"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

const AssistantPanel = dynamic(() => import("./assistant-panel").then((m) => m.AssistantPanel), { ssr: false });

/**
 * ready：配置了模型；setup：没配置、当前是管理员（点了去「管理 → AI 模型」）；
 * unavailable：没配置、不是管理员；demo：公开演示的访客（不运行 AI）。后两种打开面板只显示一句说明。
 */
export type AssistantState = "ready" | "setup" | "unavailable" | "demo";

const NOTICE: Record<Exclude<AssistantState, "ready" | "setup">, string> = {
  unavailable: "AI 尚未配置，请联系管理员。",
  demo: "公开演示不运行 AI 助手。",
};

/** 顶栏的「AI 助手」入口；面板首次打开时才加载。 */
export function AssistantLauncher({ state }: { state: AssistantState }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const label = (
    <>
      <Sparkles className="h-4 w-4" />
      <span className="hidden md:inline">AI 助手</span>
    </>
  );
  if (state === "setup") {
    return (
      <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 px-2.5" data-tour="assistant">
        <Link href="/admin/ai" aria-label="AI 助手（设置模型）">{label}</Link>
      </Button>
    );
  }
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-9 gap-1.5 px-2.5"
        data-tour="assistant"
        aria-label="AI 助手"
        aria-expanded={open}
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
      >
        {label}
      </Button>
      {loaded && <AssistantPanel open={open} onOpenChange={setOpen} notice={state === "ready" ? undefined : NOTICE[state]} />}
    </>
  );
}
