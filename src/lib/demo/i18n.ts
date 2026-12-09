/* i18n-exempt-file: bilingual zh/en lookup for the bundled sample offices, rooms, zones, departments and employees */
/**
 * 示例数据的中英双语映射（只作用于带示例标记的办公室 / 部门 / 员工，真实用户数据原样不动）：
 *   - 数据库里仍存单一基准文本（与种子、`demo:reset`、唯一索引一致）；
 *   - 读取侧按请求 `Locale` 转为中文或英文；
 *   - 编辑保存侧把未改动的英文示例名还原为基准中文，避免英文界面下保存后污染库里的基准值。
 */
import type { Locale } from "@/i18n/config";
import type { LayoutSaveBody } from "@/lib/floors/ops-schema";
import type { ImportDiff } from "@/lib/import/diff";
import type { ParsedSeatRow } from "@/lib/import/parse";
import type { FloorDecor } from "@/lib/map/types";
import { accountMatchKey } from "../employee-key";
import { buildDemoDataset } from "./index";
import { DEMO_OFFICE_MARKER, isDemoEmployee, isDemoOfficeDescription } from "./marker";

interface BiMap {
  readonly zhToEn: Readonly<Record<string, string>>;
  readonly enToZh: Readonly<Record<string, string>>;
}

function biMap(pairs: Readonly<Record<string, string>>): BiMap {
  const enToZh: Record<string, string> = {};
  for (const [zh, en] of Object.entries(pairs)) {
    enToZh[en] = zh;
  }
  return { zhToEn: pairs, enToZh };
}

function tr(map: BiMap, value: string, locale: Locale): string {
  if (!value) return value;
  return locale === "en" ? (map.zhToEn[value] ?? value) : (map.enToZh[value] ?? value);
}

function toZh(map: BiMap, value: string): string {
  if (!value) return value;
  return map.enToZh[value] ?? value;
}

export const DEMO_REGIONS = biMap({
  华东: "East China",
  华南: "South China",
  海外: "Overseas",
});

export const DEMO_CITIES = biMap({
  上海: "Shanghai",
  杭州: "Hangzhou",
  深圳: "Shenzhen",
  新加坡: "Singapore",
});

export const DEMO_OFFICE_NAMES = biMap({
  总部大厦: "HQ Tower",
  研发中心: "R&D Center",
  销售中心: "Sales Center",
  新加坡办公室: "Singapore Office",
});

export const DEMO_ADDRESSES = biMap({
  "上海市浦东新区银杏路 188 号": "188 Ginkgo Rd, Pudong, Shanghai",
  "杭州市余杭区青檀路 66 号 B 座": "Bldg B, 66 Qingtang Rd, Yuhang, Hangzhou",
  "深圳市南山区海樱路 21 号 12F": "12F, 21 Haiying Rd, Nanshan, Shenzhen",
});

export const DEMO_DEPARTMENT_NAMES = biMap({
  平台研发部: "Platform R&D",
  移动开发部: "Mobile Dev",
  数据智能部: "Data & AI",
  测试质量部: "QA & Testing",
  产品设计部: "Product & Design",
  市场部: "Marketing",
  销售部: "Sales",
  客户成功部: "Customer Success",
  人力资源部: "People & HR",
  财务部: "Finance",
  行政部: "Workplace & Admin",
  总裁办: "Executive Office",
});

export const DEMO_ZONE_NAMES = biMap({
  ...DEMO_DEPARTMENT_NAMES.zhToEn,
  销售一组: "Sales Team 1",
  销售二组: "Sales Team 2",
});

