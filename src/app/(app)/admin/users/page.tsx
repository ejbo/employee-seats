import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { isLocalAuthEnabled } from "@/lib/auth";
import { isSuperAdmin } from "@/lib/permissions";
import { UserAdminTable } from "@/components/admin/user-admin-table";

export const metadata: Metadata = { title: "用户与权限" };

export default async function AdminUsersPage() {
  const actor = await requireRole("ADMIN", "/admin/users");
  if (actor.guest) redirect("/admin");
  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-8">
      <h1 className="text-xl font-semibold tracking-tight">用户与权限</h1>
      <UserAdminTable isSuper={isSuperAdmin(actor.role)} selfId={actor.id} passwordLogin={isLocalAuthEnabled} />
    </div>
  );
}
