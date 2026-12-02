"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import type { OfficeSummary } from "@/lib/offices/queries";
import { api } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { OfficeFormDialog } from "@/components/offices/office-form-dialog";

/** `locked`：不能编辑 / 删除的办公室（演示访客看到的示例与他人的办公室）。 */
export function OfficeAdminTable({ offices, locked = [] }: { offices: OfficeSummary[]; locked?: string[] }) {
  const router = useRouter();
  const [target, setTarget] = useState<OfficeSummary | null>(null);
  const [pending, setPending] = useState(false);
  const t = useT();
  const tc = useT("admin.offices.col");

  async function remove() {
    if (!target) return;
    setPending(true);
    try {
      await api(`/api/offices/${target.id}`, { method: "DELETE" });
      toast.success(t("offices.deleted"));
      setTarget(null);
      router.refresh();
    } catch (err) {
      toast.error(t.error(err, t("common.deleteFailed")));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-surface">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>{tc("region")}</TableHead>
            <TableHead>{tc("city")}</TableHead>
            <TableHead>{tc("office")}</TableHead>
            <TableHead>{tc("address")}</TableHead>
            <TableHead className="text-right">{tc("floors")}</TableHead>
            <TableHead className="text-right">{tc("seats")}</TableHead>
            <TableHead className="w-28 text-right">{tc("actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {offices.map((o) => (
            <TableRow key={o.id}>
              <TableCell>{o.region || "—"}</TableCell>
              <TableCell>{o.city}</TableCell>
              <TableCell>
                <Link href={`/offices/${o.id}`} className="font-medium hover:underline">
                  {o.name}
                </Link>
              </TableCell>
              <TableCell className="max-w-xs truncate text-sm text-muted-foreground">{o.address || "—"}</TableCell>
              <TableCell className="text-right font-mono text-sm">{o.floors.length}</TableCell>
              <TableCell className="text-right font-mono text-sm">
                {o.occupied}/{o.total}
              </TableCell>
              <TableCell className="text-right">
                {!locked.includes(o.id) && (
                <div className="inline-flex items-center gap-1">
                  <OfficeFormDialog
                    mode="edit"
                    office={o}
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={t("common.edit")}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    }
                  />
                  <Button variant="ghost" size="icon-sm" aria-label={t("common.delete")} className="text-danger hover:text-danger" onClick={() => setTarget(o)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                )}
              </TableCell>
            </TableRow>
          ))}
          {offices.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                {t("admin.offices.empty")}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title={target ? t("offices.deleteTitle", { name: target.name }) : ""}
        description={t("offices.deleteDescription")}
        confirmLabel={t("common.delete")}
        destructive
        pending={pending}
        onConfirm={remove}
      />
    </div>
  );
}
