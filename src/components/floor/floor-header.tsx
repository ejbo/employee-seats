"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Box, ChevronDown, ChevronRight, Download, Eye, FileImage, FileSpreadsheet, Grid2x2, Layers, Map as MapIcon, Pencil, Sofa, Sparkles, Upload, UserRoundCheck, Wand2 } from "lucide-react";
import type { OfficeCapabilities } from "@/lib/permissions";
import type { FloorMode, FloorView } from "@/hooks/use-floor-url-state";
import { withBasePath } from "@/lib/base-path";
import { cn } from "@/lib/cn";
import { RENDER_STYLE_KEYS, type RenderStyle } from "@/lib/map/render-style";
import { useT } from "@/i18n/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/**
 * 楼层顶栏：左 = 位置（办公室 › 楼层）+ 模式（查看 / 分配 / 编辑）；右 = 显示风格、2D/3D、物件库（编辑时）、导入、导出。
 * 每个入口都带 data-tour，供引导浮层定位。
 */
export function FloorHeader({
  office,
  floors,
  floorId,
  floorName,
  view,
  mode,
  style,
  caps,
  libraryOpen,
  onViewChange,
  onModeChange,
  onStyleChange,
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
  style: RenderStyle;
  caps: OfficeCapabilities;
  libraryOpen: boolean;
  onViewChange: (v: FloorView) => void;
  onModeChange: (m: FloorMode) => void;
  onStyleChange: (s: RenderStyle) => void;
  onImportRoster: () => void;
  onImportFloorplan: () => void;
  onToggleLibrary: () => void;
  exportMenu: React.ReactNode;
}) {
  const router = useRouter();
  const t = useT("floor");
  const tLabels = useT("labels");
  const modes = [
    { key: "view" as const, label: t("mode.view"), icon: Eye, show: true },
    { key: "assign" as const, label: t("mode.assign"), icon: UserRoundCheck, show: caps.canAssign },
    { key: "edit" as const, label: t("mode.edit"), icon: Pencil, show: caps.canEditLayout },
  ].filter((m) => m.show);
  const editing = mode === "edit";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-surface px-4 py-2">
      <div className="flex min-w-0 items-center gap-1.5 text-sm">
        <Link href={`/offices/${office.id}`} className="truncate text-muted-foreground hover:text-foreground">
          {office.name}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-subtle" />
        <Select
          value={floorId}
          onValueChange={(id) => {
            const qs = new URLSearchParams();
            if (view === "3d") qs.set("view", "3d");
            if (style !== "standard") qs.set("style", style);
            router.push(`/offices/${office.id}/floors/${id}${qs.size ? `?${qs}` : ""}`);
          }}
        >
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
        <Segmented value={mode} onChange={onModeChange} options={modes} size="lg" tour="mode-switch" ariaLabel={t("mode.label")} />
      )}

      <div className="flex-1" />

      <Segmented
        value={style}
        onChange={onStyleChange}
        options={RENDER_STYLE_KEYS.map((key) => ({ key, label: tLabels(`renderStyle.${key}`), title: tLabels(`renderStyleHint.${key}`), icon: STYLE_ICONS[key] }))}
        compact
        tour="render-style"
        ariaLabel={t("styleLabel")}
      />
      <Segmented
        // 编辑模式也能切 2D / 3D：两边共用同一份布局、自动保存与撤销记录
        value={view}
        onChange={onViewChange}
        options={[
          { key: "2d", label: "2D", icon: Grid2x2 },
          { key: "3d", label: "3D", icon: Box },
        ]}
        tour="view-toggle"
        ariaLabel={t("viewLabel")}
      />

      {editing && (
        <Button variant={libraryOpen ? "default" : "outline"} size="sm" className="h-8" onClick={onToggleLibrary} data-tour="object-library" aria-pressed={libraryOpen}>
          <Sofa className="h-3.5 w-3.5" />
          {t("library")}
        </Button>
      )}

      {caps.canEditLayout && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8" data-tour="import">
              <Upload className="h-3.5 w-3.5" />
              {t("import.button")}
              <ChevronDown className="h-3 w-3 text-subtle" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={onImportRoster} data-tour="import-roster">
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {t("import.roster")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onImportFloorplan} data-tour="import-floorplan">
              <Wand2 className="mr-2 h-4 w-4" />
              {t("import.floorplan")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <a href={withBasePath(`/api/imports/template?officeId=${office.id}`)} download>
                <Download className="mr-2 h-4 w-4" />
                {t("import.template")}
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {exportMenu}
    </div>
  );
}

const STYLE_ICONS: Record<RenderStyle, typeof Eye> = { standard: MapIcon, drawing: FileImage, render: Sparkles };

function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  compact = false,
  tour,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { key: T; label: string; icon?: typeof Eye; title?: string }[];
  size?: "md" | "lg";
  /** 窄屏只显示图标（文字留给读屏器和宽屏） */
  compact?: boolean;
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
          {compact && Icon ? <span className="sr-only xl:not-sr-only">{label}</span> : label}
        </button>
      ))}
    </div>
  );
}
