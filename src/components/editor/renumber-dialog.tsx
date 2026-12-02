"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { SeatEl } from "@/lib/map/types";
import { DEFAULT_RENUMBER, renumberSeats, type RenumberOptions } from "@/lib/map/renumber";
import { useEditorStore } from "@/stores/editor-store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/i18n/client";

const ORDERS: RenumberOptions["order"][] = ["rows", "cols", "snake", "selection"];

export function RenumberDialog({ open, onOpenChange, seatIds }: { open: boolean; onOpenChange: (o: boolean) => void; seatIds: string[] }) {
  const elements = useEditorStore((s) => s.elements);
  const patchMany = useEditorStore((s) => s.patchMany);
  const [opts, setOpts] = useState<RenumberOptions>(DEFAULT_RENUMBER);
  const t = useT("editor");
  const tc = useT("common");
  const seats = useMemo(() => seatIds.map((id) => elements[id]).filter((e): e is SeatEl => e?.kind === "seat"), [elements, seatIds]);
  const otherCodes = useMemo(() => {
    const ids = new Set(seatIds);
    return Object.values(elements)
      .filter((e): e is SeatEl => e.kind === "seat" && !ids.has(e.id))
      .map((e) => e.code);
  }, [elements, seatIds]);
  const result = useMemo(() => renumberSeats(seats, opts, otherCodes), [seats, opts, otherCodes]);
  const preview = [...result.codes.values()].slice(0, 12);
  const set = (patch: Partial<RenumberOptions>) => setOpts((o) => ({ ...o, ...patch }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("renumber.title", { count: seats.length })}</DialogTitle>
          <DialogDescription>{t("renumber.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label className="text-xs">{t("renumber.prefix")}</Label>
            <Input value={opts.prefix} onChange={(e) => set({ prefix: e.target.value })} className="h-8 text-xs" />
          </div>
          <div>
            <Label className="text-xs">{t("renumber.start")}</Label>
            <Input type="number" value={opts.start} onChange={(e) => set({ start: Math.max(0, Number(e.target.value) || 0) })} className="h-8 text-xs" />
          </div>
          <div>
            <Label className="text-xs">{t("renumber.pad")}</Label>
            <Input type="number" value={opts.pad} onChange={(e) => set({ pad: Math.min(5, Math.max(1, Number(e.target.value) || 1)) })} className="h-8 text-xs" />
          </div>
        </div>
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <div>
            <Label className="text-xs">{t("renumber.order")}</Label>
            <Select value={opts.order} onValueChange={(v) => set({ order: v as RenumberOptions["order"] })}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORDERS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`renumber.orders.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 pb-1 text-xs">
            <Switch checked={opts.rowLetters} onCheckedChange={(v) => set({ rowLetters: v })} />
            {t("renumber.rowLetters")}
          </label>
        </div>
        <div className="rounded-md bg-muted px-3 py-2 font-mono text-[11px] text-muted-foreground">
          {preview.join("  ")}
          {result.codes.size > preview.length ? " …" : ""}
        </div>
        {result.conflicts.length > 0 && <p className="text-xs text-danger">{t("renumber.conflicts", { codes: result.conflicts.slice(0, 6).join(t("listSep")) + (result.conflicts.length > 6 ? " …" : "") })}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tc("cancel")}
          </Button>
          <Button
            disabled={result.conflicts.length > 0 || seats.length === 0}
            onClick={() => {
              patchMany(seatIds, (el) => (el.kind === "seat" && result.codes.has(el.id) ? { ...el, code: result.codes.get(el.id)! } : el));
              toast.success(t("renumber.done", { count: result.codes.size }));
              onOpenChange(false);
            }}
          >
            {t("renumber.apply")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
