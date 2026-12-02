"use client";

import { Loader2 } from "lucide-react";
import type { AiModelSummary, AiStatus } from "@/lib/ai/status";
import { useAiStatus } from "@/hooks/use-ai-status";
import { AiSettings } from "./ai-settings";
import { AiReminderLine } from "./ai-reminder";
import { GuestKeySettings } from "./guest-key";
import { describe } from "./advanced-dialog";
import { ProviderMark } from "./model-picker";

/**
 * 顶栏「AI 模型」对话框的内容（全站唯一的 AI 配置处）：
 * 管理员 = 完整设置；其他登录用户 = 只读（用的是哪家、哪个模型，没有地址与 key）；
 * 公开演示的访客 = 自带 key（DEMO_AI=byok）或一句「公开演示不运行 AI」+ 源码链接（DEMO_AI=off，默认）。
 */
export function AiDialogBody() {
  const { ai, error } = useAiStatus();
  if (error && !ai) return <p className="text-sm text-danger">{describe(error, "加载失败")}</p>;
  if (!ai) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> 载入中…
      </div>
    );
  }
  if (ai.mode === "off") return <AiReminderLine kind="demo-off" className="border-none px-0 text-sm" />;
  if (ai.mode === "byok") return <GuestKeySettings />;
  if (ai.canConfigure) return <AiSettings />;
  return <ReadOnly status={ai} />;
}

function ReadOnly({ status }: { status: AiStatus }) {
  if (!status.chat && (status.visionSame || !status.visionModel)) return <p className="text-sm text-muted-foreground">尚未配置，请联系管理员。</p>;
  return (
    <dl className="divide-y divide-border border-y border-border text-sm">
      <Row label="主模型" model={status.chat} />
      {status.visionSame ? (
        <div className="flex items-center gap-3 py-2.5">
          <dt className="w-20 shrink-0 text-muted-foreground">识图模型</dt>
          <dd>同主模型</dd>
        </div>
      ) : (
        <Row label="识图模型" model={status.visionModel} />
      )}
    </dl>
  );
}

function Row({ label, model }: { label: string; model: AiModelSummary | null }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
      {model ? (
        <dd className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex min-w-0 items-center gap-2.5">
            <ProviderMark preset={model.preset} name={model.name} className="h-7 w-7" />
            <span className="truncate font-medium">{model.name}</span>
          </span>
          <span className="max-w-60 truncate rounded-md bg-muted px-2.5 py-1 font-mono text-xs">{model.model}</span>
        </dd>
      ) : (
        <dd className="text-muted-foreground">未配置</dd>
      )}
    </div>
  );
}
