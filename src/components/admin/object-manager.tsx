"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { api, ApiClientError, fetcher } from "@/lib/api-client";
import { errorMessage } from "@/lib/labels";
import { CATEGORY_LABELS, type ObjectCategory } from "@/lib/map/catalog";
import type { ObjectSpec } from "@/lib/map/object-spec";
import { useAiStatus } from "@/hooks/use-ai-status";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ObjectThumbnail, specKey } from "@/components/map3d/object-thumbnail";
import { ObjectStudio, type StudioTarget } from "@/components/objects/object-studio";
import { TopDownPreview } from "@/components/objects/top-down-preview";
import { DeleteObjectDialog } from "@/components/objects/delete-object-dialog";

interface Row {
  id: string;
  key: string;
  name: string;
  category: string;
  w: number;
  d: number;
  h: number;
  spec: ObjectSpec;
  isActive: boolean;
  createdAt: string;
  canEdit?: boolean;
}

export function ObjectManager() {
  const { data, mutate, isLoading } = useSWR<{ objects: Row[] }>("/api/objects?all=1", fetcher);
  const [studio, setStudio] = useState<StudioTarget | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const { ai, vision } = useAiStatus();

  async function patch(id: string, body: Record<string, unknown>) {
    try {
      await api(`/api/objects/${id}`, { method: "PATCH", json: body });
      await mutate();
    } catch (e) {
      toast.error(e instanceof ApiClientError ? errorMessage(e.code) : "操作失败");
    }
  }

  const rows = data?.objects ?? [];
  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setStudio({ kind: "new", source: "parts" })} data-tour="admin-object-new">
          <Plus className="h-4 w-4" />
          新建物件
        </Button>
        <Button variant="outline" onClick={() => setStudio({ kind: "new", source: "photo" })}>
          <Sparkles className="h-4 w-4" />
          从照片生成
          {ai && !vision && <span className="rounded bg-muted px-1 text-[10px] font-normal text-muted-foreground">未配置</span>}
        </Button>
      </div>

      {isLoading ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> 载入中…
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border-strong p-8 text-center text-sm text-muted-foreground">还没有自定义物件</div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.id} className={`flex items-center gap-3 rounded-xl border border-border bg-surface p-3 ${r.isActive ? "" : "opacity-60"}`}>
              <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-lg bg-muted/40">
                <ObjectThumbnail thumbKey={`custom:${r.id}:${specKey(r.spec)}`} source={{ kind: "spec", spec: r.spec }} className="h-20 w-auto" fallback={<TopDownPreview spec={r.spec} size={56} />} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{r.name}</div>
                <div className="text-xs text-muted-foreground">
                  {CATEGORY_LABELS[r.category as ObjectCategory] ?? r.category} · {r.w}×{r.d}×{r.h} cm · {r.spec.parts.length} 个部件
                </div>
                {r.canEdit !== false && (
                <div className="mt-2 flex items-center gap-3">
                  <Button variant="outline" size="sm" className="h-7" onClick={() => setStudio({ kind: "edit", object: { id: r.id, name: r.name, category: r.category, spec: r.spec } })}>
                    <Pencil className="h-3 w-3" />
                    编辑
                  </Button>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch checked={r.isActive} onCheckedChange={(v) => void patch(r.id, { isActive: v })} />
                    {r.isActive ? "启用" : "已停用"}
                  </label>
                  <Button variant="ghost" size="icon-sm" className="ml-auto h-7 w-7 text-danger hover:text-danger" title="删除物件" aria-label="删除物件" onClick={() => setDeleting(r)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <ObjectStudio target={studio} onOpenChange={(o) => !o && setStudio(null)} onSaved={() => void mutate()} />
      <DeleteObjectDialog object={deleting} open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} onDeleted={() => void mutate()} />
    </div>
  );
}
