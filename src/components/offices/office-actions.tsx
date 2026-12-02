"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import type { OfficeSummary } from "@/lib/offices/queries";
import type { OfficeCapabilities } from "@/lib/permissions";
import { api } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { OfficeFormDialog } from "./office-form-dialog";
import { FloorFormDialog } from "./floor-form-dialog";
import { ImportWizard } from "@/components/import/import-wizard";

export function OfficeActions({ office, caps }: { office: OfficeSummary; caps: OfficeCapabilities }) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const t = useT();
  const [deleting, setDeleting] = useState(false);

  if (!caps.canEditLayout && !caps.canManageOffice) return null;

  async function remove() {
    setDeleting(true);
    try {
      await api(`/api/offices/${office.id}`, { method: "DELETE" });
      toast.success(t("offices.deleted"));
      setConfirmOpen(false);
      router.push("/");
      router.refresh();
    } catch (err) {
      toast.error(t.error(err, t("common.deleteFailed")));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {caps.canEditLayout && <FloorFormDialog mode="create" officeId={office.id} />}
      {caps.canEditLayout && <ImportWizard defaultOfficeId={office.id} onDone={() => router.refresh()} />}
      {caps.canManageOffice && (
        <OfficeFormDialog
          mode="edit"
          office={office}
          trigger={
            <Button variant="outline">
              <Pencil className="h-4 w-4" />
              {t("common.edit")}
            </Button>
          }
        />
      )}
      {caps.canManageOffice && (
        <Button variant="ghost" className="text-danger hover:text-danger" onClick={() => setConfirmOpen(true)}>
          <Trash2 className="h-4 w-4" />
          {t("common.delete")}
        </Button>
      )}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("offices.deleteTitle", { name: office.name })}
        description={t("offices.deleteDescription")}
        confirmLabel={t("common.delete")}
        destructive
        pending={deleting}
        onConfirm={remove}
      />
    </div>
  );
}