export const DEMO_ROOM_NAMES = biMap({
  // 核心筒
  电梯厅: "Elevator Hall",
  "电梯 1": "Elevator 1",
  "电梯 2": "Elevator 2",
  "电梯 3": "Elevator 3",
  "电梯 4": "Elevator 4",
  弱电间: "IDF Closet",
  楼梯间: "Stairs",
  男卫生间: "Men's Restroom",
  女卫生间: "Women's Restroom",
  // 总部大厦
  研发开放办公区: "R&D Open Office",
  泰山会议室: "Taishan Room",
  华山会议室: "Huashan Room",
  文印室: "Copy Room",
  黄山会议室: "Huangshan Room",
  庐山会议室: "Lushan Room",
  研发总监室: "R&D Director",
  茶水间: "Pantry",
  储物间: "Storage",
  活动室: "Game Room",
  衡山会议室: "Hengshan Room",
  设备实验室: "Hardware Lab",
  大堂: "Lobby",
  咖啡吧: "Café",
  培训室: "Training Room",
  会议走廊: "Corridor",
  母婴室: "Nursing Room",
  长江厅: "Yangtze Hall",
  黄河厅: "Yellow River Hall",
  行政人事办公室: "Admin & HR Office",
  开放办公区: "Open Office",
  总裁室: "CEO Office",
  副总裁室: "VP Office",
  董事会议室: "Boardroom",
  档案室: "Archive Room",
  峨眉会议室: "Emei Room",
  图书角: "Reading Lounge",
  武夷会议室: "Wuyi Room",
  雁荡会议室: "Yandang Room",
  打印间: "Print Room",
  // 研发中心
  研发办公区: "R&D Workspace",
  西湖厅: "West Lake Hall",
  钱塘厅: "Qiantang Hall",
  "电话间 1": "Phone Booth 1",
  "电话间 2": "Phone Booth 2",
  讨论室: "Huddle Room",
  技术总监室: "Tech Director",
  移动测试实验室: "Mobile Lab",
  天目厅: "Tianmu Hall",
  莫干厅: "Mogan Hall",
  储物柜间: "Locker Room",
  // 深圳 / 新加坡
  前台: "Reception",
  总经理室: "GM Office",
  鹏城厅: "Pengcheng Hall",
  "洽谈室 A": "Meeting Room A",
  "洽谈室 B": "Meeting Room B",
  样品间: "Sample Room",
  销售办公区: "Sales Floor",
  狮城厅: "Merlion Hall",
});

export const DEMO_FURNITURE_NAMES = biMap({
  机柜: "Server Rack",
  测试机柜: "Test Rack",
  复印机: "Copier",
  形象墙: "Logo Wall",
  前台: "Reception Desk",
  餐桌: "Dining Table",
});

export const DEMO_SEAT_NOTES = biMap({
  新员工预留: "Reserved for new hire",
  显示器报修: "Monitor under repair",
  访客工位: "Visitor desk",
  实习生预留: "Reserved for intern",
  工位改造中: "Under renovation",
  外包驻场: "Contractor desk",
  桌腿松动待修: "Desk repair needed",
  电源故障: "Power outlet fault",
  共享工位: "Hot desk",
});

export const DEMO_TEAMS = biMap({
  基础架构组: "Infrastructure",
  中间件组: "Middleware",
  云原生组: "Cloud Native",
  "iOS 组": "iOS",
  "Android 组": "Android",
  跨端组: "Cross-Platform",
  数据平台组: "Data Platform",
  算法组: "ML & Algorithms",
  "BI 组": "Business Intelligence",
  功能测试组: "Functional QA",
  自动化组: "QA Automation",
  性能组: "Performance",
  产品组: "Product",
  交互组: "UX Design",
  视觉组: "Visual Design",
  品牌组: "Brand",
  活动组: "Events",
  内容组: "Content",
  华东大区: "East China Sales",
  华南大区: "South China Sales",
  大客户组: "Enterprise",
  实施组: "Implementation",
  技术支持组: "Tech Support",
  培训组: "Enablement",
  招聘组: "Recruiting",
  薪酬组: "Comp & Benefits",
  员工关系组: "Employee Relations",
  会计组: "Accounting",
  资金组: "Treasury",
  税务组: "Tax",
  行政组: "Workplace",
  "IT 支持组": "IT Support",
  总裁办: "Executive",
});

