/* i18n-exempt-file: sample dataset — office, room, department and people names are user data (stored as loaded, not translated) */
/**
 * 小办公室：深圳 · 销售中心（单层 28 × 18 m）与新加坡办公室（单层 24 × 15 m）。
 * 都是写字楼里的租户层：入口在南侧外墙，进门是前台。
 */
import { FloorPlan, poly, rect, type DemoFloor } from "../plan";
import { cornerPlant, execOffice, loungeSet, meetingRoom, onWall, pantry, phoneRoom, roundTable, storageRoom, type Box } from "../furnish";

export function sales12F(): DemoFloor {
  const f = new FloorPlan("sz-12f", "12F", 2800, 1800);
  f.exterior(rect(0, 0, 2800, 1800));

  // 前台：南侧入户门
  const recBox: Box = { x: 0, y: 1100, w: 800, h: 700 };
  const rec = f.room("前台", "reception", rect(recBox.x, recBox.y, recBox.w, recBox.h), { floorStyle: "wood" });
  f.entryRoomId = rec.id;
  f.door(rec, [400, 1800], { w: 160 });
  f.door(rec, [800, 1250], { w: 120 });
  f.item("reception-counter", 400, 1330, { w: 240, h: 80, face: "s", name: "前台" });
  f.item("vase", 490, 1340);
  f.item("logo-wall", 14 + 15, 1290, { face: "e", name: "形象墙" });
  for (const x of [320, 480]) f.item("pendant-light", x, 1330);
  const front = f.seat(400, 1220, "s");
  front.code = "R01";
  front.dept = "行政部";
  front.title = "前台";
  onWall(f, recBox, "w", 0.72, "sofa-2");
  f.item("coffee-table", 190, 1600, { rotation: 90, w: 80, h: 50 });
  cornerPlant(f, recBox, "se", 40, "plant-tree");

  // 北侧房间
  const gm = execOffice(f, "总经理室", { x: 0, y: 0, w: 500, h: 600 }, { wall: "s", at: 400 }, { deskFaces: "s", bookshelf: "n" });
  gm.seat.code = "G01";
  gm.seat.dept = "销售部";
  gm.seat.title = "销售总监";
  meetingRoom(f, "鹏城厅", { x: 500, y: 0, w: 800, h: 600 }, { wall: "s", at: 690 }, 8, { plants: ["nw"], credenza: true });
  meetingRoom(f, "洽谈室 A", { x: 1300, y: 0, w: 500, h: 600 }, { wall: "s", at: 110 }, 4, { plants: ["ne"] });
  meetingRoom(f, "洽谈室 B", { x: 1800, y: 0, w: 500, h: 600 }, { wall: "s", at: 110 }, 4, { plants: ["ne"] });
  storageRoom(f, "样品间", { x: 2300, y: 0, w: 500, h: 600 }, { wall: "s", at: 250 });

  // 开放办公区（L 形，西南角让给前台、东南角让给茶水间）
  f.room("销售办公区", "office", poly(0, 600, [2800, 700, -500, 500, -1500, -700, -800]));
  pantry(f, "茶水间", { x: 2300, y: 1300, w: 500, h: 500 }, { wall: "n", at: 120, w: 90 }, "s", [[250, 230]]);

  const salesNorth = [1000, 1620].flatMap((x) => f.pod(x, 820, { n: 4 }));
  const salesSouth = f.pod(1000, 1300, { n: 4 });
  const sales = [...salesNorth, ...salesSouth];
  const success = f.pod(1620, 1300, { n: 3, style: "bench" });
  const hot = [700, 820, 940].map((y) => f.seat(44, y, "w"));
  // 销售部的三组工位排成 L 形，一个矩形区域会把客户成功部也圈进去：分成两个小组
  f.zoneAround("销售一组", "销售部", salesNorth);
  f.zoneAround("销售二组", "销售部", salesSouth);
  f.zoneAround("客户成功部", "客户成功部", success);
  f.number(sales, "A");
  f.number(success, "B");
  hot.forEach((s, i) => {
    s.code = `H0${i + 1}`;
    s.status = "RESERVED";
    s.note = "共享工位";
  });
  roundTable(f, 2520, 1000, ["n", "s", "w"]);
  f.item("whiteboard", 2780 - 14 - 5, 1000, { face: "w" });
  f.item("printer", 640, 1050, { face: "n" });
  f.item("plant-palm", 2735, 665, { w: 60, h: 60 });
  f.item("planter-box", 1550, 880, { rotation: 90 });
  return f.build();
}

export function sg15F(): DemoFloor {
  const f = new FloorPlan("sg-15f", "15F", 2400, 1500);
  f.exterior(rect(0, 0, 2400, 1500));

  const recBox: Box = { x: 0, y: 900, w: 700, h: 600 };
  const rec = f.room("前台", "reception", rect(recBox.x, recBox.y, recBox.w, recBox.h), { floorStyle: "wood" });
  f.entryRoomId = rec.id;
  f.door(rec, [350, 1500], { w: 160 });
  f.door(rec, [580, 900], { w: 120 });
  f.item("reception-counter", 230, 1150, { w: 200, h: 70, face: "e", name: "前台" });
  f.item("vase", 240, 1200);
  f.item("logo-wall", 14 + 15, 1150, { face: "e", name: "形象墙" });
  onWall(f, recBox, "e", 0.6, "sofa-2");
  onWall(f, recBox, "e", 0.6, "wall-art");
  cornerPlant(f, recBox, "sw", 40, "plant-tree");

  meetingRoom(f, "狮城厅", { x: 0, y: 0, w: 800, h: 550 }, { wall: "s", at: 690 }, 6, { plants: ["nw"] });
  phoneRoom(f, "电话间 1", { x: 800, y: 0, w: 250, h: 550 }, { wall: "s", at: 125 });
  phoneRoom(f, "电话间 2", { x: 1050, y: 0, w: 250, h: 550 }, { wall: "s", at: 125 });
  const gm = execOffice(f, "总经理室", { x: 1300, y: 0, w: 500, h: 550 }, { wall: "s", at: 400 }, { deskFaces: "s", bookshelf: "n" });
  gm.seat.code = "M01";
  gm.seat.dept = "销售部";
  gm.seat.title = "区域总经理";
  pantry(f, "茶水间", { x: 1800, y: 0, w: 600, h: 550 }, { wall: "s", at: 110, w: 90 }, "n", [[400, 330]]);

  f.room("开放办公区", "office", poly(0, 550, [2400, 950, -1700, -600, -700]));
  const sales = [900, 1400].flatMap((x) => f.pod(x, 780, { n: 3 }));
  const success = f.pod(1900, 780, { n: 3, style: "bench" });
  const marketing = f.pod(900, 1220, { n: 3 });
  f.zoneAround("销售部", "销售部", sales);
  f.zoneAround("客户成功部", "客户成功部", success);
  f.zoneAround("市场部", "市场部", marketing);
  f.number(sales, "A");
  f.number(success, "B");
  f.number(marketing, "C");
  f.mark("C06", "RESERVED", "共享工位");
  loungeSet(f, 1850, 1300, "n");
  f.item("plant-palm", 2345, 1445, { w: 60, h: 60 });
  f.item("printer", 1420, 1440, { face: "n" });
  return f.build();
}
