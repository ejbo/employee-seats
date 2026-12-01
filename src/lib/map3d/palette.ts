/** 从 CSS 变量读取 3D 场景配色（随明暗主题变化）。 */
export interface Palette3D {
  canvas: string;
  floor: string;
  grid: string;
  wall: string;
  wallCap: string;
  frame: string;
  doorLeaf: string;
  desk: string;
  deskEdge: string;
  chair: string;
  monitor: string;
  screenOn: string;
  reservedDesk: string;
  metal: string;
  leaf: string;
  pot: string;
  wood: string;
  fabric: string;
  glass: string;
  /** 物件的 $stone（台面石材）/ $cushion（软垫强调色）/ $light（灯光，自发光、不受光照） */
  marble: string;
  cushion: string;
  light: string;
  room: string;
  roomEdge: string;
  text: string;
  sub: string;
  surface: string;
  info: string;
  /** 建筑构件：电梯拉丝钢 / 楼梯石材 / 扶手 / 井道 / 到站灯 / 轿厢灯 / 踢脚线 */
  steel: string;
  steelDark: string;
  stone: string;
  stoneNose: string;
  rail: string;
  shaft: string;
  lantern: string;
  carLight: string;
  baseboard: string;
  isDark: boolean;
  /** 白模（「图纸」风格）：所有颜色压成浅灰白，忽略部门色 */
  clay?: boolean;
}

function cssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export function readPalette(): Palette3D {
  const isDark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  return {
    canvas: cssVar("--map-canvas", "#f3f3f5"),
    floor: cssVar("--map-floor", "#ffffff"),
    grid: cssVar("--map-grid", "#e4e4e8"),
    wall: isDark ? "#5c6572" : "#d2d9d3",
    wallCap: isDark ? "#8e99a5" : "#f4f0e7",
    frame: isDark ? "#8f8f99" : "#2f2f36",
    doorLeaf: isDark ? "#4a3d33" : "#c9a97e",
    desk: isDark ? "#2a2a31" : "#f4efe7",
    deskEdge: isDark ? "#3c3c45" : "#d9d2c6",
    chair: isDark ? "#536b68" : "#769a94",
    monitor: isDark ? "#0f0f12" : "#2a2a31",
    screenOn: isDark ? "#7fb6ff" : "#dbe9ff",
    reservedDesk: isDark ? "#3a3226" : "#f3e3c2",
    metal: isDark ? "#55555f" : "#9a9aa4",
    leaf: isDark ? "#3f6b46" : "#6fae74",
    pot: isDark ? "#4a3a30" : "#b08968",
    wood: isDark ? "#4a3b2e" : "#c9a97e",
    fabric: isDark ? "#52667a" : "#8199af",
    glass: isDark ? "#7fa2c4" : "#bcd7ee",
    marble: isDark ? "#5a5a60" : "#ece8e1",
    cushion: isDark ? "#a86a4a" : "#d58d64",
    light: isDark ? "#ffd98f" : "#fff0c8",
    room: isDark ? "#1c1c22" : "#f7f7f8",
    roomEdge: isDark ? "#3a3a44" : "#c9c9d1",
    text: cssVar("--seat-text", "#18181b"),
    sub: cssVar("--seat-sub", "#6b6b76"),
    surface: cssVar("--surface", "#ffffff"),
    info: cssVar("--info", "#2563eb"),
    steel: isDark ? "#7c838e" : "#c3c9d0",
    steelDark: isDark ? "#4b5059" : "#8d949e",
    stone: isDark ? "#4a4a50" : "#d9d6cf",
    stoneNose: isDark ? "#2f2f34" : "#9c978e",
    rail: isDark ? "#a58660" : "#8a6f52",
    shaft: isDark ? "#0d0e11" : "#3a3d44",
    lantern: "#34d399",
    carLight: isDark ? "#f5dc9a" : "#fff1c9",
    baseboard: isDark ? "#2a2c31" : "#8e8a83",
    isDark,
  };
}

/** 「图纸」风格的白模配色：保留明暗结构，去掉材质与部门色 */
export function clayPalette(p: Palette3D): Palette3D {
  const c = (light: string, dark: string) => (p.isDark ? dark : light);
  const body = c("#f3f3f1", "#3a3c42");
  const soft = c("#e4e4e1", "#33353a");
  const deep = c("#cfd0d2", "#2b2d31");
  return {
    ...p,
    clay: true,
    floor: c("#f7f7f5", "#1c1d21"),
    wall: c("#fbfbfa", "#4a4d55"),
    wallCap: c("#ffffff", "#5c606a"),
    frame: deep,
    doorLeaf: soft,
    desk: body,
    deskEdge: soft,
    chair: soft,
    monitor: deep,
    screenOn: soft,
    reservedDesk: soft,
    metal: soft,
    leaf: c("#e6ebe2", "#3b4239"),
    pot: soft,
    wood: body,
    fabric: soft,
    glass: c("#eaf0f5", "#4a5560"),
    marble: body,
    cushion: soft,
    light: c("#ffffff", "#6a6e78"),
    room: c("#f4f4f2", "#212227"),
    steel: soft,
    steelDark: deep,
    stone: body,
    stoneNose: deep,
    rail: deep,
    shaft: deep,
    lantern: c("#bfe8d6", "#3f6b5a"),
    carLight: body,
    baseboard: soft,
  };
}
