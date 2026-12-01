/**
 * 工号 / 座位编号的规范化与匹配键（纯函数，客户端/服务端/测试通用）。
 *
 * 工号的格式因公司而异（纯数字、带字母前缀、带连字符……），这里不做任何格式假设：
 * 只做 NFKC（全角→半角）、去掉所有空白、大小写折叠。`E-001`、`e-001`、`Ｅ－００１`、
 * ` e 001`… 中只要规范化后相同就是同一个人；`E001` 与 `E-001`、`001` 与 `1` 则不同。
 */

/** 工号的规范文本：NFKC（全角→半角）、去空白、小写。 */
export function canonicalAccountText(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

/** 工号的存储文本：NFKC、去空白，保留大小写（显示用；匹配一律用 accountMatchKey）。 */
export function normalizeEmployeeNo(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").replace(/\s+/g, "");
}

/** 姓名的匹配文本：同样折叠，`李 明`/`李明`、`Li Wei`/`liwei` 视为同一人。 */
export function canonicalPersonName(value: string | null | undefined): string {
  return canonicalAccountText(value);
}

/**
 * 工号匹配键（`Employee.employeeKey` 存的就是它）：规范文本，空值 → null。
 * 只能用 `===` 比较，绝不转成数字（前导零有意义）。
 */
export function accountMatchKey(value: string | null | undefined): string | null {
  const text = canonicalAccountText(value);
  return text || null;
}

/** 两个工号写法是否指同一个人。 */
export function sameAccount(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = accountMatchKey(a);
  return ka !== null && ka === accountMatchKey(b);
}

/** 座位编号规范化：NFKC、去空白、大写（`a-01` / `Ａ－０１` → `A-01`）。 */
export function normalizeSeatCode(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").replace(/\s+/g, "").toUpperCase();
}

/** 座位编号自然排序（A-2 排在 A-10 前面）。 */
export function compareSeatCodes(a: string, b: string): number {
  return a.localeCompare(b, "zh-Hans-CN", { numeric: true, sensitivity: "base" });
}
