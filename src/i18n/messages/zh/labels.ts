/** Enum labels (roles, seat status) — `t(`labels.role.${role}`)`. Replaces the constants in src/lib/labels.ts. */
export default {
  role: {
    USER: "员工",
    ADMIN: "管理员",
    SUPER_ADMIN: "超级管理员",
  },
  officeRole: {
    EDITOR: "座位编辑",
    MANAGER: "办公室管理员",
  },
  seatStatus: {
    ACTIVE: "正常",
    RESERVED: "预留",
    DISABLED: "停用",
  },
  seatState: {
    free: "空闲",
    occupied: "已用",
    reserved: "预留",
    disabled: "停用",
  },
} as const;