export const DEMO_TITLES = biMap({
  软件工程师: "Software Engineer",
  高级工程师: "Senior Engineer",
  资深工程师: "Staff Engineer",
  架构师: "Principal Architect",
  移动开发工程师: "Mobile Engineer",
  技术专家: "Tech Lead",
  数据工程师: "Data Engineer",
  算法工程师: "ML Engineer",
  数据分析师: "Data Analyst",
  高级算法专家: "Staff ML Scientist",
  测试工程师: "QA Engineer",
  测试开发工程师: "SDET",
  质量专家: "QA Lead",
  产品经理: "Product Manager",
  高级产品经理: "Senior PM",
  交互设计师: "UX Designer",
  视觉设计师: "Visual Designer",
  市场专员: "Marketing Specialist",
  品牌经理: "Brand Manager",
  内容运营: "Content Strategist",
  销售代表: "Account Executive",
  客户经理: "Account Manager",
  高级客户经理: "Senior Account Manager",
  销售总监: "Sales Director",
  实施顾问: "Solutions Consultant",
  技术支持工程师: "Support Engineer",
  客户成功经理: "Customer Success Manager",
  招聘专员: "Recruiter",
  HRBP: "HRBP",
  薪酬专员: "Payroll Specialist",
  会计: "Accountant",
  财务分析师: "Financial Analyst",
  税务专员: "Tax Specialist",
  行政专员: "Workplace Coordinator",
  前台: "Receptionist",
  "IT 工程师": "IT Engineer",
  总裁: "CEO",
  副总裁: "VP",
  总裁助理: "Executive Assistant",
  战略经理: "Strategy Manager",
  研发总监: "R&D Director",
  行政经理: "Workplace Manager",
  技术总监: "Engineering Director",
  区域总经理: "Regional GM",
});

interface EmpNameIndex {
  byKey: Map<string, { zh: string; en: string }>;
}

let empIndex: EmpNameIndex | null = null;
function getEmpIndex(): EmpNameIndex {
  if (empIndex) return empIndex;
  const byKey = new Map<string, { zh: string; en: string }>();
  for (const e of buildDemoDataset().employees) {
    byKey.set(e.employeeKey, { zh: e.name, en: e.nameEn });
  }
  empIndex = { byKey };
  return empIndex;
}

/** 示例办公室的说明文案（仅用于展示；存储侧保持 DEMO_OFFICE_MARKER 不变）。 */
export function demoOfficeDescription(description: string | null | undefined, locale: Locale): string {
  if (!description) return "";
  if (locale === "en" && description === DEMO_OFFICE_MARKER) return "Sample data";
  return description;
}

/** 按语言转换带示例标记的办公室字段；非示例办公室原样返回。 */
export function localizeDemoOffice<T extends { name: string; region?: string; city?: string; address?: string; description?: string | null }>(
  office: T,
  locale: Locale,
  forceDemo = false,
): T {
  const isDemo = forceDemo || isDemoOfficeDescription(office.description);
  if (!isDemo) return office;
  return {
    ...office,
    name: tr(DEMO_OFFICE_NAMES, office.name, locale),
    ...(office.region !== undefined ? { region: tr(DEMO_REGIONS, office.region, locale) } : {}),
    ...(office.city !== undefined ? { city: tr(DEMO_CITIES, office.city, locale) } : {}),
    ...(office.address !== undefined ? { address: tr(DEMO_ADDRESSES, office.address, locale) } : {}),
  };
}

/** 编辑示例办公室时，把未改动的英文示例字段还原为基准中文。 */
export function canonicalizeDemoOfficePatch<T extends { region?: string; city?: string; name?: string; address?: string }>(patch: T): T {
  return {
    ...patch,
    ...(patch.region !== undefined ? { region: toZh(DEMO_REGIONS, patch.region) } : {}),
    ...(patch.city !== undefined ? { city: toZh(DEMO_CITIES, patch.city) } : {}),
    ...(patch.name !== undefined ? { name: toZh(DEMO_OFFICE_NAMES, patch.name) } : {}),
    ...(patch.address !== undefined ? { address: toZh(DEMO_ADDRESSES, patch.address) } : {}),
  };
}

