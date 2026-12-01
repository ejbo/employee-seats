/**
 * 上海 · 总部大厦：44 × 28 m 的塔楼标准层，核心筒（电梯 / 楼梯 / 卫生间）靠北居中。
 *   1F 大堂与会议中心 · 2F 研发 · 3F 管理与职能
 */
import { FloorPlan, rect, type DemoFloor } from "../plan";
import { cornerPlant, execOffice, loungeSet, meetingRoom, onWall, pantry, roundTable, storageRoom, tableWithChairs, towerCore, trainingRoom, type Box } from "../furnish";

const BW = 4400;
const BH = 2800;
const CORE_X = 1900;

/** 开放办公区：南北两条房间带之间的大房间，北侧给核心筒留出缺口。 */
function openOffice(f: FloorPlan, name: string, top: number, bottom: number) {
  const room = f.room(name, "office", [
    [0, top],
    [CORE_X, top],
    [CORE_X, 1250],
    [CORE_X + 800, 1250],
    [CORE_X + 800, top],
    [BW, top],
    [BW, bottom],
    [0, bottom],
  ]);
  // 电梯厅 → 办公区的双开门
  f.door(room, [CORE_X + 400, 1250], { w: 160 });
  return room;
}

export function hq2F(): DemoFloor {
  const f = new FloorPlan("hq-2f", "2F", BW, BH);
  f.exterior(rect(0, 0, BW, BH));
  const { hall } = towerCore(f, CORE_X, 0);
  f.entryRoomId = hall.id;
  openOffice(f, "研发开放办公区", 600, 2200);

  // 北侧房间带
  meetingRoom(f, "泰山会议室", { x: 0, y: 0, w: 1000, h: 600 }, { wall: "s", at: 850 }, 12, { plants: ["nw"] });
  meetingRoom(f, "华山会议室", { x: 1000, y: 0, w: 600, h: 600 }, { wall: "s", at: 480 }, 6);
  const print = storageRoom(f, "文印室", { x: 1600, y: 0, w: 300, h: 600 }, { wall: "s", at: 150 });
  void print;
  onWall(f, { x: 1600, y: 0, w: 300, h: 600 }, "w", 0.55, "printer");
  meetingRoom(f, "黄山会议室", { x: 2700, y: 0, w: 800, h: 600 }, { wall: "s", at: 110 }, 8);
  meetingRoom(f, "庐山会议室", { x: 3500, y: 0, w: 500, h: 600 }, { wall: "s", at: 110 }, 4, { plants: ["ne"] });
  const exec = execOffice(f, "研发总监室", { x: 4000, y: 0, w: 400, h: 600 }, { wall: "s", at: 110 }, { deskFaces: "s", bookshelf: "n" });

  // 南侧房间带
  pantry(f, "茶水间", { x: 0, y: 2200, w: 1300, h: 600 }, { wall: "n", at: 1150 }, "s", [
    [220, 230],
    [560, 230],
    [900, 230],
  ], { plants: ["nw"] });
  storageRoom(f, "储物间", { x: 1300, y: 2200, w: 600, h: 600 }, { wall: "n", at: 300 });
  const lounge = f.room("休息区", "other", rect(1900, 2200, 800, 600), { floorStyle: "wood" });
  f.door(lounge, [2300, 2200], { w: 160 });
  loungeSet(f, 2300, 2560, "n");
  cornerPlant(f, { x: 1900, y: 2200, w: 800, h: 600 }, "se");
  cornerPlant(f, { x: 1900, y: 2200, w: 800, h: 600 }, "sw");
  meetingRoom(f, "衡山会议室", { x: 2700, y: 2200, w: 700, h: 600 }, { wall: "n", at: 110 }, 6);
  const lab = f.room("设备实验室", "other", rect(3400, 2200, 1000, 600), { floorStyle: "plain" });
  f.door(lab, [3510, 2200], { w: 120 });
  const labBox: Box = { x: 3400, y: 2200, w: 1000, h: 600 };
  for (let i = 0; i < 6; i++) onWall(f, labBox, "s", 0.25 + i * 0.15, "cabinet", { w: 60, h: 100, name: "机柜" });
  onWall(f, labBox, "e", 0.5, "whiteboard");
  tableWithChairs(f, 3760, 2420, { tables: ["meeting-table-6"], horizontal: true, ends: false });

  // 开放办公区：西侧平台研发（2×4 工位组），东侧移动开发（长条工位）+ 数据智能（L 形桌），中部测试
  const platform = [160, 800].flatMap((x) => [820, 1240, 1660].flatMap((y) => f.pod(x, y, { n: 4 })));
  const mobile = [2860, 3620].flatMap((x) => [820, 1240].flatMap((y) => f.pod(x, y, { n: 4, style: "bench" })));
  const data = [2860, 3620].flatMap((x) => f.pod(x, 1660, { n: 3, style: "desk-l" }));
  const qa = f.pod(2120, 1660, { n: 3 });
  f.zoneAround("平台研发部", "平台研发部", platform);
  f.zoneAround("移动开发部", "移动开发部", mobile);
  f.zoneAround("数据智能部", "数据智能部", data);
  f.zoneAround("测试质量部", "测试质量部", qa);
  f.number(platform, "A");
  f.number(mobile, "B");
  f.number(data, "C");
  f.number(qa, "D");
  exec.seat.code = "E01";
  exec.seat.dept = "平台研发部";
  exec.seat.title = "研发总监";
  f.mark("A08", "RESERVED", "新员工预留");
  f.mark("B16", "DISABLED", "显示器报修");

  // 公共设施
  f.item("phone-booth", 1500, 735);
  f.item("phone-booth", 1700, 735);
  f.item("printer", 2620, 1340);
  f.item("plant", 1950, 1320);
  f.item("plant", 1280 + 120, 2140);
  f.item("water-dispenser", 4360, 1450, { face: "w" });
  roundTable(f, 2300, 2010, ["n", "e", "w"]);
  return f.build();
}

