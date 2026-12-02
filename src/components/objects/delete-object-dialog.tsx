"use client";

/**
 * 删除自定义物件。第一次请求若返回 409 object_in_use，就列出还放着它的楼层，再给一次「强制删除」的机会
 * （服务端会把这些实例一并从楼层上移除）。
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface InUse {
  floors: { id: string; name: string; officeName: string; count: number }[];
  /** 只有管理员能连实例一起删（会改动别人的楼层） */
  canForce?: boolean;
}

export function DeleteObjectDialog({ object, open, onOpenChange, onDeleted }: { object: { id: string; name: string } | null; open: boolean; onOpenChange: (o: boolean) => void; onDeleted: (id: string) => void }) {
  const t = useT("objects.deleteDialog");
  const [pending, setPending] = useState(false);
  const [inUse, setInUse] = useState<InUse | null>(null);

  function close() {
    setInUse(null);
    onOpenChange(false);
  }

  async function run(force: boolean) {
    if (!object) return;
    setPending(true);
    try {
      await api(`/api/objects/${object.id}${force ? "?force=1" : ""}`, { method: "DELETE" });
      toast.success(t("deleted", { name: object.name }));
      const id = object.id;
      close();
      onDeleted(id);
    } catch (e) {
      if (e instanceof ApiClientError && e.code === "object_in_use" && Array.isArray(e.body?.floors)) {
        setInUse(e.body as unknown as InUse);
      } else {
        toast.error(t.error(e));
      }
    } finally {
      setPending(false);
    }
  }

  const total = inUse?.floors.reduce((n, f) => n + f.count, 0) ?? 0;
  return (
    <ConfirmDialog
      open={open && !!object}
      onOpenChange={(o) => (o ? onOpenChange(true) : close())}
      title={inUse ? t("inUseTitle") : t("title", { name: object?.name ?? "" })}
      description={
        inUse ? (
          <span className="block space-y-1">
            <span className="block">{t("inUse", { floors: t("floors", { count: inUse.floors.length }), instances: t("instances", { count: total }) })}</span>
            <span className="block max-h-40 overflow-y-auto rounded border border-border px-2 py-1 text-xs">
              {inUse.floors.map((f) => (
                <span key={f.id} className="block">
                  {t("floorLine", { office: f.officeName, floor: f.name, count: f.count })}
                </span>
              ))}
            </span>
            <span className="block">
              {inUse.canForce === false ? t("removeFirst") : t("forceHint")}
            </span>
          </span>
        ) : (
          t("confirm")
        )
      }
      confirmLabel={inUse ? (inUse.canForce === false ? t("gotIt") : t("force")) : t("delete")}
      destructive={!inUse || inUse.canForce !== false}
      pending={pending}
      onConfirm={() => (inUse && inUse.canForce === false ? close() : run(!!inUse))}
    />
  );
}
