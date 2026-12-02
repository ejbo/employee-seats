"use client";

import { useLocale, useSetLocale, useT } from "@/i18n/client";
import { htmlLang, LOCALES, LOCALE_SHORT_NAMES } from "@/i18n/config";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/** 中 / EN: the current language is bold; one click switches to the other and re-renders in place. */
export function LocaleToggle({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useT("shell.language");
  const { setLocale, pending } = useSetLocale();
  const next = LOCALES.find((l) => l !== locale) ?? locale;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => setLocale(next)}
      disabled={pending}
      aria-label={t("toggle")}
      title={t("toggle")}
      className={cn("h-9 gap-1 px-2 text-xs", className)}
    >
      {LOCALES.map((l, i) => (
        <span key={l} className="contents">
          {i > 0 && (
            <span aria-hidden className="text-subtle">
              /
            </span>
          )}
          <span lang={htmlLang(l)} className={l === locale ? "font-semibold text-foreground" : "font-normal text-subtle"}>
            {LOCALE_SHORT_NAMES[l]}
          </span>
        </span>
      ))}
    </Button>
  );
}