/** 示例部门名按语言显示；非示例部门原样返回。 */
export function localizeDemoDepartmentName(name: string, locale: Locale): string {
  if (!(name in DEMO_DEPARTMENT_NAMES.zhToEn) && !(name in DEMO_DEPARTMENT_NAMES.enToZh)) return name;
  return tr(DEMO_DEPARTMENT_NAMES, name, locale);
}

/** 查询时把英文示例部门名还原为库里的基准中文名。 */
export function canonicalDemoDepartmentName(name: string): string {
  return toZh(DEMO_DEPARTMENT_NAMES, name);
}

export function localizeDemoDepartment<T extends { name: string }>(dept: T, locale: Locale): T {
  const next = localizeDemoDepartmentName(dept.name, locale);
  return next === dept.name ? dept : { ...dept, name: next };
}

/** 示例员工姓名（按工号匹配示例名单；真实员工原样返回）。 */
export function localizeDemoEmployeeName(
  emp: { employeeNo?: string; employeeKey?: string; email?: string | null; name: string },
  locale: Locale,
): string {
  const key = emp.employeeKey ?? (emp.employeeNo ? accountMatchKey(emp.employeeNo) : null);
  if (!key) return emp.name;
  if (emp.email !== undefined && !isDemoEmployee({ employeeKey: key, email: emp.email })) return emp.name;
  const hit = getEmpIndex().byKey.get(key);
  if (!hit) return emp.name;
  // 若用户已把示例员工改成别的名字，则尊重改动
  if (emp.name !== hit.zh && emp.name !== hit.en) return emp.name;
  return locale === "en" ? hit.en : hit.zh;
}

export function localizeDemoEmployee<
  T extends {
    employeeNo?: string;
    employeeKey?: string;
    email?: string | null;
    name: string;
    team?: string;
    title?: string;
  },
>(emp: T, locale: Locale): T {
  const key = emp.employeeKey ?? (emp.employeeNo ? accountMatchKey(emp.employeeNo) : null);
  const hit = key ? getEmpIndex().byKey.get(key) : undefined;
  const isDemo = hit !== undefined && (emp.email === undefined || isDemoEmployee({ employeeKey: key!, email: emp.email }));
  if (!isDemo) return emp;
  const name = emp.name === hit.zh || emp.name === hit.en ? (locale === "en" ? hit.en : hit.zh) : emp.name;
  return {
    ...emp,
    name,
    ...(emp.team !== undefined ? { team: tr(DEMO_TEAMS, emp.team, locale) } : {}),
    ...(emp.title !== undefined ? { title: tr(DEMO_TITLES, emp.title, locale) } : {}),
  };
}

export function localizeDemoDecor(decor: FloorDecor, locale: Locale): FloorDecor {
  return {
    ...decor,
    elements: decor.elements.map((el) => {
      if (el.kind === "room") return { ...el, name: tr(DEMO_ROOM_NAMES, el.name, locale) };
      if (el.kind === "furniture" && el.name) return { ...el, name: tr(DEMO_FURNITURE_NAMES, el.name, locale) };
      return el;
    }),
  };
}

export function canonicalizeDemoDecor(decor: FloorDecor): FloorDecor {
  return {
    ...decor,
    elements: decor.elements.map((el) => {
      if (el.kind === "room") return { ...el, name: toZh(DEMO_ROOM_NAMES, el.name) };
      if (el.kind === "furniture" && el.name) return { ...el, name: toZh(DEMO_FURNITURE_NAMES, el.name) };
      return el;
    }),
  };
}

export function localizeDemoZoneName(name: string, locale: Locale): string {
  return tr(DEMO_ZONE_NAMES, name, locale);
}

export function localizeDemoSeatNote(note: string, locale: Locale): string {
  return tr(DEMO_SEAT_NOTES, note, locale);
}

