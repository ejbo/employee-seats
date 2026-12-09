/**
 * 示例数据集（纯数据、确定性）：几个虚构办公室的楼层布局 + 部门 + 员工 + 落座关系。
 * 种子脚本（scripts/seed.ts）与「加载示例办公室」接口共用；写库见 ./writer.ts，标记见 ./marker.ts。
 */
import { accountMatchKey } from "../employee-key";
import { DEMO_OFFICES, type DemoOfficeSpec } from "./offices";
import { DEMO_DEPARTMENTS, DEPARTMENT_BY_NAME, NameBook, demoEmail, type DemoDepartment } from "./people";
import { DEMO_EMPLOYEE_NO_PREFIX } from "./marker";

export { DEMO_OFFICES, DEMO_DEPARTMENTS };
export type { DemoOfficeSpec, DemoDepartment };

export interface DemoEmployee {
  employeeNo: string;
  employeeKey: string;
  name: string;
  nameEn: string;
  department: string;
  team: string;
  title: string;
  email: string;
}

export interface DemoDataset {
  departments: DemoDepartment[];
  offices: DemoOfficeSpec[];
  employees: DemoEmployee[];
  /** 座位 id（楼层内的计划 id）→ 工号 */
  assignments: Map<string, string>;
}

/** 已落座比例（按「可用」座位计） */
const OCCUPANCY = 0.83;
/** 额外的未落座员工（让「分配」有人可分） */
const UNSEATED = 14;

let cached: DemoDataset | null = null;

export function buildDemoDataset(): DemoDataset {
  if (cached) return cached;
  const book = new NameBook(20261201);
  const employees: DemoEmployee[] = [];
  const assignments = new Map<string, string>();
  let serial = 0;

  const hire = (department: string, overseas: boolean, title?: string): DemoEmployee => {
    const dept = DEPARTMENT_BY_NAME[department];
    if (!dept) throw new Error(`unknown sample department ${department}`);
    const person = overseas && book.float() < 0.55 ? book.english() : book.chinese();
    const employeeNo = `${DEMO_EMPLOYEE_NO_PREFIX}${String(1 + serial++).padStart(5, "0")}`;
    const e: DemoEmployee = {
      employeeNo,
      employeeKey: accountMatchKey(employeeNo)!,
      name: person.name,
      nameEn: person.nameEn,
      department,
      team: book.choose(dept.teams),
      title: title ?? book.choose(dept.titles),
      email: demoEmail(person.handle),
    };
    employees.push(e);
    return e;
  };

  for (const office of DEMO_OFFICES) {
    for (const floor of office.floors) {
      const zoneDept = new Map(floor.zones.map((z) => [z.id, z.department]));
      for (const seat of floor.seats) {
        if (seat.status !== "ACTIVE") continue;
        const dept = (seat.zoneId && zoneDept.get(seat.zoneId)) || seat.dept;
        if (!dept) continue;
        // 指定职位的座位（经理室 / 前台）总是有人
        if (!seat.title && book.float() > OCCUPANCY) continue;
        assignments.set(seat.id, hire(dept, Boolean(office.overseas), seat.title).employeeNo);
      }
    }
  }
  // i18n-exempt: sample department names (user data)
  const pool = ["平台研发部", "移动开发部", "数据智能部", "产品设计部", "销售部", "客户成功部", "市场部"];
  for (let i = 0; i < UNSEATED; i++) hire(pool[i % pool.length], false);

  cached = { departments: DEMO_DEPARTMENTS, offices: DEMO_OFFICES, employees, assignments };
  return cached;
}
