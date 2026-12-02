"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import { api } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface OfficeFormValues {
  region: string;
  city: string;
  name: string;
  address: string;
  description: string;
}

const EMPTY: OfficeFormValues = { region: "", city: "", name: "", address: "", description: "" };

export function OfficeFormDialog({
  mode,
  office,
  trigger,
}: {
  mode: "create" | "edit";
  office?: { id: string } & OfficeFormValues;
  trigger?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const t = useT();
  const [values, setValues] = useState<OfficeFormValues>(office ?? EMPTY);
  const [pending, setPending] = useState(false);

  function onOpenChange(next: boolean) {
    if (next) setValues(office ?? EMPTY);
    setOpen(next);
  }

  const set = (k: keyof OfficeFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      if (mode === "create") {
        const { office: created } = await api<{ office: { id: string } }>("/api/offices", { method: "POST", json: values });
        toast.success(t("offices.officeForm.created"));
        setOpen(false);
        router.push(`/offices/${created.id}`);
      } else if (office) {
        await api(`/api/offices/${office.id}`, { method: "PATCH", json: values });
        toast.success(t("common.saved"));
        setOpen(false);
      }
      router.refresh();
    } catch (err) {
      toast.error(t.error(err, t("common.saveFailed")));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus className="h-4 w-4" />
            {t("offices.officeForm.create")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? t("offices.officeForm.create") : t("offices.officeForm.edit")}</DialogTitle>
          <DialogDescription>{t("offices.officeForm.description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="office-region">{t("offices.officeForm.region")}</Label>
              <Input id="office-region" value={values.region} onChange={set("region")} placeholder={t("offices.officeForm.regionPlaceholder")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="office-city">{t("offices.officeForm.city")}</Label>
              <Input id="office-city" value={values.city} onChange={set("city")} placeholder={t("offices.officeForm.cityPlaceholder")} required />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="office-name">{t("offices.officeForm.name")}</Label>
            <Input id="office-name" value={values.name} onChange={set("name")} placeholder={t("offices.officeForm.namePlaceholder")} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="office-address">{t("offices.officeForm.address")}</Label>
            <Input id="office-address" value={values.address} onChange={set("address")} placeholder={t("offices.officeForm.addressPlaceholder")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="office-description">{t("offices.officeForm.note")}</Label>
            <Textarea id="office-description" value={values.description} onChange={set("description")} rows={2} placeholder={t("offices.officeForm.notePlaceholder")} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === "create" ? t("common.create") : t("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
