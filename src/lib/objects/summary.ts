import { isAdmin, type GlobalRole } from "@/lib/permissions";

type Row = { id: string; key: string; name: string; category: string; w: number; d: number; h: number; spec: unknown; thumbnailKey: string | null; isActive: boolean; createdAt: Date; createdById?: string | null };

/** 管理员可以改所有自定义物件；其他人（含演示访客）只能改自己建的。 */
export function canEditObject(actor: { id: string; role: GlobalRole; guest?: boolean }, row: { createdById?: string | null }): boolean {
  return (isAdmin(actor.role) && !actor.guest) || (Boolean(row.createdById) && row.createdById === actor.id);
}

/** ObjectType 行 → API 返回的摘要（传入当前用户时附带 canEdit） */
export function toSummary(t: Row, actor?: { id: string; role: GlobalRole; guest?: boolean }) {
  return {
    id: t.id,
    key: t.key,
    name: t.name,
    category: t.category,
    w: t.w,
    d: t.d,
    h: t.h,
    spec: t.spec,
    thumbnailKey: t.thumbnailKey,
    isActive: t.isActive,
    createdAt: t.createdAt.toISOString(),
    ...(actor ? { canEdit: canEditObject(actor, t) } : {}),
  };
}
