/* i18n-exempt-file: sample dataset — office, room, department and people names are user data (stored as loaded, not translated) */
/**
 * 示例人员：虚构的部门、团队、职位、姓名（附拼音生成邮箱）。确定性伪随机，每次生成完全一致。
 */
import { DEMO_EMAIL_DOMAIN } from "./marker";

/** mulberry32：小而稳定的伪随机数发生器 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DemoDepartment {
  name: string;
  /** 部门色（取自 colors.ts 的调色板，保持与部门顺序无关的稳定配色） */
  color: string;
  teams: string[];
  titles: string[];
}

export const DEMO_DEPARTMENTS: DemoDepartment[] = [
  { name: "平台研发部", color: "#4f7cac", teams: ["基础架构组", "中间件组", "云原生组"], titles: ["软件工程师", "高级工程师", "资深工程师", "架构师"] },
  { name: "移动开发部", color: "#5b9a8b", teams: ["iOS 组", "Android 组", "跨端组"], titles: ["移动开发工程师", "高级工程师", "技术专家"] },
  { name: "数据智能部", color: "#8e6fb8", teams: ["数据平台组", "算法组", "BI 组"], titles: ["数据工程师", "算法工程师", "数据分析师", "高级算法专家"] },
  { name: "测试质量部", color: "#c08a3e", teams: ["功能测试组", "自动化组", "性能组"], titles: ["测试工程师", "测试开发工程师", "质量专家"] },
  { name: "产品设计部", color: "#b56b8a", teams: ["产品组", "交互组", "视觉组"], titles: ["产品经理", "高级产品经理", "交互设计师", "视觉设计师"] },
  { name: "市场部", color: "#4d8fa6", teams: ["品牌组", "活动组", "内容组"], titles: ["市场专员", "品牌经理", "内容运营"] },
  { name: "销售部", color: "#c4685f", teams: ["华东大区", "华南大区", "大客户组"], titles: ["销售代表", "客户经理", "高级客户经理", "销售总监"] },
  { name: "客户成功部", color: "#6f9d5b", teams: ["实施组", "技术支持组", "培训组"], titles: ["实施顾问", "技术支持工程师", "客户成功经理"] },
  { name: "人力资源部", color: "#a37b4a", teams: ["招聘组", "薪酬组", "员工关系组"], titles: ["招聘专员", "HRBP", "薪酬专员"] },
  { name: "财务部", color: "#6d7fbf", teams: ["会计组", "资金组", "税务组"], titles: ["会计", "财务分析师", "税务专员"] },
  { name: "行政部", color: "#5f8f4a", teams: ["行政组", "IT 支持组"], titles: ["行政专员", "前台", "IT 工程师"] },
  { name: "总裁办", color: "#b47a3b", teams: ["总裁办"], titles: ["总裁", "副总裁", "总裁助理", "战略经理"] },
];

export const DEPARTMENT_BY_NAME: Record<string, DemoDepartment> = Object.fromEntries(DEMO_DEPARTMENTS.map((d) => [d.name, d]));

// 姓 → 拼音
const SURNAMES: [string, string][] = [
  ["王", "wang"], ["李", "li"], ["张", "zhang"], ["刘", "liu"], ["陈", "chen"], ["杨", "yang"], ["黄", "huang"], ["赵", "zhao"],
  ["周", "zhou"], ["吴", "wu"], ["徐", "xu"], ["孙", "sun"], ["马", "ma"], ["朱", "zhu"], ["胡", "hu"], ["郭", "guo"],
  ["何", "he"], ["林", "lin"], ["罗", "luo"], ["高", "gao"], ["梁", "liang"], ["宋", "song"], ["郑", "zheng"], ["谢", "xie"],
  ["韩", "han"], ["唐", "tang"], ["冯", "feng"], ["许", "xu"], ["邓", "deng"], ["曹", "cao"], ["彭", "peng"], ["曾", "zeng"],
  ["萧", "xiao"], ["田", "tian"], ["董", "dong"], ["潘", "pan"], ["袁", "yuan"], ["蔡", "cai"], ["蒋", "jiang"], ["余", "yu"],
  ["叶", "ye"], ["程", "cheng"], ["苏", "su"], ["魏", "wei"], ["吕", "lv"], ["丁", "ding"], ["沈", "shen"], ["任", "ren"],
];

