import "server-only";
import type { Db } from "@/lib/audit";
import { normalizeEmail } from "@/lib/auth/identity";
import { normalizeEmployeeNo } from "@/lib/employee-key";

/**
 * 花名册员工对应的登录账号（该账号尚未关联别的员工时）：先按工号（规范化后不区分大小写），
 * 再按邮箱。`key` 是 accountMatchKey(employeeNo)，留在签名里只为兼容调用方。
 */
export async function findLinkableUserId(
  db: Db,
  key: string,
  employeeNo: string,
  email?: string | null,
): Promise<string | null> {
  const no = normalizeEmployeeNo(employeeNo) || key;
  if (no) {
    const byNo = await db.user.findFirst({
      where: { employeeNo: { equals: no, mode: "insensitive" }, employee: null },
      select: { id: true },
    });
    if (byNo) return byNo.id;
  }
  const e = normalizeEmail(email);
  if (e) {
    const byEmail = await db.user.findFirst({ where: { email: e, employee: null }, select: { id: true } });
    if (byEmail) return byEmail.id;
  }
  return null;
}
