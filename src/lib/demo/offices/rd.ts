/* i18n-exempt-file: sample dataset — office, room, department and people names are user data (stored as loaded, not translated) */
/**
 * 杭州 · 研发中心：L 形楼体（主楼 40 × 18 m + 西南侧翼 16 × 12 m），核心筒在东北角。
 *   5F 平台 / 数据 / 测试 · 6F 移动 / 测试 / 客户成功（竖排工位组）
 */
import { FloorPlan, poly, rect, type DemoFloor, type PlanSeat } from "../plan";
import { cafeIsland, cornerPlant, execOffice, gamesCorner, loungeSet, meetingRoom, onWall, pantry, phoneRoom, roundTable, storageRoom, tableWithChairs, towerCore, type Box } from "../furnish";

const BW = 4000;
const BH = 3000;
const CORE_X = 3200;

function shell(f: FloorPlan) {
  f.exterior(poly(0, 0, [4000, 1800, -2400, 1200, -1600]));
  const { hall } = towerCore(f, CORE_X, 0);
  f.entryRoomId = hall.id;
  const office = f.room("研发办公区", "office", poly(0, 600, [3200, 650, 800, 550, -2400, 600, -1600]));
  f.door(office, [CORE_X + 400, 1250], { w: 160 });
  // 电梯厅出来的休息角
  loungeSet(f, 3600, 1610, "n");
  f.item("plant", 3260, 1740);
  f.item("plant", 3940, 1740);
  return office;
}

export function rd5F(): DemoFloor {
  const f = new FloorPlan("rd-5f", "5F", BW, BH);
  shell(f);

  meetingRoom(f, "西湖厅", { x: 0, y: 0, w: 800, h: 600 }, { wall: "s", at: 690 }, 8, { plants: ["nw"], credenza: true });
  meetingRoom(f, "钱塘厅", { x: 800, y: 0, w: 600, h: 600 }, { wall: "s", at: 490 }, 6, { credenza: true });
  phoneRoom(f, "电话间 1", { x: 1400, y: 0, w: 250, h: 600 }, { wall: "s", at: 125 });
  phoneRoom(f, "电话间 2", { x: 1650, y: 0, w: 250, h: 600 }, { wall: "s", at: 125 });
  meetingRoom(f, "讨论室", { x: 1900, y: 0, w: 500, h: 600 }, { wall: "s", at: 110 }, 4);
  const lead = execOffice(f, "技术总监室", { x: 2400, y: 0, w: 400, h: 600 }, { wall: "s", at: 110 }, { deskFaces: "s", bookshelf: "n" });
  lead.seat.dept = "数据智能部";
  lead.seat.title = "技术总监";
  storageRoom(f, "储物间", { x: 2800, y: 0, w: 400, h: 600 }, { wall: "s", at: 200 });

  pantry(f, "茶水间", { x: 0, y: 2400, w: 1000, h: 600 }, { wall: "n", at: 860 }, "s", [], { plants: ["nw"] });
  cafeIsland(f, 380, 2660, "n");
  roundTable(f, 760, 2670, ["n", "s", "e", "w"], { centerpiece: "fruit-bowl", pendant: true });
  // 活动室：乒乓球 + 桌上足球 + 懒人沙发
  const restBox: Box = { x: 1000, y: 2400, w: 600, h: 600 };
  const rest = f.room("活动室", "other", rect(restBox.x, restBox.y, restBox.w, restBox.h), { floorStyle: "wood" });
  f.door(rest, [1300, 2400], { w: 120 });
  gamesCorner(f, { x: 1300, y: 2720 }, { x: 1450, y: 2475 }, [
    { x: 1090, y: 2480, face: "s" },
    { x: 1090, y: 2885, face: "n" },
  ]);

  const platform = [140, 720].flatMap((x) => [820, 1300].flatMap((y) => f.pod(x, y, { n: 4 })));
  const data = [1760, 2340].flatMap((x) => [820, 1300].flatMap((y) => f.pod(x, y, { n: 4 })));
  const qa = [160, 860].flatMap((x) => f.pod(x, 2030, { n: 4, style: "bench" }));
  f.zoneAround("平台研发部", "平台研发部", platform);
  f.zoneAround("数据智能部", "数据智能部", data);
  f.zoneAround("测试质量部", "测试质量部", qa);
  f.number(platform, "A");
  f.number(data, "B");
  f.number(qa, "C");
  lead.seat.code = "B33";
  f.mark("A16", "RESERVED", "新员工预留");
  f.mark("C08", "RESERVED", "外包驻场");
  f.mark("B32", "DISABLED", "桌腿松动待修");

  // 公共设施：西南角打印 + 电话亭，东侧协作区，工位组之间的花槽
  f.item("phone-booth", 2960, 780);
  f.item("phone-booth", 3100, 920);
  for (const y of [880, 1360]) {
    f.item("planter-box", 670, y, { rotation: 90 });
    f.item("planter-box", 2290, y, { rotation: 90 });
  }
  tableWithChairs(f, 3010, 1460, { tables: ["meeting-table-6"], horizontal: true, ends: false });
  f.item("whiteboard", 3010, 1300, { face: "s" });
  f.item("printer", 1350, 1740, { face: "n" });
  f.item("bookshelf", 1350, 700, { face: "s" });
  f.item("plant-tree", 1480, 1735, { w: 60, h: 60 });
  f.item("water-dispenser", 3160, 1740, { face: "n" });
  return f.build();
}

