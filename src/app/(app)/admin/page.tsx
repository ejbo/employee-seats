import type { Metadata } from "next";
import Link from "next/link";
import { Boxes, Building2, ClipboardList, Palette, UserCog } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { isSuperAdmin } from "@/lib/permissions";
import { demoOfficeCount } from "@/lib/demo/writer";
import { getT } from "@/i18n/server";
import { DemoDataAction } from "./demo-data-action";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("admin");
  return { title: t("title") };
}

const CARDS = [
  { href: "/admin/offices", key: "offices", icon: Building2, ready: true },
  { href: "/admin/departments", key: "departments", icon: Palette, ready: true },
  { href: "/admin/users", key: "users", icon: UserCog, ready: true },
  { href: "/admin/audit", key: "audit", icon: ClipboardList, ready: true },
  { href: "/admin/objects", key: "objects", icon: Boxes, ready: true },
] as const;

export default async function AdminPage() {
  const actor = await requireRole("ADMIN", "/admin");
  const demoOffices = isSuperAdmin(actor.role) ? await demoOfficeCount(prisma) : null;
  const t = await getT("admin");
  // 演示访客看不到账号与授权管理
  const cards = actor.guest ? CARDS.filter((c) => c.href !== "/admin/users") : CARDS;
  return (
    <div className="mx-auto max-w-5xl px-6 pb-24 pt-8">
      <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t("adminOnly")}</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {cards.map(({ href, key, icon: Icon, ready }) =>
          ready ? (
            <Link
              key={href}
              href={href}
              className="flex items-start gap-4 rounded-2xl border border-border bg-surface p-5 transition hover:-translate-y-0.5 hover:border-border-strong hover:shadow-lift"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                <Icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block font-medium">{t(`cards.${key}.title`)}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{t(`cards.${key}.desc`)}</span>
              </span>
            </Link>
          ) : (
            <div key={href} className="flex items-start gap-4 rounded-2xl border border-dashed border-border p-5 opacity-60">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                <Icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block font-medium">
                  {t(`cards.${key}.title`)} <span className="ml-1 text-xs font-normal text-subtle">{t("comingSoon")}</span>
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{t(`cards.${key}.desc`)}</span>
              </span>
            </div>
          ),
        )}
      </div>
      {demoOffices !== null && <DemoDataAction loaded={demoOffices > 0} />}
    </div>
  );
}
