"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme/theme-provider";
import { useT } from "@/i18n/client";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const t = useT("shell.theme");
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={t("toggle")} title={t("toggle")}>
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
