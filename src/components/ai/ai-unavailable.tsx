"use client";

import { Sparkles } from "lucide-react";
import { cn } from "@/lib/cn";

/** AI 未配置时放在按钮原位置的一句话：说明不可用 + 管理员怎么开。 */
export function AiUnavailable({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-lg border border-dashed border-border-strong px-3 py-2 text-xs text-muted-foreground", className)}>
      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtle" />
      <span>
        AI 未配置。管理员在服务器环境变量设置 <code className="font-mono text-[11px] text-foreground">LLM_*</code>（见 <code className="font-mono text-[11px] text-foreground">.env.example</code>）后重启即可启用。
      </span>
    </div>
  );
}
