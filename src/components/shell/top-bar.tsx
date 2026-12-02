import Link from "next/link";
import { MapPinned } from "lucide-react";
import type { Actor } from "@/lib/auth/guards";
import type { OfficeGroup } from "@/lib/offices/queries";
import { isAdmin } from "@/lib/permissions";
import { getT } from "@/i18n/server";
import { MobileNav } from "./mobile-nav";
import { ThemeToggle } from "./theme-toggle";
import { LocaleToggle } from "./locale-toggle";
import { UserMenu } from "./user-menu";
import { GlobalSearch } from "./global-search";
import { DemoBadge } from "@/components/demo/demo-badge";
import { AiModelButton } from "@/components/ai-settings/ai-button";

export async function TopBar({ user, groups, demo }: { user: Actor; groups: OfficeGroup[]; demo: boolean }) {
  const t = await getT("common");
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-3 sm:gap-4 sm:px-4">
      <MobileNav groups={groups} admin={isAdmin(user.role)} />
      <Link href="/" className="flex shrink-0 items-center gap-2.5 text-sm font-semibold tracking-tight">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <MapPinned className="h-4 w-4" />
        </span>
        <span className="hidden sm:inline">{t("appName")}</span>
      </Link>
      {demo && <DemoBadge />}
      <div className="flex flex-1 justify-center px-2">
        <GlobalSearch />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <AiModelButton />
        <ThemeToggle />
        <LocaleToggle />
        <UserMenu user={user} />
      </div>
    </header>
  );
}
