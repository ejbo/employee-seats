/**
 * 演示模式（DEMO_MODE=true）：公开展示用的实例，访客免登录。纯函数（不读 env、不连库），单测覆盖。
 *
 * - 访客共用一个账号（provider "demo" / subject "guest"，见 providers/demo.ts），全局角色 ADMIN，
 *   但门禁按下面的规则收窄（guards.ts 的 getActor / loadOfficeCapabilities / gateApi）：
 *     · 示例办公室（带示例标记、不是谁建的）：可分配座位、编辑布局、导入、加楼层；不能改名 / 删除，
 *       示例楼层不能改名 / 删除；
 *     · 访客自己建的办公室：完全可管理（含删除）；
 *     · 其他账号建的办公室：只读；
 *     · 账号 / 角色 / 办公室授权管理、服务器的 AI 设置、MCP、示例数据加载 / 移除：一律拒绝（403 demo_forbidden）；
 *     · AI（DEMO_AI）：off（默认）= 公开演示不运行 AI，访客的每个 AI 请求（助手、识别、连接检查）在服务端拒绝
 *       （403 demo_ai_off），访客带来的 key 一概不读；byok = 只能用访客自己的 key（存在访客浏览器里，每次请求随头带来，
 *       见 src/lib/llm/byok.ts），从不使用服务器配置的模型；只接受预设服务商的官方地址；按 IP 每小时限次，
 *       全站同时进行的访客 AI 调用另有上限（DEMO_AI_MAX_CONCURRENT，满了 429 ai_busy）；
 *     · 变更记录只看得到访客自己的操作。
 * - 计算保护：访客的 API 请求按 IP 限速（读、写各一个令牌桶），上传 / 导入有更小的上限，
 *   访客新建的办公室 / 自定义物件 / 每个办公室的楼层 / 每层座位有数量上限。
 * - 每晚 `pnpm demo:reset`（reset.ts）删掉访客建的数据并把示例办公室恢复原样。
 */
import { isDemoOfficeDescription } from "./marker";
import { DEMO_OFFICES } from "./offices";
import { DEMO_DEPARTMENTS } from "./people";
import { buildDemoDataset } from "./index";
import { ROLE_RANK, type OfficeCapabilities } from "../permissions";

/** 访客账号的身份（`User.provider` / `User.subject`）。 */
export const GUEST_PROVIDER = "demo";
export const GUEST_SUBJECT = "guest";
// i18n-exempt: the guest account's stored User.name; the app shows shell.user.guest instead
export const GUEST_NAME = "访客";
/** 免密进入演示的 Auth.js provider id（callback 路径段）。 */
export const DEMO_LOGIN_PROVIDER_ID = "demo";

/** 每个办公室最多几个楼层、每层最多几个座位（访客；示例数据远低于此）。 */
export const DEMO_MAX_FLOORS_PER_OFFICE = 12;
export const DEMO_MAX_SEATS_PER_FLOOR = 2000;
/** 访客自带 key 调用 AI 的缺省限次（每个 IP 每小时）。 */
export const DEMO_AI_CALLS_PER_HOUR = 30;
/** 访客自带 key 的 AI 调用：全站同时进行的缺省上限。 */
export const DEMO_AI_MAX_CONCURRENT = 2;

/** 演示里的 AI：off = 不运行（默认）；byok = 访客自带 key。 */
export type DemoAiMode = "off" | "byok";
/** 被拒绝的请求体上限 = 上传上限 + 这点余量（multipart 边界、JSON 外壳）。 */
const BODY_SLACK_BYTES = 1024 * 1024;

export interface DemoEnvInput {
  DEMO_MODE: boolean;
  DEMO_WRITES_PER_MINUTE: number;
  DEMO_READS_PER_MINUTE: number;
  DEMO_MAX_UPLOAD_MB: number;
  DEMO_MAX_IMPORT_ROWS: number;
  DEMO_MAX_OFFICES: number;
  DEMO_MAX_OBJECTS: number;
  /** 演示里的 AI（缺省 off） */
  DEMO_AI?: string;
  /** 访客自带 key 的 AI 调用：每个 IP 每小时（缺省 30） */
  DEMO_AI_CALLS_PER_HOUR?: number;
  /** 访客自带 key 的 AI 调用：全站同时进行的上限（缺省 2） */
  DEMO_AI_MAX_CONCURRENT?: number;
  MAX_UPLOAD_MB: number;
  MAX_IMPORT_ROWS: number;
}

export interface DemoSettings {
  writesPerMinute: number;
  readsPerMinute: number;
  /** 演示模式下所有人的上传上限（取 MAX_UPLOAD_MB 与 DEMO_MAX_UPLOAD_MB 的较小值）。 */
  maxUploadMb: number;
  maxImportRows: number;
  /** 访客新建的办公室 / 自定义物件上限。 */
  maxOffices: number;
  maxObjects: number;
  maxFloorsPerOffice: number;
  maxSeatsPerFloor: number;
  /** 访客请求体上限（字节）。 */
  maxBodyBytes: number;
  /** 访客的 AI：off = 不运行，byok = 访客自带 key。 */
  ai: DemoAiMode;
  /** 访客自带 key 的 AI 调用：每个 IP 每小时。 */
  aiCallsPerHour: number;
  /** 访客自带 key 的 AI 调用：全站同时进行的上限。 */
  aiMaxConcurrent: number;
}

