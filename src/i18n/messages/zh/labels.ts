/** Enum labels (roles, office roles, seat status / state, map room types, floor finishes, workstation and display styles) — `t(`labels.role.${role}`)`. */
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
  /** Room types on the map (`RoomType`, src/lib/map/types.ts). */
  roomType: {
    office: "办公区",
    meeting: "会议室",
    pantry: "茶水间",
    restroom: "卫生间",
    elevator: "电梯厅",
    stairs: "楼梯",
    storage: "储物间",
    reception: "前台",
    corridor: "走廊",
    other: "其他",
  },
  /** Room floor finishes (`FloorStyle`). */
  floorStyle: {
    plain: "素色",
    tile: "瓷砖",
    wood: "木地板",
    carpet: "地毯",
  },
  /** Workstation styles (`SeatStyle`). */
  seatStyle: {
    "desk-basic": "直桌",
    "desk-l": "L 形桌（右）",
    "desk-l-left": "L 形桌（左）",
    bench: "长条工位",
  },
  /** Display styles (`RenderStyle`, src/lib/map/render-style.ts) and their tooltips. */
  renderStyle: {
    standard: "标准",
    drawing: "图纸",
    render: "渲染",
  },
  renderStyleHint: {
    standard: "简洁蓝图，信息最清楚",
    drawing: "以导入的原图纸为底（自动增强），叠加工位",
    render: "地板材质、家具、楼梯、电梯动画",
  },
} as const;
