"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export interface EmptyAction {
  key: string;
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  href?: string;
  primary?: boolean;
  tour?: string;
}

/**
 * 地图上的空状态卡片：一个标题 + 几个直达下一步的大按钮（不写说明文字，让按钮本身说明）。
 * 外层不拦截指针，画布照常可用。
 */
export function EmptyStateCard({ title, actions, position = "center", tour }: { title: string; actions: EmptyAction[]; position?: "center" | "bottom"; tour?: string }) {
  return (
    <div className={cn("pointer-events-none absolute inset-x-0 z-10 flex justify-center px-4", position === "center" ? "top-1/2 -translate-y-1/2" : "bottom-6")}>
      <div data-ui data-tour={tour} className="pointer-events-auto rounded-2xl border border-border bg-surface/95 p-4 shadow-pop backdrop-blur">
        <div className={cn("text-sm font-semibold", position === "center" ? "mb-3 text-center" : "mb-2")}>{title}</div>
        {actions.length > 0 && (
          <div className={cn("flex flex-wrap justify-center", position === "center" ? "gap-2" : "gap-1.5")}>
            {actions.map((a) => {
              const Icon = a.icon;
              const cls = cn(
                "flex items-center rounded-xl border text-sm font-medium transition",
                position === "center" ? "w-32 flex-col gap-2 px-3 py-4" : "gap-1.5 px-3 py-1.5 text-xs",
                a.primary ? "border-transparent bg-primary text-primary-foreground hover:opacity-90" : "border-border bg-surface hover:border-border-strong hover:bg-muted",
              );
              const inner = (
                <>
                  <Icon className={position === "center" ? "h-5 w-5" : "h-3.5 w-3.5"} />
                  {a.label}
                </>
              );
              return a.href ? (
                <a key={a.key} href={a.href} download className={cls} data-tour={a.tour}>
                  {inner}
                </a>
              ) : (
                <button key={a.key} type="button" onClick={a.onClick} className={cls} data-tour={a.tour}>
                  {inner}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
