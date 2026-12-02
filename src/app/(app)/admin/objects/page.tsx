import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guards";
import { ObjectManager } from "@/components/admin/object-manager";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("objects.admin");
  return { title: t("title") };
}

export default async function AdminObjectsPage() {
  await requireRole("ADMIN", "/admin/objects");
  const t = await getT("objects.admin");
  return (
    <div className="mx-auto max-w-4xl px-6 pb-24 pt-8">
      <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      <ObjectManager />
    </div>
  );
}
