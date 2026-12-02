"use client";

import { Sparkles } from "lucide-react";
import { cn } from "@/lib/cn";
import { AI_ENTRY, AI_ENTRY_MARK, AI_REMINDERS, SOURCE_MARK, SOURCE_REPO_URL, aiReminderKind, type AiReminderKind } from "@/lib/ai/status";
import { useAiStatus } from "@/hooks/use-ai-status";
import { openAiDialog } from "@/stores/ai-dialog-store";

/**
 * 需要 AI 却用不了时放在原位的一句话，指回顶栏「AI 模型」（点它打开同一个对话框）；公开演示不运行 AI 时给源码链接。
 * 不在这里放任何表单：AI 只在顶栏「AI 模型」里配置。
 */
export function AiReminder({ className }: { className?: string }) {
  const { ai } = useAiStatus();
  if (!ai) return null;
  return <AiReminderLine kind={aiReminderKind(ai)} className={className} />;
}

const link = "font-medium text-foreground underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none";

export function AiReminderLine({ kind, className }: { kind: AiReminderKind; className?: string }) {
  const text = AI_REMINDERS[kind];
  let body: React.ReactNode = text;
  if (text.includes(AI_ENTRY_MARK)) {
    const [before, after] = text.split(AI_ENTRY_MARK);
    body = (
      <>
        {before}「
        <button type="button" className={link} onClick={openAiDialog}>
          {AI_ENTRY}
        </button>
        」{after}
      </>
    );
  } else if (text.includes(SOURCE_MARK)) {
    const [before, after] = text.split(SOURCE_MARK);
    body = (
      <>
        {before}
        <a href={SOURCE_REPO_URL} target="_blank" rel="noreferrer" className={link}>
          {SOURCE_MARK}
        </a>
        {after}
      </>
    );
  }
  return (
    <p role="status" data-ai-reminder={kind} className={cn("flex items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 py-2 text-xs text-muted-foreground", className)}>
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-subtle" />
      <span>{body}</span>
    </p>
  );
}