export function hq1F(): DemoFloor {
  const f = new FloorPlan("hq-1f", "1F", BW, BH);
  f.exterior(rect(0, 0, BW, BH));
  towerCore(f, CORE_X, 0);

  // 大堂：南侧主入口，北侧通电梯厅
  const lobbyBox: Box = { x: 1400, y: 1250, w: 1800, h: 1550 };
  const lobby = f.room("大堂", "reception", rect(lobbyBox.x, lobbyBox.y, lobbyBox.w, lobbyBox.h), { floorStyle: "wood" });
  f.entryRoomId = lobby.id;
  f.door(lobby, [2300, 2800], { w: 200 });
  f.door(lobby, [2300, 1250], { w: 160 });
  f.door(lobby, [3200, 1500], { w: 160 });
  f.item("reception-counter", 2850, 1800, { w: 300, h: 80, face: "s", name: "前台" });
  const reception = f.seat(2850, 1690, "s");
  reception.code = "R01";
  reception.dept = "行政部";
  reception.title = "前台";
  onWall(f, lobbyBox, "n", 0.8, "tv-screen", { w: 200 });
  loungeSet(f, 1850, 2150, "e");
  cornerPlant(f, lobbyBox, "nw");
  cornerPlant(f, lobbyBox, "sw");
  cornerPlant(f, lobbyBox, "se");
  f.item("water-dispenser", 3160, 2300, { face: "w" });
  // 访客洽谈角 + 入口两侧绿植
  roundTable(f, 2850, 2350, ["w", "e"]);
  f.item("plant", 2120, 2740);
  f.item("plant", 2480, 2740);

  // 西侧：咖啡吧 + 培训室
  pantry(f, "咖啡吧", { x: 0, y: 0, w: 1900, h: 1250 }, { wall: "s", at: 1650, w: 160 }, "n", [
    [400, 500],
    [800, 500],
    [1200, 500],
    [400, 920],
    [800, 920],
    [1200, 920],
  ], { sofaWall: "w", plants: ["ne"] });
  // 咖啡吧靠核心筒一侧：两张高脚桌 + 吧台凳
  for (const y of [420, 760]) {
    f.item("bar-table", 1846, y, { face: "w" });
    for (const dy of [-30, 30]) f.item("stool", 1786, y + dy);
  }
  const training = trainingRoom(f, "培训室", { x: 0, y: 1250, w: 1400, h: 1550 }, { wall: "e", at: 200 }, "w", 5, 6);
  f.door(training, [1400, 2650], { w: 90 });
  cornerPlant(f, { x: 0, y: 1250, w: 1400, h: 1550 }, "se");

  // 东侧：走廊 + 会议中心 + 行政人事
  f.room("会议走廊", "corridor", rect(3200, 0, 200, 2800), { floorStyle: "tile" });
  const nursing = f.room("母婴室", "other", rect(2700, 0, 500, 500), { floorStyle: "carpet" });
  f.door(nursing, [3200, 380], { w: 90 });
  f.item("armchair", 2800, 120, { face: "s" });
  f.item("coffee-table", 2950, 120, { w: 60, h: 60 });
  cornerPlant(f, { x: 2700, y: 0, w: 500, h: 500 }, "sw");
  storageRoom(f, "储物间", { x: 2700, y: 500, w: 500, h: 750 }, { wall: "e", at: 600 });
  meetingRoom(f, "长江厅", { x: 3400, y: 0, w: 1000, h: 900 }, { wall: "w", at: 780 }, 12, { plants: ["ne"] });
  meetingRoom(f, "黄河厅", { x: 3400, y: 900, w: 1000, h: 700 }, { wall: "w", at: 580 }, 8);
  const adminBox: Box = { x: 3400, y: 1600, w: 1000, h: 1200 };
  const admin = f.room("行政人事办公室", "office", rect(adminBox.x, adminBox.y, adminBox.w, adminBox.h));
  f.door(admin, [3400, 1720], { w: 90 });
  const adminDesks = f.pod(3560, 1820, { n: 3 });
  const hrDesks = f.pod(3560, 2420, { n: 3 });
  const leads = [f.seat(4280, 2000, "e", { style: "desk-l" }), f.seat(4280, 2400, "e", { style: "desk-l-left" })];
  leads[0].dept = "行政部";
  leads[0].title = "行政经理";
  leads[1].dept = "人力资源部";
  leads[1].title = "HRBP";
  f.zoneAround("行政部", "行政部", adminDesks);
  f.zoneAround("人力资源部", "人力资源部", hrDesks);
  f.number([...adminDesks, ...hrDesks, ...leads], "A");
  onWall(f, adminBox, "s", 0.12, "printer");
  onWall(f, adminBox, "s", 0.3, "cabinet");
  cornerPlant(f, adminBox, "ne");
  f.mark("A05", "RESERVED", "访客工位");
  return f.build();
}

