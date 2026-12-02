/**
 * 示例数据的标记（不改数据库结构）：
 *   - 办公室：`Office.description` 以 DEMO_OFFICE_MARKER 开头；
 *   - 员工：工号在示例号段内（DEMO_EMPLOYEE_NO，91xxxxx），且邮箱域名是 DEMO_EMAIL_DOMAIN（RFC 2606 保留域名，真实员工不会用）；
 *   - 部门：示例部门名，且移除示例数据后已经没有员工 / 区域引用。
 * 只有带标记的数据会被「加载 / 移除示例数据」改动；同名但不带标记的真实办公室 / 员工一律跳过。
 */
// i18n-exempt: stored marker in Office.description that identifies sample offices; must never change
export const DEMO_OFFICE_MARKER = "示例数据";
export const DEMO_EMAIL_DOMAIN = "example.com";
/** 示例员工的工号号段：7 位、以 91 开头 */
export const DEMO_EMPLOYEE_NO = /^91\d{5}$/;
export const DEMO_EMPLOYEE_NO_PREFIX = "91";

export function isDemoOfficeDescription(description: string | null | undefined): boolean {
  return (description ?? "").startsWith(DEMO_OFFICE_MARKER);
}

export function isDemoEmail(email: string | null | undefined): boolean {
  return (email ?? "").toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);
}

/** 示例员工 = 示例号段 + 示例邮箱域名（两者都满足才算）。 */
export function isDemoEmployee(e: { employeeKey: string; email: string | null | undefined }): boolean {
  return DEMO_EMPLOYEE_NO.test(e.employeeKey) && isDemoEmail(e.email);
}
