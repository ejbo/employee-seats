"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

/** 向导步骤条：已完成的步骤可点回去。 */
export function Steps<T extends string>({
  steps,
  current,
  done,
  onSelect,
  className,
}: {
  steps: { key: T; label: string }[];
  current: T;
  /** 可以点回去的步骤 */
  done?: (key: T) => boolean;
  onSelect?: (key: T) => void;
  className?: string;
}) {
  const currentIndex = steps.findIndex((s) => s.key === current);
  return (
    <ol className={cn("flex flex-wrap items-center gap-1 text-xs", className)}>
      {steps.map((s, i) => {
        const active = s.key === current;
        const complete = done ? done(s.key) : i < currentIndex;
        const clickable = Boolean(onSelect) && complete && !active;
        return (
          <li key={s.key} className="flex items-center gap-1">
            {i > 0 && <span className={cn("h-px w-4", i <= currentIndex ? "bg-foreground/40" : "bg-border")} />}
            <button
              type="button"
              disabled={!clickable}
              onClick={() => onSelect?.(s.key)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2 py-1 transition",
                active ? "bg-foreground font-medium text-background" : complete ? "text-foreground hover:bg-muted" : "text-subtle",
                !clickable && "cursor-default",
              )}
            >
              <span className={cn("flex h-4 w-4 items-center justify-center rounded-full font-mono text-[10px]", active ? "bg-background/20" : complete ? "bg-success/15 text-success" : "bg-muted")}>
                {complete && !active ? <Check className="h-2.5 w-2.5" /> : i + 1}
              </span>
              {s.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
