"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { useFormat, useT } from "@/i18n/client";
import type { Translator } from "@/i18n/core";
import type { Format } from "@/i18n/format";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface LoadResult {
  offices: number;
  floors: number;
  skippedOffices: string[];
}

async function loadDemo(t: Translator, fmt: Format): Promise<boolean> {
  try {
    const r = await api<LoadResult>("/api/admin/demo", { method: "POST" });
    toast.success(t("admin.demo.loaded", { offices: t("common.officeCount", { count: r.offices }), floors: t("common.floorCount", { count: r.floors }) }));
    if (r.skippedOffices.length) toast.message(t("admin.demo.skipped", { names: fmt.list(r.skippedOffices) }));
    return true;
  } catch (err) {
    toast.error(t.error(err, t("admin.demo.loadFailed")));
    return false;
  }
}

/** 空总览上的「加载示例办公室」（仅超级管理员）。 */
export function LoadDemoButton() {
  const router = useRouter();
  const t = useT();
  const fmt = useFormat();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        if (await loadDemo(t, fmt)) router.refresh();
        setBusy(false);
      }}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-4 w-4" />}
      {t("admin.demo.load")}
    </Button>
  );
}

/** 管理页上的「示例办公室」：加载 / 重新加载 / 移除（仅超级管理员）。 */
export function DemoDataAction({ loaded }: { loaded: boolean }) {
  const router = useRouter();
  const t = useT();
  const fmt = useFormat();
  const [busy, setBusy] = useState<"load" | "remove" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function load() {
    setBusy("load");
    if (await loadDemo(t, fmt)) router.refresh();
    setBusy(null);
  }

  async function remove() {
    setBusy("remove");
    try {
      await api("/api/admin/demo", { method: "DELETE" });
      toast.success(t("admin.demo.removed"));
      setConfirmOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(t.error(err, t("admin.demo.removeFailed")));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-border-strong p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
        <Sparkles className="h-5 w-5" />
      </span>
      <span className="flex-1 font-medium">{t("admin.demo.title")}</span>
      <div className="flex items-center gap-2">
        <Button variant={loaded ? "outline" : "default"} onClick={() => void load()} disabled={busy !== null}>
          {busy === "load" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {loaded ? t("admin.demo.reload") : t("admin.demo.load")}
        </Button>
        {loaded && (
          <Button variant="ghost" className="text-danger hover:text-danger" onClick={() => setConfirmOpen(true)} disabled={busy !== null}>
            <Trash2 className="h-4 w-4" />
            {t("admin.demo.remove")}
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("admin.demo.removeTitle")}
        description={t("admin.demo.removeDescription")}
        confirmLabel={t("admin.demo.removeConfirm")}
        destructive
        pending={busy === "remove"}
        onConfirm={remove}
      />
    </div>
  );
}
