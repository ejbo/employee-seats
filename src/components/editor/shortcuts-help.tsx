"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/i18n/client";
import type { TranslatorFor } from "@/i18n/core";

type Group = { title: string; items: [keys: string, description: string][] };

function groups2d(t: TranslatorFor<"editor">): Group[] {
  const k = (key: "arrows" | "drag" | "click" | "space" | "dragRoom") => t(`shortcuts.keys.${key}`);
  return [
    {
      title: t("shortcuts.groups.tools"),
      items: [
        ["V", t("tools.select")],
        ["H", t("shortcuts.pan")],
        ["S", t("tools.seat")],
        ["R", t("shortcuts.room")],
        ["A", t("shortcuts.addShape")],
        ["Z", t("tools.zone")],
        ["W", t("shortcuts.wall")],
        ["D", t("shortcuts.door")],
        ["T", t("tools.label")],
        ["F", t("tools.furniture")],
        ["B", t("tools.image")],
      ],
    },
    {
      title: t("shortcuts.groups.edit"),
      items: [
        ["⌘Z / ⇧⌘Z", t("shortcuts.undoRedo")],
        ["⌘C / ⌘V", t("shortcuts.copyPaste")],
        ["⌘D", t("shortcuts.duplicate")],
        ["⌘A", t("shortcuts.selectAll")],
        ["⌫", t("shortcuts.delete")],
        ["⇧R", t("shortcuts.rotate")],
        ["X / ⇧X", t("shortcuts.doorFlip")],
        [`${k("arrows")} / ⇧${k("arrows")}`, t("shortcuts.nudge")],
        ["⌘S", t("shortcuts.save")],
      ],
    },
    {
      title: t("shortcuts.groups.drag"),
      items: [
        [k("drag"), t("shortcuts.snap")],
        [`⌥ ${k("drag")}`, t("shortcuts.noSnap")],
        [`⇧ ${k("drag")}`, t("shortcuts.lockAxis")],
        [`⌘ ${k("dragRoom")}`, t("shortcuts.shellOnly")],
        [`⇧ ${k("click")}`, t("shortcuts.toggleSelect")],
        [`${k("space")} + ${k("drag")}`, t("shortcuts.panCanvas")],
        ["G", t("shortcuts.grid")],
        ["?", t("shortcuts.help")],
      ],
    },
  ];
}

function groups3d(t: TranslatorFor<"editor">): Group[] {
  return [
    {
      title: t("shortcuts.groups.build"),
      items: [
        ["R / Z", t("shortcuts.build.roomZone")],
        ["S / F", t("shortcuts.build.seatLibrary")],
        ["W", t("shortcuts.build.wall")],
        ["D / X", t("shortcuts.build.door")],
        ["R", t("shortcuts.build.rotate")],
        ["A", t("shortcuts.build.extend")],
        ["Esc", t("shortcuts.build.cancel")],
      ],
    },
    {
      title: t("shortcuts.groups.edit"),
      items: [
        [t("shortcuts.keys.drag"), t("shortcuts.build.move")],
        [t("shortcuts.keys.dragCorner"), t("shortcuts.build.resize")],
        ["⌥", t("shortcuts.build.noSnap")],
        [`⇧ ${t("shortcuts.keys.click")}`, t("shortcuts.toggleSelect")],
        ["⌘D", t("shortcuts.build.duplicate")],
        ["⌘Z / ⇧⌘Z", t("shortcuts.undoRedo")],
        ["⌘S / ⌫", t("shortcuts.build.saveDelete")],
      ],
    },
    {
      title: t("shortcuts.groups.camera"),
      items: [
        [`H / ${t("shortcuts.keys.middle")} / ${t("shortcuts.keys.spaceDrag")}`, t("shortcuts.build.pan")],
        [t("shortcuts.keys.rightDrag"), t("shortcuts.build.orbit")],
        [t("shortcuts.keys.wheel"), t("shortcuts.build.zoom")],
        [t("shortcuts.keys.arrows"), t("shortcuts.build.panKeys")],
        ["Q / E", t("shortcuts.build.rotate45")],
        ["0", t("shortcuts.build.fit")],
        [t("shortcuts.keys.twoFingers"), t("shortcuts.build.touch")],
      ],
    },
  ];
}

export function ShortcutsHelp({ open, onOpenChange, view = "2d" }: { open: boolean; onOpenChange: (o: boolean) => void; view?: "2d" | "3d" }) {
  const t = useT("editor");
  const groups = view === "3d" ? groups3d(t) : groups2d(t);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("tools.shortcuts")}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-6">
          {groups.map((g) => (
            <div key={g.title}>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-subtle">{g.title}</div>
              <dl className="space-y-1.5">
                {g.items.map(([k, v]) => (
                  <div key={k} className="flex items-baseline gap-2 text-xs">
                    <dt className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{k}</dt>
                    <dd className="text-foreground/90">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