// 名用字 → 拼音
const GIVEN: [string, string][] = [
  ["伟", "wei"], ["芳", "fang"], ["娜", "na"], ["敏", "min"], ["静", "jing"], ["磊", "lei"], ["洋", "yang"], ["勇", "yong"],
  ["艳", "yan"], ["杰", "jie"], ["涛", "tao"], ["明", "ming"], ["超", "chao"], ["霞", "xia"], ["平", "ping"], ["刚", "gang"],
  ["鹏", "peng"], ["婷", "ting"], ["宇", "yu"], ["轩", "xuan"], ["欣", "xin"], ["怡", "yi"], ["浩", "hao"], ["然", "ran"],
  ["子", "zi"], ["涵", "han"], ["晨", "chen"], ["嘉", "jia"], ["琪", "qi"], ["博", "bo"], ["文", "wen"], ["思", "si"],
  ["雨", "yu"], ["佳", "jia"], ["一", "yi"], ["诺", "nuo"], ["梓", "zi"], ["睿", "rui"], ["悦", "yue"], ["航", "hang"],
  ["凯", "kai"], ["俊", "jun"], ["晓", "xiao"], ["丽", "li"], ["慧", "hui"], ["哲", "zhe"], ["彤", "tong"], ["昊", "hao"],
  ["瑶", "yao"], ["阳", "yang"], ["璐", "lu"], ["卓", "zhuo"], ["岚", "lan"], ["峰", "feng"], ["蕾", "lei"], ["楠", "nan"],
  ["清", "qing"], ["远", "yuan"], ["安", "an"], ["宁", "ning"], ["启", "qi"], ["辰", "chen"], ["书", "shu"], ["言", "yan"],
];

const SINGLE_AVOID = new Set(["子", "一", "诺", "然", "梓", "思", "嘉", "书", "言", "启", "远", "安"]);

// 海外办公室用的英文名
const EN_FIRST = ["Ethan", "Chloe", "Ryan", "Grace", "Marcus", "Priya", "Daniel", "Sophie", "Aaron", "Mei", "Jason", "Nadia", "Kevin", "Hannah", "Adrian", "Olivia", "Isaac", "Rachel", "Darren", "Fiona"];
const EN_LAST = ["Tan", "Lim", "Ng", "Wong", "Lee", "Nair", "Goh", "Chua", "Ong", "Koh", "Teo", "Pillai", "Chan", "Low", "Yeo"];

export interface DemoPerson {
  name: string;
  nameEn: string;
  /** 邮箱本地部分（不含域名） */
  handle: string;
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** 生成不重名的人员（中文名 2 或 3 字；海外办公室一半英文名）。 */
export class NameBook {
  private used = new Set<string>();
  private handles = new Set<string>();
  private rand: () => number;

  constructor(seed: number) {
    this.rand = rng(seed);
  }

  private pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.rand() * arr.length)];
  }

  private uniqueHandle(base: string): string {
    let h = base;
    let i = 2;
    while (this.handles.has(h)) h = `${base}${i++}`;
    this.handles.add(h);
    return h;
  }

  chinese(): DemoPerson {
    for (let guard = 0; guard < 1000; guard++) {
      const [s, sp] = this.pick(SURNAMES);
      const two = this.rand() < 0.62;
      const [g1, p1] = this.pick(GIVEN);
      const [g2, p2] = two ? this.pick(GIVEN) : ["", ""];
      if (two && g1 === g2) continue;
      // 这些字不适合单独作名
      if (!two && SINGLE_AVOID.has(g1)) continue;
      const name = `${s}${g1}${g2}`;
      if (this.used.has(name)) continue;
      this.used.add(name);
      return { name, nameEn: `${cap(`${p1}${p2}`)} ${cap(sp)}`, handle: this.uniqueHandle(`${sp}${p1}${p2}`) };
    }
    throw new Error("NameBook: 名字用尽");
  }

  english(): DemoPerson {
    for (let guard = 0; guard < 1000; guard++) {
      const first = this.pick(EN_FIRST);
      const last = this.pick(EN_LAST);
      const name = `${first} ${last}`;
      if (this.used.has(name)) continue;
      this.used.add(name);
      return { name, nameEn: name, handle: this.uniqueHandle(`${first}.${last}`.toLowerCase()) };
    }
    throw new Error("NameBook: 名字用尽");
  }

  float(): number {
    return this.rand();
  }

  choose<T>(arr: readonly T[]): T {
    return this.pick(arr);
  }
}

export function demoEmail(handle: string): string {
  return `${handle}@${DEMO_EMAIL_DOMAIN}`;
}
