"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Box, ChevronDown, ChevronRight, Download, Eye, FileSpreadsheet, Grid2x2, Layers, Pencil, Sofa, Upload, UserRoundCheck, Wand2 } from "lucide-react";
import type { OfficeCapabilities } from "@/lib/permissions";
import type { FloorMode, FloorView } from "@/hooks/use-floor-url-state";
import { withBasePath } from "@/lib/base-path";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/**
 * 楼层顶栏：左 = 位置（办公室 › 楼层）+ 模式（查看 / 分配 / 编辑）；右 = 2D/3D、物件库（编辑时）、导入、导出。
 * 每个入口都带 data-tour，供引导浮层定位。
 */
export function FloorHeader({
  office,
  floors,
  floorId,
  floorName,
  view,
  mode,
  caps,
  libraryOpen,
  onViewChange,
  onModeChange,
  onImportRoster,
  onImportFloorplan,
  onToggleLibrary,
  exportMenu,
}: {
  office: { id: string; name: string };
  floors: { id: string; name: string }[];
  floorId: string;
  floorName: string;
  view: FloorView;
  mode: FloorMode;
  caps: OfficeCapabilities;
  libraryOpen: boolean;
  onViewChange: (v: FloorView) => void;
  onModeChange: (m: FloorMode) => void;
  onImportRoster: () => void;
  onImportFloorplan: () => void;
  onToggleLibrary: () => void;
  exportMenu: React.ReactNode;
}) {
  const router = useRouter();
  const modes = [
    { key: "view" as const, label: "查看", icon: Eye, show: true },
    { key: "assign" as const, label: "分配", icon: UserRoundCheck, show: caps.canAssign },
    { key: "edit" as const, label: "编辑", icon: Pencil, show: caps.canEditLayout },
  ].filter((m) => m.show);
  const editing = mode === "edit";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-surface px-4 py-2">
      <div className="flex min-w-0 items-center gap-1.5 text-sm">
        <Link href={`/offices/${office.id}`} className="truncate text-muted-foreground hover:text-foreground">
          {office.name}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-subtle" />
        <Select value={floorId} onValueChange={(id) => router.push(`/offices/${office.id}/floors/${id}${view === "3d" ? "?view=3d" : ""}`)}>
          <SelectTrigger className="h-8 w-auto min-w-24 gap-1 border-transparent bg-transparent px-2 font-semibold shadow-none hover:bg-muted" data-tour="floor-switch">
            <Layers className="h-3.5 w-3.5 text-subtle" />
            <SelectValue placeholder={floorName} />
          </SelectTrigger>
          <SelectContent>
            {floors.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {modes.length > 1 && (
        <Segmented value={mode} onChange={onModeChange} options={modes} size="lg" tour="mode-switch" ariaLabel="模式" />
      )}

      <div className="flex-1" />

      <Segmented
        value={editing ? "2d" : view}
        // 编辑只在 2D 进行：编辑时点 3D = 回到查看并切到 3D（由 onViewChange 一并处理）
        onChange={onViewChange}
        options={[
          { key: "2d", label: "2D", icon: Grid2x2 },
          { key: "3d", label: "3D", icon: Box, title: editing ? "退出编辑并查看 3D" : undefined },
        ]}
        tour="view-toggle"
        ariaLabel="视图"
      />

      {editing && (
        <Button variant={libraryOpen ? "default" : "outline"} size="sm" className="h-8" onClick={onToggleLibrary} data-tour="object-library" aria-pressed={libraryOpen}>
          <Sofa className="h-3.5 w-3.5" />
          物件库
        </Button>
      )}

      {caps.canEditLayout && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8" data-tour="import">
              <Upload className="h-3.5 w-3.5" />
              导入
              <ChevronDown className="h-3 w-3 text-subtle" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={onImportRoster} data-tour="import-roster">
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              导入名单（Excel / CSV）
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onImportFloorplan} data-tour="import-floorplan">
              <Wand2 className="mr-2 h-4 w-4" />
              导入户型图
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <a href={withBasePath(`/api/imports/template?officeId=${office.id}`)} download>
                <Download className="mr-2 h-4 w-4" />
                下载名单模板
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {exportMenu}
    </div>
  );
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  tour,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { key: T; label: string; icon?: typeof Eye; title?: string }[];
  size?: "md" | "lg";
  tour?: string;
  ariaLabel?: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} data-tour={tour} className="flex items-center rounded-lg border border-border bg-muted p-0.5">
      {options.map(({ key, label, icon: Icon, title }) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          title={title}
          data-tour={tour ? `${tour}-${key}` : undefined}
          onClick={() => value !== key && onChange(key)}
          className={cn(
            "flex items-center gap-1.5 rounded-md font-medium transition",
            size === "lg" ? "h-8 px-3 text-sm" : "h-7 px-2.5 text-xs",
            value === key ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {Icon && <Icon className={size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5"} />}
          {label}
        </button>
      ))}
    </div>
  );
}
