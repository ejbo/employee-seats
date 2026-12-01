import { isAdmin, type GlobalRole } from "@/lib/permissions";

type Row = { id: string; key: string; name: string; category: string; w: number; d: number; h: number; spec: unknown; thumbnailKey: string | null; isActive: boolean; createdAt: Date; createdById?: string | null };

/** 管理员可以改所有自定义物件；其他人只能改自己建的。 */
export function canEditObject(actor: { id: string; role: GlobalRole }, row: { createdById?: string | null }): boolean {
  return isAdmin(actor.role) || (Boolean(row.createdById) && row.createdById === actor.id);
}

/** ObjectType 行 → API 返回的摘要（传入当前用户时附带 canEdit） */
export function toSummary(t: Row, actor?: { id: string; role: GlobalRole }) {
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
