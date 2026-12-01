import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guards";
import { ObjectManager } from "@/components/admin/object-manager";

export const metadata: Metadata = { title: "自定义物件" };

export default async function AdminObjectsPage() {
  await requireRole("ADMIN", "/admin/objects");
  return (
    <div className="mx-auto max-w-4xl px-6 pb-24 pt-8">
      <h1 className="text-xl font-semibold tracking-tight">自定义物件</h1>
      <p className="mt-1 text-sm text-muted-foreground">停用后不再出现在物件库，已放置的保留。</p>
      <ObjectManager />
    </div>
  );
}
