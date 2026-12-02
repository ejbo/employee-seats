"use client";

import { Suspense, useEffect } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { useT } from "@/i18n/client";
import { useAiDialog } from "@/stores/ai-dialog-store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// 对话框内容（服务商列表、表单）第一次打开时才加载
const AiDialogBody = dynamic(() => import("./ai-dialog-body").then((m) => m.AiDialogBody), {
  ssr: false,
  loading: () => <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />,
});

/**
 * 顶栏的「AI 模型」：全站唯一的 AI 配置处，人人可见。管理员在这里设置；其他人只读；
 * 公开演示的访客看到自带 key 表单或「公开演示不运行 AI」。别处需要 AI 时只放一句话指回这里。
 */
export function AiModelButton() {
  const t = useT("ai");
  const entry = t("entry");
  const open = useAiDialog((s) => s.open);
  const setOpen = useAiDialog((s) => s.setOpen);
  return (
    <>
      <Button variant="ghost" size="sm" className="gap-1.5 px-2" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={entry} title={entry} data-ai-entry>
        <Sparkles className="h-4 w-4" />
        <span className="hidden sm:inline">{entry}</span>
      </Button>
      <Suspense fallback={null}>
        <OpenFromUrl />
      </Suspense>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-2xl flex-col gap-0 p-0" aria-describedby={undefined}>
          <DialogHeader className="px-6 pb-4 pt-5">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4" />
              {entry}
            </DialogTitle>
          </DialogHeader>
          <div className="thin-scrollbar min-h-0 overflow-y-auto px-6 pb-6">{open && <AiDialogBody />}</div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** 旧的 /admin/ai 链接跳到 `?ai`：打开对话框，并把参数从地址栏去掉。 */
function OpenFromUrl() {
  const wanted = useSearchParams().has("ai");
  useEffect(() => {
    if (!wanted) return;
    useAiDialog.getState().setOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.delete("ai");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [wanted]);
  return null;
}