/** 保存示例楼层布局时，将未改动的英文房间名 / 物件名 / 区域名 / 座位备注还原为基准中文。 */
export function canonicalizeDemoLayoutBody(body: LayoutSaveBody): LayoutSaveBody {
  return {
    ...body,
    ops: body.ops.map((op) => {
      if (op.type === "decor.set") return { ...op, decor: canonicalizeDemoDecor(op.decor) };
      if (op.type === "zone.upsert") return { ...op, zone: { ...op.zone, name: toZh(DEMO_ZONE_NAMES, op.zone.name) } };
      if (op.type === "seat.upsert") return { ...op, seat: { ...op.seat, note: toZh(DEMO_SEAT_NOTES, op.seat.note) } };
      return op;
    }),
  };
}

/** 导入示例办公室名单时，把未改动的英文示例部门 / 职位 / 团队 / 示例员工英文名还原为基准中文，避免产生重复部门或误报改名。 */
export function canonicalizeDemoImportRows(rows: ParsedSeatRow[]): ParsedSeatRow[] {
  const index = getEmpIndex().byKey;
  return rows.map((row) => {
    const key = row.employeeNo ? accountMatchKey(row.employeeNo) : null;
    const empNames = key ? index.get(key) : undefined;
    const name = empNames && row.name === empNames.en ? empNames.zh : row.name;
    return {
      ...row,
      name,
      ...(row.department ? { department: toZh(DEMO_DEPARTMENT_NAMES, row.department) } : {}),
      ...(row.team ? { team: toZh(DEMO_TEAMS, row.team) } : {}),
      ...(row.title ? { title: toZh(DEMO_TITLES, row.title) } : {}),
      ...(row.note ? { note: toZh(DEMO_SEAT_NOTES, row.note) } : {}),
    };
  });
}

/** 导入预览展示时，按语言本地化示例员工显示名（不改动已算好的 diff.hash）。 */
export function localizeDemoImportDiff(diff: ImportDiff, locale: Locale): ImportDiff {
  if (locale === "zh") return diff;
  return {
    ...diff,
    changes: diff.changes.map((c) => ({
      ...c,
      name: localizeDemoEmployeeName({ employeeNo: c.employeeNo, employeeKey: c.employeeKey ?? undefined, name: c.name }, locale),
      displaced: c.displaced
        ? { ...c.displaced, name: localizeDemoEmployeeName({ employeeNo: c.displaced.employeeNo, name: c.displaced.name }, locale) }
        : null,
    })),
    unassigns: diff.unassigns.map((u) => ({
      ...u,
      name: localizeDemoEmployeeName({ employeeNo: u.employeeNo, name: u.name }, locale),
    })),
  };
}

/** 搜索词如果是英文示例办公室 / 城市 / 区域的子串，返回对应的基准中文词，方便数据库模糊匹配。 */
export function demoOfficeSearchTerms(term: string): string[] {
  const q = term.trim().toLowerCase();
  if (!q) return [];
  const out = new Set<string>();
  for (const map of [DEMO_OFFICE_NAMES, DEMO_CITIES, DEMO_REGIONS]) {
    for (const [zh, en] of Object.entries(map.zhToEn)) {
      if (en.toLowerCase().includes(q) || en.replace(/\s+/g, "").toLowerCase().includes(q)) out.add(zh);
    }
  }
  return Array.from(out);
}

/** 搜索词如果命中示例员工的英文名，返回对应的 employeeKey 列表。 */
export function demoEmployeeSearchKeys(term: string, limit = 50): string[] {
  const q = term.trim().toLowerCase();
  if (q.length < 2) return [];
  const compact = q.replace(/\s+/g, "");
  const out: string[] = [];
  for (const [key, names] of getEmpIndex().byKey.entries()) {
    const enLower = names.en.toLowerCase();
    if (enLower.includes(q) || enLower.replace(/\s+/g, "").includes(compact)) {
      out.push(key);
      if (out.length >= limit) break;
    }
  }
  return out;
}
