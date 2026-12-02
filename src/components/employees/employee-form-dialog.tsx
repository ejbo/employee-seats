"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import { api } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface EmployeeFormValues {
  employeeNo: string;
  name: string;
  departmentName: string;
  team: string;
  title: string;
  email: string;
  phone: string;
  note: string;
}

const EMPTY: EmployeeFormValues = { employeeNo: "", name: "", departmentName: "", team: "", title: "", email: "", phone: "", note: "" };

export function EmployeeFormDialog({
  mode,
  employee,
  departments,
  trigger,
  onSaved,
}: {
  mode: "create" | "edit";
  employee?: { id: string } & EmployeeFormValues;
  departments: { id: string; name: string }[];
  trigger?: React.ReactNode;
  onSaved?: () => void;
}) {
  const t = useT("employees");
  const tAll = useT();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<EmployeeFormValues>(employee ?? EMPTY);
  const [pending, setPending] = useState(false);

  function onOpenChange(next: boolean) {
    if (next) setValues(employee ?? EMPTY);
    setOpen(next);
  }

  const set = (k: keyof EmployeeFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      if (mode === "create") {
        await api("/api/employees", { method: "POST", json: values });
        toast.success(t("form.created"));
      } else if (employee) {
        await api(`/api/employees/${employee.id}`, { method: "PATCH", json: values });
        toast.success(tAll("common.saved"));
      }
      setOpen(false);
      onSaved?.();
    } catch (err) {
      toast.error(tAll.error(err, tAll("common.saveFailed")));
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
            {t("form.create")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? t("form.create") : t("form.edit")}</DialogTitle>
          <DialogDescription>{t("form.description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="emp-no">{t("field.employeeNo")}</Label>
              <Input id="emp-no" value={values.employeeNo} onChange={set("employeeNo")} placeholder={t("form.employeeNoPlaceholder")} required className="font-mono" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-name">{t("field.name")}</Label>
              <Input id="emp-name" value={values.name} onChange={set("name")} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="emp-dept">{t("field.department")}</Label>
              <Input id="emp-dept" value={values.departmentName} onChange={set("departmentName")} list="employee-departments" placeholder={t("form.departmentPlaceholder")} />
              <datalist id="employee-departments">
                {departments.map((d) => (
                  <option key={d.id} value={d.name} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-team">{t("field.team")}</Label>
              <Input id="emp-team" value={values.team} onChange={set("team")} placeholder={tAll("common.optional")} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="emp-title">{t("field.title")}</Label>
              <Input id="emp-title" value={values.title} onChange={set("title")} placeholder={tAll("common.optional")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-email">{t("field.email")}</Label>
              <Input id="emp-email" value={values.email} onChange={set("email")} placeholder={tAll("common.optional")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-phone">{t("field.phone")}</Label>
              <Input id="emp-phone" value={values.phone} onChange={set("phone")} placeholder={tAll("common.optional")} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="emp-note">{t("field.note")}</Label>
            <Textarea id="emp-note" value={values.note} onChange={set("note")} rows={2} placeholder={tAll("common.optional")} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {tAll("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === "create" ? tAll("common.create") : tAll("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
