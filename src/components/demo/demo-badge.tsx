"use client";

import { useT } from "@/i18n/client";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** 顶栏上的「演示」标记（DEMO_MODE）。 */
export function DemoBadge() {
  const t = useT("shell.demo");
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="shrink-0 cursor-default rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
            {t("badge")}
          </span>
        </TooltipTrigger>
        <TooltipContent>{t("hint")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
