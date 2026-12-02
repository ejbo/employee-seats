/**
 * Seat-table export (Excel, src/lib/export). The file follows the request's language; headers the importer
 * understands (seat code, employee no., name, department, …) must stay among its aliases (src/lib/import/columns.ts)
 * so an exported file imports back as is.
 */
export default {
  sheet: "座位表",
  /** File name: "<office>[-<floor>]-座位表.xlsx". */
  file: "{name}-座位表",
  column: {
    region: "区域",
    city: "城市",
    office: "办公室",
    floor: "楼层",
    zone: "区域",
    code: "座位编号",
    status: "状态",
    employeeNo: "工号",
    name: "姓名",
    department: "部门",
    team: "团队",
    title: "职位",
    email: "邮箱",
    phone: "电话",
    note: "备注",
    updatedAt: "更新时间",
  },
} as const;