export function resolveDemoSettings(e: DemoEnvInput): DemoSettings | null {
  if (!e.DEMO_MODE) return null;
  const maxUploadMb = Math.min(e.MAX_UPLOAD_MB, e.DEMO_MAX_UPLOAD_MB);
  return {
    writesPerMinute: e.DEMO_WRITES_PER_MINUTE,
    readsPerMinute: e.DEMO_READS_PER_MINUTE,
    maxUploadMb,
    maxImportRows: Math.min(e.MAX_IMPORT_ROWS, e.DEMO_MAX_IMPORT_ROWS),
    maxOffices: e.DEMO_MAX_OFFICES,
    maxObjects: e.DEMO_MAX_OBJECTS,
    maxFloorsPerOffice: DEMO_MAX_FLOORS_PER_OFFICE,
    maxSeatsPerFloor: DEMO_MAX_SEATS_PER_FLOOR,
    maxBodyBytes: maxUploadMb * 1024 * 1024 + BODY_SLACK_BYTES,
    // 只有明确写 byok 才开：写错 / 不写都按 off（不运行 AI）
    ai: e.DEMO_AI?.trim().toLowerCase() === "byok" ? "byok" : "off",
    aiCallsPerHour: e.DEMO_AI_CALLS_PER_HOUR ?? DEMO_AI_CALLS_PER_HOUR,
    aiMaxConcurrent: e.DEMO_AI_MAX_CONCURRENT ?? DEMO_AI_MAX_CONCURRENT,
  };
}

/** 生效的上传 / 导入上限：演示模式下取更小的那组。 */
export function effectiveFileLimits(e: Pick<DemoEnvInput, "MAX_UPLOAD_MB" | "MAX_IMPORT_ROWS">, demo: DemoSettings | null) {
  return {
    maxUploadMb: demo ? demo.maxUploadMb : e.MAX_UPLOAD_MB,
    maxImportRows: demo ? demo.maxImportRows : e.MAX_IMPORT_ROWS,
  };
}

export function isGuestAccount(row: { provider: string; subject: string }): boolean {
  return row.provider === GUEST_PROVIDER && row.subject === GUEST_SUBJECT;
}

/**
 * 访客对某个办公室的权限：
 *   own    —— 访客账号建的：全部可管理；
 *   sample —— 示例办公室（带示例标记且不是任何账号建的，即种子 / 「加载示例办公室」写入的）：可编辑，不可改名删除；
 *   read   —— 其他账号建的：只读。
 */
export type GuestOfficeAccess = "own" | "sample" | "read";

export function guestOfficeAccess(office: { createdById: string | null; description: string }, guestId: string): GuestOfficeAccess {
  if (office.createdById && office.createdById === guestId) return "own";
  if (!office.createdById && isDemoOfficeDescription(office.description)) return "sample";
  return "read";
}

export function guestOfficeCapabilities(access: GuestOfficeAccess): OfficeCapabilities {
  const edit = access !== "read";
  return {
    rank: edit ? ROLE_RANK.MANAGER : ROLE_RANK.USER,
    canAssign: edit,
    canEditLayout: edit,
    canGrantEditor: false,
    canManageOffice: access === "own",
  };
}

/** 示例办公室里属于示例数据集的楼层（按办公室的区域 / 城市 / 名称找到数据集里的那一份）。 */
export function sampleFloorNames(office: { region: string; city: string; name: string }): Set<string> {
  const spec = DEMO_OFFICES.find((o) => o.region === office.region && o.city === office.city && o.name === office.name);
  return new Set(spec ? spec.floors.map((f) => f.name) : []);
}

/**
 * 访客能否删除 / 改名这个楼层：访客自己的办公室里都可以；示例办公室里只限访客加的楼层
 * （不在示例数据集里的）；其他办公室不行。
 */
export function guestMayManageFloor(
  access: GuestOfficeAccess,
  office: { region: string; city: string; name: string },
  floorName: string,
): boolean {
  if (access === "own") return true;
  if (access === "sample") return !sampleFloorNames(office).has(floorName);
  return false;
}

const SAMPLE_DEPARTMENTS = new Set(DEMO_DEPARTMENTS.map((d) => d.name));

/** 示例部门（访客不能改名 / 改色 / 删除，否则示例楼层的配色会被改掉）。 */
export function isSampleDepartment(name: string): boolean {
  return SAMPLE_DEPARTMENTS.has(name);
}

let sampleKeys: Set<string> | null = null;

/** 示例名单里的工号键（访客不能把示例员工改成别的工号；每晚重置按它认回示例员工）。 */
export function isSampleEmployeeKey(employeeKey: string): boolean {
  sampleKeys ??= new Set(buildDemoDataset().employees.map((e) => e.employeeKey));
  return sampleKeys.has(employeeKey);
}

/** 请求体是否超过访客上限（没有 content-length 时放行，由各路由自己的上限兜底）。 */
export function bodyTooLarge(contentLength: string | null | undefined, maxBytes: number): boolean {
  if (!contentLength) return false;
  const n = Number(contentLength);
  return Number.isFinite(n) && n > maxBytes;
}
