/**
 * 导入预览里错误 / 提醒的「怎么改」：按问题代码给一句可操作的修正建议（纯数据，客户端展示）。
 */
export const ISSUE_FIX: Record<string, string> = {
  unknown_seat: "核对编号与模板「座位清单」一致，或先在编辑模式添加这个座位",
  ambiguous_seat: "「楼层」列填系统里的楼层名，如 3F",
  seat_disabled: "换一个座位，或在编辑模式把它改回可用",
  duplicate_seat: "同一座位只能分给一个人，删掉或改掉其中一行",
  missing_employee_no: "补上工号；如果工号在别的列，回到「对应列」指定",
  duplicate_employee: "同一工号只保留一行",
  missing_name: "新员工需要填写姓名",
  cross_office_move_forbidden: "请管理员导入，或先在原办公室释放 TA 的座位",
};

export function issueFix(code: string): string | null {
  return ISSUE_FIX[code] ?? null;
}