export function hq3F(): DemoFloor {
  const f = new FloorPlan("hq-3f", "3F", BW, BH);
  f.exterior(rect(0, 0, BW, BH));
  const { hall } = towerCore(f, CORE_X, 0);
  f.entryRoomId = hall.id;
  openOffice(f, "开放办公区", 600, 2200);

  // 北侧：总裁室 / 副总裁室 / 董事会议室 / 档案室
  const ceoBox: Box = { x: 0, y: 0, w: 800, h: 600 };
  const ceo = execOffice(f, "总裁室", ceoBox, { wall: "s", at: 680 }, { deskFaces: "s", bookshelf: "n" });
  onWall(f, ceoBox, "w", 0.55, "sofa-2");
  f.item("coffee-table", 175, 350, { rotation: 90 });
  cornerPlant(f, ceoBox, "nw");
  const vp1 = execOffice(f, "副总裁室", { x: 800, y: 0, w: 550, h: 600 }, { wall: "s", at: 450 }, { deskFaces: "s", bookshelf: "n" });
  const vp2 = execOffice(f, "副总裁室", { x: 1350, y: 0, w: 550, h: 600 }, { wall: "s", at: 450 }, { deskFaces: "s", bookshelf: "n" });
  ceo.seat.title = "总裁";
  vp1.seat.title = "副总裁";
  vp2.seat.title = "副总裁";
  for (const s of [ceo.seat, vp1.seat, vp2.seat]) s.dept = "总裁办";
  meetingRoom(f, "董事会议室", { x: 2700, y: 0, w: 1300, h: 600 }, { wall: "s", at: 110 }, 16, { floorStyle: "carpet", plants: ["ne"] });
  storageRoom(f, "档案室", { x: 4000, y: 0, w: 400, h: 600 }, { wall: "s", at: 200 });

  // 南侧：茶水间 / 会议室 / 图书角 / 打印间
  pantry(f, "茶水间", { x: 0, y: 2200, w: 1200, h: 600 }, { wall: "n", at: 1060 }, "s", [
    [220, 230],
    [560, 230],
  ], { plants: ["nw"] });
  meetingRoom(f, "峨眉会议室", { x: 1200, y: 2200, w: 600, h: 600 }, { wall: "n", at: 490 }, 6);
  const libBox: Box = { x: 1800, y: 2200, w: 1000, h: 600 };
  const lib = f.room("图书角", "other", rect(libBox.x, libBox.y, libBox.w, libBox.h), { floorStyle: "wood" });
  f.door(lib, [2300, 2200], { w: 160 });
  for (const t of [0.08, 0.3, 0.7, 0.92]) onWall(f, libBox, "s", t, "bookshelf");
  f.item("armchair", 2000, 2440, { face: "e" });
  f.item("armchair", 2600, 2440, { face: "w" });
  f.item("coffee-table", 2300, 2440);
  meetingRoom(f, "武夷会议室", { x: 2800, y: 2200, w: 600, h: 600 }, { wall: "n", at: 110 }, 6);
  meetingRoom(f, "雁荡会议室", { x: 3400, y: 2200, w: 500, h: 600 }, { wall: "n", at: 110 }, 4);
  const printBox: Box = { x: 3900, y: 2200, w: 500, h: 600 };
  storageRoom(f, "打印间", printBox, { wall: "n", at: 110 });
  onWall(f, printBox, "e", 0.3, "printer");

  // 开放办公区
  const finance = [160, 680, 1200].flatMap((x) => f.pod(x, 820, { n: 3 }));
  const marketing = [...[160, 680, 1200].flatMap((x) => f.pod(x, 1240, { n: 3 })), ...[160, 680].flatMap((x) => f.pod(x, 1660, { n: 3 }))];
  const product = [2860, 3620].flatMap((x) => [800, 1300].flatMap((y) => f.pod(x, y, { n: 3, style: "desk-l" })));
  // 与产品设计部之间留出区域名的位置
  const success = [2860, 3620].flatMap((x) => f.pod(x, 1830, { n: 3, style: "bench" }));
  const office = f.pod(2180, 1680, { n: 2 });
  f.zoneAround("财务部", "财务部", finance);
  f.zoneAround("市场部", "市场部", marketing);
  f.zoneAround("产品设计部", "产品设计部", product);
  f.zoneAround("客户成功部", "客户成功部", success);
  f.zoneAround("总裁办", "总裁办", office);
  f.number(finance, "A");
  f.number(marketing, "B");
  f.number(product, "C");
  f.number(success, "D");
  f.number(office, "E");
  ceo.seat.code = "E05";
  vp1.seat.code = "E06";
  vp2.seat.code = "E07";
  f.mark("B18", "RESERVED", "实习生预留");
  f.mark("D12", "DISABLED", "工位改造中");

  // 公共设施
  f.item("phone-booth", 1500, 1880);
  f.item("phone-booth", 1700, 1880);
  f.item("printer", 2620, 1340);
  f.item("plant", 1950, 1320);
  f.item("plant", 4350, 650);
  roundTable(f, 1760, 1430, ["n", "s", "w"]);
  return f.build();
}
