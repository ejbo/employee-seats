/* i18n-exempt-file: words the roster parser recognizes (header aliases, status values) — input data, not UI copy */

/**
 * Header aliases per field, matched after `normalizeHeader` (NFKC, lower case, no spaces / dots / brackets).
 * Chinese and English both work in any locale; the template's headers (`import.field.*` in each language) must be
 * listed here — tests/import-template.test.ts round-trips them.
 */
export const COLUMN_ALIASES = {
  seatCode: new Set(["seat", "seatcode", "seat_code", "seatno", "seat_no", "seatnumber", "seat_number", "desk", "座位编号", "座位号", "座位", "工位", "工位号", "工位编号", "位置"]),
  employeeNo: new Set(["employeeid", "employee_id", "employeeno", "employee_no", "empid", "emp_id", "staffid", "staff_id", "account", "account_number", "accountnumber", "uid", "id", "工号", "员工号", "员工编号", "账号"]),
  name: new Set(["name", "姓名", "员工姓名", "员工", "人员", "名字"]),
  department: new Set(["department", "dept", "部门", "所属部门", "一级部门", "事业部"]),
  team: new Set(["team", "group", "团队", "小组", "二级部门", "科室", "组"]),
  title: new Set(["title", "position", "职位", "岗位", "职务"]),
  email: new Set(["email", "mail", "邮箱", "邮件", "电子邮箱"]),
  phone: new Set(["phone", "tel", "mobile", "电话", "手机", "手机号", "联系电话"]),
  note: new Set(["note", "notes", "remark", "remarks", "comment", "备注", "说明"]),
  floor: new Set(["floor", "楼层", "层", "楼"]),
  status: new Set(["status", "state", "状态", "在职状态"]),
} as const;

/** A 「状态」 / Status value meaning the employee has left. */
export const DEPARTURE_RE = /离职|inactive|left|leave|resigned|停用/i;
