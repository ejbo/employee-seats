import type { GlobalRole, OfficeRole } from "@/lib/permissions";

export const ROLE_LABELS: Record<GlobalRole, string> = {
  USER: "员工",
  ADMIN: "管理员",
  SUPER_ADMIN: "超级管理员",
};

export const OFFICE_ROLE_LABELS: Record<OfficeRole, string> = {
  EDITOR: "座位编辑",
  MANAGER: "办公室管理员",
};

export type SeatStatus = "ACTIVE" | "RESERVED" | "DISABLED";
export type SeatState = "free" | "occupied" | "reserved" | "disabled";

export const SEAT_STATUS_LABELS: Record<SeatStatus, string> = {
  ACTIVE: "正常",
  RESERVED: "预留",
  DISABLED: "停用",
};

export const SEAT_STATE_LABELS: Record<SeatState, string> = {
  free: "空闲",
  occupied: "已用",
  reserved: "预留",
  disabled: "停用",
};

/** API 错误码 → 用户可读文案。 */
export const ERROR_MESSAGES: Record<string, string> = {
  unauthenticated: "请先登录",
  forbidden: "没有权限执行此操作",
  not_found: "对象不存在或已被删除",
  invalid_input: "输入内容不合法",
  invalid_json: "请求格式错误",
  conflict: "数据冲突，请刷新后重试",
  version_conflict: "楼层已被他人修改，请重新加载后再保存",
  object_in_use: "该物件已放置在楼层上，先移除实例或选择强制删除",
  seat_occupied: "该座位已有人",
  employee_seated: "该员工已有座位",
  seat_code_taken: "座位编号已存在",
  preview_stale: "数据已变化，请重新预览后再应用",
  office_exists: "同一区域/城市下已有同名办公室",
  office_has_seated: "办公室仍有已落座员工，无法删除",
  floor_exists: "该办公室已有同名楼层",
  floor_has_seated: "楼层仍有已落座员工，无法删除",
  department_exists: "部门名称已存在",
  employee_exists: "该工号已存在",
  invalid_employee_no: "工号格式不正确",
  employee_not_found: "员工不存在",
  employee_inactive: "该员工已离职，请先复职",
  seat_not_assignable: "预留或停用的座位不能分配",
  cross_office_move_forbidden: "跨办公室移动座位需要管理员权限",
  unsupported_file: "不支持的文件类型（仅 PNG / JPG / WebP）",
  file_too_large: "文件太大",
  same_seat: "不能选择同一个座位",
  import_errors: "导入内容有错误，请按提示修正后重新预览",
  no_rows: "文件里没有可导入的数据（请确认第一行是表头）",
  user_not_found: "没有找到该用户",
  invalid_email: "邮箱格式不正确",
  email_taken: "该邮箱已被其他账号使用",
  weak_password: "密码至少 8 位",
  password_too_long: "密码太长",
  wrong_password: "当前密码不正确",
  no_password_login: "未启用密码登录",
  already_setup: "系统已经初始化，请直接登录",
  signup_disabled: "未开放注册，请联系管理员开通账号",
  domain_not_allowed: "该邮箱域名不允许注册",
  last_super_admin: "不能移除最后一个超级管理员",
  cannot_change_self: "不能修改自己的角色",
  internal_error: "服务器开小差了，请稍后重试",
  demo_forbidden: "演示环境不开放此操作",
  demo_limit: "已达到演示环境的数量上限",
  rate_limited: "操作太频繁，请稍后再试",
  body_too_large: "提交的内容太大",
  ai_not_configured: "AI 模型未配置",
  ai_failed: "模型调用失败",
  ai_key_unreadable: "保存的 API key 无法解密，请重新输入",
  too_many_tokens: "令牌太多了，先撤销不用的",
};

export function errorMessage(code: string | undefined, fallback = "操作失败"): string {
  if (!code) return fallback;
  return ERROR_MESSAGES[code] ?? `${fallback}（${code}）`;
}
