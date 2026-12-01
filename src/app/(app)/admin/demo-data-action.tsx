"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles, Trash2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { errorMessage } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface LoadResult {
  offices: number;
  floors: number;
  skippedOffices: string[];
}

async function loadDemo(): Promise<boolean> {
  try {
    const r = await api<LoadResult>("/api/admin/demo", { method: "POST" });
    toast.success(`已加载 ${r.offices} 个示例办公室、${r.floors} 个楼层`);
    if (r.skippedOffices.length) toast.message(`已跳过同名办公室：${r.skippedOffices.join("、")}`);
    return true;
  } catch (err) {
    toast.error(err instanceof ApiClientError ? errorMessage(err.code, "加载失败") : "加载失败");
    return false;
  }
}

/** 空总览上的「加载示例办公室」（仅超级管理员）。 */
export function LoadDemoButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        if (await loadDemo()) router.refresh();
        setBusy(false);
      }}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-4 w-4" />}
      加载示例办公室
    </Button>
  );
}

/** 管理页上的「示例办公室」：加载 / 重新加载 / 移除（仅超级管理员）。 */
export function DemoDataAction({ loaded }: { loaded: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"load" | "remove" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function load() {
    setBusy("load");
    if (await loadDemo()) router.refresh();
    setBusy(null);
  }

  async function remove() {
    setBusy("remove");
    try {
      await api("/api/admin/demo", { method: "DELETE" });
      toast.success("已移除示例数据");
      setConfirmOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? errorMessage(err.code, "移除失败") : "移除失败");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-border-strong p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
        <Sparkles className="h-5 w-5" />
      </span>
      <span className="flex-1 font-medium">示例办公室</span>
      <div className="flex items-center gap-2">
        <Button variant={loaded ? "outline" : "default"} onClick={() => void load()} disabled={busy !== null}>
          {busy === "load" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {loaded ? "重新加载" : "加载示例办公室"}
        </Button>
        {loaded && (
          <Button variant="ghost" className="text-danger hover:text-danger" onClick={() => setConfirmOpen(true)} disabled={busy !== null}>
            <Trash2 className="h-4 w-4" />
            移除示例数据
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="移除示例数据？"
        description="删除示例办公室（含楼层、区域、座位）和示例员工。其他办公室与员工不受影响。"
        confirmLabel="移除"
        destructive
        pending={busy === "remove"}
        onConfirm={remove}
      />
    </div>
  );
}
