"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SEAT_STYLE_KEYS, type RoomEl, type SeatEl, type SeatStyle } from "@/lib/map/types";
import { DEFAULT_FILL, fillRoom, type FillOptions } from "@/lib/map/room-fill";
import { elementsInRoom } from "@/lib/map/rooms";
import { useEditorStore } from "@/stores/editor-store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/i18n/client";


function Num({ label, value, onChange, min = 0, step = 10 }: { label: string; value: number; onChange: (v: number) => void; min?: number; step?: number }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type="number" value={value} min={min} step={step} onChange={(e) => onChange(Math.max(min, Number(e.target.value) || 0))} className="h-8 text-xs" />
    </div>
  );
}

export function FillRoomDialog({ open, onOpenChange, roomId, onPreview }: { open: boolean; onOpenChange: (o: boolean) => void; roomId: string | null; onPreview: (seats: SeatEl[] | null) => void }) {
  const elements = useEditorStore((s) => s.elements);
  const addMany = useEditorStore((s) => s.addMany);
  const [opts, setOpts] = useState<FillOptions>(DEFAULT_FILL);
  const t = useT("editor");
  const tc = useT("common");
  const tl = useT("labels");
  const room = roomId ? (elements[roomId] as RoomEl | undefined) : undefined;
  const result = useMemo(() => {
    if (!room || room.kind !== "room") return null;
    const all = Object.values(elements);
    const existing = elementsInRoom(room, all);
    const otherCodes = all.filter((e): e is SeatEl => e.kind === "seat").map((e) => e.code);
    return fillRoom(room, opts, existing, otherCodes);
  }, [elements, opts, room]);
  const seats = open ? (result?.seats ?? null) : null;
  useEffect(() => {
    onPreview(seats);
    return () => onPreview(null);
  }, [onPreview, seats]);
  const set = (patch: Partial<FillOptions>) => setOpts((o) => ({ ...o, ...patch }));
  const setNum = (patch: Partial<FillOptions["numbering"]>) => setOpts((o) => ({ ...o, numbering: { ...o.numbering, ...patch } }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("fillRoom.title", { name: room?.name || t("room") })}</DialogTitle>
          <DialogDescription>{t("fillRoom.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-3">
          <Num label={t("fillRoom.deskW")} value={opts.deskW} onChange={(v) => set({ deskW: v })} min={40} />
          <Num label={t("fillRoom.deskD")} value={opts.deskD} onChange={(v) => set({ deskD: v })} min={30} />
          <Num label={t("fillRoom.gapX")} value={opts.gapX} onChange={(v) => set({ gapX: v })} />
          <Num label={t("fillRoom.gapY")} value={opts.gapY} onChange={(v) => set({ gapY: v })} />
          <Num label={t("fillRoom.margin")} value={opts.margin} onChange={(v) => set({ margin: v })} />
          <Num label={t("fillRoom.aisle")} value={opts.aisle} onChange={(v) => set({ aisle: v })} />
          <div>
            <Label className="text-xs">{t("fillRoom.orientation")}</Label>
            <Select value={opts.orientation} onValueChange={(v) => set({ orientation: v as FillOptions["orientation"] })}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rows">{t("fillRoom.rows")}</SelectItem>
                <SelectItem value="cols">{t("fillRoom.cols")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t("props.deskType")}</Label>
            <Select value={opts.style} onValueChange={(v) => set({ style: v as SeatStyle })}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEAT_STYLE_KEYS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {tl(`seatStyle.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 self-end pb-1.5 text-xs">
            <Switch checked={opts.pairFacing} onCheckedChange={(v) => set({ pairFacing: v })} />
            {t("fillRoom.pairFacing")}
          </label>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label className="text-xs">{t("fillRoom.prefix")}</Label>
            <Input value={opts.numbering.prefix} onChange={(e) => setNum({ prefix: e.target.value })} className="h-8 text-xs" />
          </div>
          <Num label={t("fillRoom.start")} value={opts.numbering.start} onChange={(v) => setNum({ start: v })} step={1} />
          <Num label={t("fillRoom.pad")} value={opts.numbering.pad} onChange={(v) => setNum({ pad: Math.min(5, Math.max(1, v)) })} min={1} step={1} />
        </div>
        <div className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          {result ? t("fillRoom.willAdd", { count: result.seats.length }) : t("fillRoom.pickRoom")}
          {result && result.seats.length > 0 ? ` · ${result.seats[0].code} … ${result.seats[result.seats.length - 1].code}` : ""}
          {result && result.conflicts.length > 0 ? ` · ${t("fillRoom.conflicts", { codes: result.conflicts.slice(0, 5).join(t("listSep")) })}` : ""}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tc("cancel")}
          </Button>
          <Button
            disabled={!result || result.seats.length === 0 || result.conflicts.length > 0}
            onClick={() => {
              if (!result) return;
              addMany(result.seats);
              toast.success(t("fillRoom.added", { count: result.seats.length }));
              onOpenChange(false);
            }}
          >
            {t("fillRoom.add")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
