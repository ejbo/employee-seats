"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/cn";
import { useAiStatus } from "@/hooks/use-ai-status";

/** AI 不可用时放在按钮原位置的一句话：管理员直接去「管理 → AI 模型」。 */
export function AiUnavailable({ className }: { className?: string }) {
  const { ai } = useAiStatus();
  return (
    <div className={cn("flex items-start gap-2 rounded-lg border border-dashed border-border-strong px-3 py-2 text-xs text-muted-foreground", className)}>
      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtle" />
      {ai?.demo ? (
        <span>公开演示不运行 AI。</span>
      ) : ai?.canConfigure ? (
        <span>
          AI 未配置。
          <Link href="/admin/ai" className="font-medium text-foreground underline underline-offset-2">
            去设置
          </Link>
        </span>
      ) : (
        <span>AI 未配置，请联系管理员。</span>
      )}
    </div>
  );
}