export function rd6F(): DemoFloor {
  const f = new FloorPlan("rd-6f", "6F", BW, BH);
  shell(f);

  const labBox: Box = { x: 0, y: 0, w: 1000, h: 600 };
  const lab = f.room("移动测试实验室", "other", rect(labBox.x, labBox.y, labBox.w, labBox.h), { floorStyle: "plain" });
  f.door(lab, [880, 600], { w: 120 });
  for (const t of [0.05, 0.2, 0.35, 0.5]) onWall(f, labBox, "n", t, "cabinet", { w: 80, h: 50, name: "测试机柜" });
  tableWithChairs(f, 400, 360, { tables: ["meeting-table-6"], horizontal: true, ends: false, laptops: 1 });
  onWall(f, labBox, "w", 0.5, "whiteboard");
  // 共享长桌：两侧各两人，中间是隔屏
  f.item("bench-desk", 800, 250);
  for (const dx of [-60, 60]) {
    f.item("chair", 800 + dx, 250 - 98, { face: "s" });
    f.item("chair", 800 + dx, 250 + 98, { face: "n" });
    f.item(dx < 0 ? "dual-monitor" : "monitor", 800 + dx, 250 - 18, { face: "n" });
    f.item(dx < 0 ? "monitor" : "dual-monitor", 800 + dx, 250 + 18, { face: "s" });
  }
  meetingRoom(f, "天目厅", { x: 1000, y: 0, w: 600, h: 600 }, { wall: "s", at: 490 }, 6, { credenza: true });
  meetingRoom(f, "莫干厅", { x: 1600, y: 0, w: 500, h: 600 }, { wall: "s", at: 390 }, 4);
  phoneRoom(f, "电话间 1", { x: 2100, y: 0, w: 250, h: 600 }, { wall: "s", at: 125 });
  phoneRoom(f, "电话间 2", { x: 2350, y: 0, w: 250, h: 600 }, { wall: "s", at: 125 });
  const printBox: Box = { x: 2600, y: 0, w: 600, h: 600 };
  storageRoom(f, "文印室", printBox, { wall: "s", at: 300 });
  onWall(f, printBox, "w", 0.4, "printer");
  onWall(f, printBox, "e", 0.4, "printer");

  pantry(f, "茶水间", { x: 0, y: 2400, w: 1000, h: 600 }, { wall: "n", at: 860 }, "s", [
    [220, 230],
    [560, 230],
  ], { plants: ["nw"] });
  const lockerBox: Box = { x: 1000, y: 2400, w: 600, h: 600 };
  const lockers = f.room("储物柜间", "storage", rect(lockerBox.x, lockerBox.y, lockerBox.w, lockerBox.h));
  f.door(lockers, [1300, 2400], { w: 120 });
  for (let i = 0; i < 4; i++) onWall(f, lockerBox, "s", i / 3, "locker-bank");
  f.item("ottoman", 1240, 2700);
  f.item("ottoman", 1360, 2700);
  f.item("coat-rack", 1530, 2470);

  // 竖排工位组：桌子沿 y 排、人朝东西
  const cols = [160, 520, 880, 1800, 2160];
  const pods = cols.map((x) => [780, 1260].flatMap((y) => f.pod(x, y, { n: 3, dir: "v" })));
  const mobile: PlanSeat[] = pods.slice(0, 3).flat();
  const qa: PlanSeat[] = pods.slice(3).flat();
  const support = [160, 860].flatMap((x) => f.pod(x, 2030, { n: 3, style: "bench" }));
  f.zoneAround("移动开发部", "移动开发部", mobile);
  f.zoneAround("测试质量部", "测试质量部", qa);
  f.zoneAround("客户成功部", "客户成功部", support);
  f.number(mobile, "A");
  f.number(qa, "B");
  f.number(support, "C");
  f.mark("A07", "RESERVED", "新员工预留");
  f.mark("C12", "DISABLED", "电源故障");

  // 协作区
  roundTable(f, 2560, 900);
  roundTable(f, 2960, 900);
  tableWithChairs(f, 2760, 1420, { tables: ["meeting-table-8"], horizontal: true, ends: true });
  f.item("whiteboard", 2760, 1220, { face: "s" });
  f.item("bookshelf", 1450, 700, { face: "s" });
  roundTable(f, 1450, 1050);
  f.item("bookshelf", 1360, 1740, { face: "n" });
  f.item("plant-palm", 1540, 1735, { w: 60, h: 60 });
  f.item("plant", 60, 1740);
  for (const x of [400, 760, 1980]) f.item("snake-plant", x, 1200);
  cornerPlant(f, { x: 0, y: 600, w: 3200, h: 1200 }, "nw");
  return f.build();
}
