/* i18n-exempt-file: sample dataset — office, room, department and people names are user data (stored as loaded, not translated) */
import type { DemoFloor } from "../plan";
import { hq1F, hq2F, hq3F } from "./hq";
import { rd5F, rd6F } from "./rd";
import { sales12F, sg15F } from "./small";

export interface DemoOfficeSpec {
  key: string;
  /** 区域（华东 / 华南 / 海外 …）→ Office.region */
  region: string;
  city: string;
  name: string;
  address: string;
  floors: DemoFloor[];
  /** 海外办公室：一半员工用英文名 */
  overseas?: boolean;
}

export const DEMO_OFFICES: DemoOfficeSpec[] = [
  {
    key: "hq",
    region: "华东",
    city: "上海",
    name: "总部大厦",
    address: "上海市浦东新区银杏路 188 号",
    floors: [hq1F(), hq2F(), hq3F()],
  },
  {
    key: "rd",
    region: "华东",
    city: "杭州",
    name: "研发中心",
    address: "杭州市余杭区青檀路 66 号 B 座",
    floors: [rd5F(), rd6F()],
  },
  {
    key: "sz",
    region: "华南",
    city: "深圳",
    name: "销售中心",
    address: "深圳市南山区海樱路 21 号 12F",
    floors: [sales12F()],
  },
  {
    key: "sg",
    region: "海外",
    city: "新加坡",
    name: "新加坡办公室",
    address: "18 Harbourfront Lane, #15-02, Singapore",
    floors: [sg15F()],
    overseas: true,
  },
];
