"use client";

/**
 * 删除自定义物件。第一次请求若返回 409 object_in_use，就列出还放着它的楼层，再给一次「强制删除」的机会
 * （服务端会把这些实例一并从楼层上移除）。
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api-client";
import { errorMessage } from "@/lib/labels";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface InUse {
  floors: { id: string; name: string; officeName: string; count: number }[];
  /** 只有管理员能连实例一起删（会改动别人的楼层） */
  canForce?: boolean;
}

export function DeleteObjectDialog({ object, open, onOpenChange, onDeleted }: { object: { id: string; name: string } | null; open: boolean; onOpenChange: (o: boolean) => void; onDeleted: (id: string) => void }) {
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
      toast.success(`已删除「${object.name}」`);
      const id = object.id;
      close();
      onDeleted(id);
    } catch (e) {
      if (e instanceof ApiClientError && e.code === "object_in_use" && Array.isArray(e.body?.floors)) {
        setInUse(e.body as unknown as InUse);
      } else {
        toast.error(errorMessage((e as { code?: string }).code));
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
      title={inUse ? "物件仍在使用中" : `删除物件「${object?.name ?? ""}」？`}
      description={
        inUse ? (
          <span className="block space-y-1">
            <span className="block">
              它还放在 {inUse.floors.length} 个楼层上，共 {total} 个实例：
            </span>
            <span className="block max-h-40 overflow-y-auto rounded border border-border px-2 py-1 text-xs">
              {inUse.floors.map((f) => (
                <span key={f.id} className="block">
                  {f.officeName} · {f.name}：{f.count} 个
                </span>
              ))}
            </span>
            <span className="block">
              {inUse.canForce === false ? "先把这些实例从楼层上移除，再删除物件。" : "强制删除会把这些实例一并从楼层上移除（正在编辑这些楼层的人保存时会提示重新加载）。"}
            </span>
          </span>
        ) : (
          "删除后无法恢复。若楼层上还放着这个物件，会先提示你。"
        )
      }
      confirmLabel={inUse ? (inUse.canForce === false ? "知道了" : "强制删除") : "删除"}
      destructive={!inUse || inUse.canForce !== false}
      pending={pending}
      onConfirm={() => (inUse && inUse.canForce === false ? close() : run(!!inUse))}
    />
  );
}
