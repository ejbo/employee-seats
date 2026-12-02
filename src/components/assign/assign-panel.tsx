"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, FileSpreadsheet, GripVertical, UserPlus } from "lucide-react";
import type { DepartmentSummary, EmployeeSummary } from "@/lib/map/types";
import { beginDragCandidate } from "@/stores/drag-store";
import { Button } from "@/components/ui/button";
import { EmployeeFormDialog } from "@/components/employees/employee-form-dialog";
import { EmployeePicker } from "./employee-picker";
import { useT } from "@/i18n/client";

/** 分配模式左侧面板：未落座员工，可拖到座位上。名单为空时直接给「导入名单 / 新建员工」。 */
export function AssignPanel({
  employees,
  departments,
  onCreated,
  onImportRoster,
}: {
  employees: EmployeeSummary[];
  departments: Record<string, DepartmentSummary>;
  onCreated: () => void;
  /** 有导入权限时传入 */
  onImportRoster?: () => void;
}) {
  const t = useT("floor.assign");
  const [open, setOpen] = useState(true);
  const deptList = Object.values(departments).map((d) => ({ id: d.id, name: d.name }));

  if (!open) {
    return (
      <button
        type="button"
        data-ui
        data-tour="assign-panel"
        onClick={() => setOpen(true)}
        className="absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs font-medium shadow-lift backdrop-blur"
      >
        <ChevronRight className="h-3.5 w-3.5" />
        {t("unseated")} {employees.length}
      </button>
    );
  }

  return (
    <aside data-ui data-tour="assign-panel" className="absolute inset-y-3 left-3 z-10 flex w-72 flex-col rounded-2xl border border-border bg-surface/95 shadow-pop backdrop-blur">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <GripVertical className="h-4 w-4 text-subtle" />
          {t("unseated")}
          <span className="rounded-full bg-muted px-1.5 font-mono text-[10px] text-muted-foreground">{employees.length}</span>
        </div>
        <div className="flex items-center gap-0.5">
          {onImportRoster && (
            <Button variant="ghost" size="icon-sm" aria-label={t("importRoster")} title={t("importRoster")} onClick={onImportRoster}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
            </Button>
          )}
          <EmployeeFormDialog
            mode="create"
            departments={deptList}
            onSaved={onCreated}
            trigger={
              <Button variant="ghost" size="icon-sm" aria-label={t("newEmployee")} title={t("newEmployee")}>
                <UserPlus className="h-3.5 w-3.5" />
              </Button>
            }
          />
          <Button variant="ghost" size="icon-sm" aria-label={t("collapse")} onClick={() => setOpen(false)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {employees.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
          <p className="text-sm text-muted-foreground">{t("nobodyWaiting")}</p>
          {onImportRoster && (
            <Button size="sm" onClick={onImportRoster}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {t("importRoster")}
            </Button>
          )}
          <EmployeeFormDialog
            mode="create"
            departments={deptList}
            onSaved={onCreated}
            trigger={
              <Button size="sm" variant="outline">
                <UserPlus className="h-3.5 w-3.5" />
                {t("newEmployee")}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <p className="px-3 pt-2 text-[11px] leading-relaxed text-muted-foreground">{t("dragHint")}</p>
          <div className="min-h-0 flex-1 px-2 pb-2 pt-2">
            <EmployeePicker
              employees={employees}
              departments={departments}
              draggable={(ev, emp) => {
                ev.preventDefault();
                beginDragCandidate(ev, {
                  kind: "employee",
                  employeeId: emp.id,
                  fromSeatId: null,
                  label: emp.name,
                  sub: emp.employeeNo,
                  color: emp.departmentId ? departments[emp.departmentId]?.color : undefined,
                });
              }}
            />
          </div>
        </>
      )}
    </aside>
  );
}
