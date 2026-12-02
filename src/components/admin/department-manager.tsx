"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Check, Loader2, Plus, Trash2 } from "lucide-react";
import { api, fetcher } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import { DEPARTMENT_PALETTE } from "@/lib/map/colors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface Dept {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  employeeCount: number;
  zoneCount: number;
  /** 不可改动（演示访客看到的示例部门） */
  locked?: boolean;
}

export function DepartmentManager() {
  const { data, mutate, isLoading } = useSWR<{ departments: Dept[] }>("/api/departments", fetcher);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<Dept | null>(null);
  const [deleting, setDeleting] = useState(false);
  const t = useT();
  const td = useT("admin.departments");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await api("/api/departments", { method: "POST", json: { name: newName.trim() } });
      setNewName("");
      toast.success(td("created"));
      await mutate();
    } catch (err) {
      toast.error(t.error(err, t("common.createFailed")));
    } finally {
      setCreating(false);
    }
  }

  async function patch(id: string, body: Record<string, unknown>) {
    try {
      await api(`/api/departments/${id}`, { method: "PATCH", json: body });
      await mutate();
    } catch (err) {
      toast.error(t.error(err, t("common.saveFailed")));
    }
  }

  async function remove() {
    if (!target) return;
    setDeleting(true);
    try {
      await api(`/api/departments/${target.id}`, { method: "DELETE" });
      toast.success(td("deleted"));
      setTarget(null);
      await mutate();
    } catch (err) {
      toast.error(t.error(err, t("common.deleteFailed")));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mt-6 space-y-4">
      <form onSubmit={create} className="flex items-center gap-2">
        <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={td("newPlaceholder")} className="max-w-xs" />
        <Button type="submit" disabled={creating || !newName.trim()}>
          {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {td("create")}
        </Button>
      </form>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        {isLoading && !data && (
          <div className="p-8 text-center text-sm text-muted-foreground">
            <Loader2 className="mx-auto h-4 w-4 animate-spin" />
          </div>
        )}
        {data?.departments.map((d) => (
          <DepartmentRow key={d.id} dept={d} onPatch={(body) => patch(d.id, body)} onDelete={() => setTarget(d)} />
        ))}
        {data?.departments.length === 0 && <div className="p-8 text-center text-sm text-muted-foreground">{td("empty")}</div>}
      </div>

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title={target ? td("deleteTitle", { name: target.name }) : ""}
        description={
          target
            ? td("deleteDescription", { people: td("activePeople", { count: target.employeeCount }), zones: td("zoneCount", { count: target.zoneCount }) })
            : undefined
        }
        confirmLabel={t("common.delete")}
        destructive
        pending={deleting}
        onConfirm={remove}
      />
    </div>
  );
}

function DepartmentRow({
  dept,
  onPatch,
  onDelete,
}: {
  dept: Dept;
  onPatch: (body: Record<string, unknown>) => Promise<void>;
  onDelete: () => void;
}) {
  const [name, setName] = useState(dept.name);
  const t = useT();
  const td = useT("admin.departments");
  const dirty = name.trim() !== dept.name && name.trim().length > 0;
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
      {dept.locked ? (
        <>
          <span className="h-7 w-7 shrink-0 rounded-full border border-border-strong shadow-sm" style={{ background: dept.color }} />
          <span className="px-3 text-sm">{dept.name}</span>
        </>
      ) : (
        <>
          <ColorPicker value={dept.color} onChange={(c) => void onPatch({ color: c })} />
          <Input value={name} onChange={(e) => setName(e.target.value)} className="max-w-xs" />
        </>
      )}
      {dirty && (
        <Button variant="outline" size="sm" onClick={() => void onPatch({ name: name.trim() })}>
          <Check className="h-3.5 w-3.5" />
          {t("common.save")}
        </Button>
      )}
      <span className="ml-auto text-xs text-muted-foreground">
        {td("people", { count: dept.employeeCount })} · {td("zoneCount", { count: dept.zoneCount })}
      </span>
      {!dept.locked && (
        <Button variant="ghost" size="icon-sm" className="text-danger hover:text-danger" aria-label={t("common.delete")} onClick={onDelete}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const [open, setOpen] = useState(false);
  const td = useT("admin.departments");
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={td("pickColor")}
        onClick={() => setOpen((o) => !o)}
        className="h-7 w-7 rounded-full border border-border-strong shadow-sm"
        style={{ background: value }}
      />
      {open && (
        <div className="absolute left-0 top-9 z-20 grid w-44 grid-cols-6 gap-1.5 rounded-xl border border-border bg-surface p-2 shadow-pop">
          {DEPARTMENT_PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => {
                onChange(c);
                setOpen(false);
              }}
              className="flex h-6 w-6 items-center justify-center rounded-full"
              style={{ background: c }}
            >
              {c.toLowerCase() === value.toLowerCase() && <Check className="h-3.5 w-3.5 text-white" />}
            </button>
          ))}
          <label className="col-span-6 mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
            {td("custom")}
            <input
              type="color"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className="h-6 w-10 cursor-pointer rounded border border-border bg-transparent"
            />
          </label>
        </div>
      )}
    </div>
  );
}
