"use client";

/**
 * 「图纸」「渲染」两种显示风格用到的 SVG 定义：
 * - 地面材质（矢量 pattern，世界单位 cm，随缩放保持真实尺寸；颜色走 --rd-* 变量，明暗主题自动跟随）
 * - 原图纸增强滤镜（去色 + 色阶；暗色主题反相成深底浅线）
 * 只用矢量 pattern，不用 canvas 位图：服务端也能渲染，导出 SVG / PNG 也带得上。
 */
import type { FloorStyle, RoomEl } from "@/lib/map/types";
import type { RenderStyle } from "@/lib/map/render-style";
import { isElevatorCar } from "@/lib/map/fixtures";

export type Material = "wood" | "tile" | "carpet" | "concrete" | "marble" | "corridor" | "paint" | "shaft";

const FALLBACK: Record<Material, string> = {
  wood: "var(--rd-wood)",
  tile: "var(--rd-tile)",
  carpet: "var(--rd-carpet)",
  concrete: "var(--rd-concrete)",
  marble: "var(--rd-marble)",
  corridor: "var(--rd-corridor)",
  paint: "var(--rd-paint)",
  shaft: "var(--rd-shaft)",
};

const BY_FLOOR_STYLE: Record<FloorStyle, Material> = { plain: "paint", tile: "tile", wood: "wood", carpet: "carpet" };

export function roomMaterial(room: Pick<RoomEl, "type" | "floorStyle" | "points">): Material {
  if (room.type === "elevator" && isElevatorCar(room)) return "shaft";
  if (room.floorStyle) return BY_FLOOR_STYLE[room.floorStyle];
  switch (room.type) {
    case "office":
    case "other":
      return "carpet";
    case "meeting":
    case "reception":
      return "wood";
    case "pantry":
    case "restroom":
      return "tile";
    case "elevator":
      return "marble";
    case "stairs":
    case "storage":
      return "concrete";
    case "corridor":
      return "corridor";
  }
}

/** 填充值：pattern 引用 + 回退色（pattern 还没挂上时用回退色） */
export function materialFill(m: Material): string {
  return m === "paint" || m === "shaft" ? FALLBACK[m] : `url(#mat-${m}) ${FALLBACK[m]}`;
}

// 固定的伪随机（服务端 / 客户端一致）
function seq(seed: number, n: number): number[] {
  const out: number[] = [];
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 16807) % 2147483647;
    out.push((s % 10000) / 10000);
  }
  return out;
}

function Wood() {
  const rows = 6;
  const plank = 120;
  const r = seq(7, 24);
  const items: React.ReactNode[] = [];
  for (let row = 0; row < rows; row++) {
    const offset = (row % 3) * 40;
    for (let n = -1; n < 2; n++) {
      const x = offset + n * plank;
      const tone = r[(row * 3 + n + 1) % r.length];
      items.push(<rect key={`p${row}${n}`} x={x} y={row * 12} width={plank} height={12} fill={tone > 0.5 ? "var(--rd-wood)" : "var(--rd-wood-2)"} fillOpacity={0.75 + tone * 0.25} />);
      items.push(<line key={`j${row}${n}`} x1={x} y1={row * 12} x2={x} y2={row * 12 + 12} stroke="var(--rd-wood-line)" strokeWidth={0.8} />);
      // 木纹
      items.push(
        <path
          key={`g${row}${n}`}
          d={`M ${x + 4} ${row * 12 + 3 + tone * 5} C ${x + 40} ${row * 12 + 2 + tone * 6}, ${x + 80} ${row * 12 + 8 - tone * 4}, ${x + plank - 4} ${row * 12 + 5 + tone * 3}`}
          fill="none"
          stroke="var(--rd-wood-line)"
          strokeOpacity={0.22}
          strokeWidth={0.6}
        />,
      );
    }
    items.push(<line key={`r${row}`} x1={0} y1={row * 12} x2={240} y2={row * 12} stroke="var(--rd-wood-line)" strokeOpacity={0.7} strokeWidth={0.6} />);
  }
  return (
    <pattern id="mat-wood" width={240} height={rows * 12} patternUnits="userSpaceOnUse">
      <rect width={240} height={rows * 12} fill="var(--rd-wood)" />
      {items}
    </pattern>
  );
}

function Carpet() {
  const stripes = (x: number, y: number, vertical: boolean) =>
    Array.from({ length: 12 }, (_, i) => {
      const v = 2 + i * 4;
      return vertical ? <line key={`${x}${y}${i}`} x1={x + v} y1={y + 1} x2={x + v} y2={y + 49} stroke="var(--rd-carpet-2)" strokeWidth={1.4} strokeOpacity={0.55} /> : <line key={`${x}${y}${i}`} x1={x + 1} y1={y + v} x2={x + 49} y2={y + v} stroke="var(--rd-carpet-2)" strokeWidth={1.4} strokeOpacity={0.55} />;
    });
  return (
    <pattern id="mat-carpet" width={100} height={100} patternUnits="userSpaceOnUse">
      <rect width={100} height={100} fill="var(--rd-carpet)" />
      <rect x={50} y={0} width={50} height={50} fill="var(--rd-carpet-2)" fillOpacity={0.35} />
      <rect x={0} y={50} width={50} height={50} fill="var(--rd-carpet-2)" fillOpacity={0.35} />
      {stripes(0, 0, false)}
      {stripes(50, 0, true)}
      {stripes(0, 50, true)}
      {stripes(50, 50, false)}
      <path d="M 0 0 H 100 M 0 50 H 100 M 0 0 V 100 M 50 0 V 100" stroke="var(--rd-carpet-2)" strokeWidth={0.8} />
    </pattern>
  );
}

function Tile() {
  return (
    <pattern id="mat-tile" width={60} height={60} patternUnits="userSpaceOnUse">
      <rect width={60} height={60} fill="var(--rd-tile)" />
      <path d="M 0 0.6 H 60 M 0.6 0 V 60" stroke="var(--rd-tile-line)" strokeWidth={1.2} />
      <path d="M 6 54 L 54 6" stroke="var(--rd-sheen)" strokeWidth={6} />
    </pattern>
  );
}

function Speckle({ id, base, dot, size, seed }: { id: string; base: string; dot: string; size: number; seed: number }) {
  const r = seq(seed, 90);
  return (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
      <rect width={size} height={size} fill={base} />
      {Array.from({ length: 30 }, (_, i) => (
        <circle key={i} cx={r[i * 3] * size} cy={r[i * 3 + 1] * size} r={0.5 + r[i * 3 + 2] * 1.1} fill={dot} fillOpacity={0.55} />
      ))}
    </pattern>
  );
}

function Marble() {
  const veins = [
    "M 0 18 C 20 24, 34 8, 52 22 S 74 40, 80 34",
    "M 12 80 C 20 60, 38 66, 46 48 S 70 30, 80 12",
    "M 0 52 C 18 46, 26 70, 48 66 S 66 58, 80 70",
    "M 30 0 C 26 18, 44 30, 38 50 S 50 70, 46 80",
  ];
  return (
    <pattern id="mat-marble" width={160} height={160} patternUnits="userSpaceOnUse">
      <rect width={160} height={160} fill="var(--rd-marble)" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={`translate(${(i % 2) * 80} ${Math.floor(i / 2) * 80})`}>
          <path d={veins[i]} fill="none" stroke="var(--rd-marble-vein)" strokeWidth={1.1} strokeOpacity={0.8} />
          <path d={veins[(i + 2) % 4]} fill="none" stroke="var(--rd-marble-vein)" strokeWidth={0.5} strokeOpacity={0.5} transform="translate(6 4)" />
        </g>
      ))}
      <path d="M 0 0.4 H 160 M 0 80 H 160 M 0.4 0 V 160 M 80 0 V 160" stroke="var(--rd-marble-vein)" strokeOpacity={0.6} strokeWidth={0.8} />
    </pattern>
  );
}

function Corridor() {
  return (
    <pattern id="mat-corridor" width={300} height={300} patternUnits="userSpaceOnUse">
      <rect width={300} height={300} fill="var(--rd-corridor)" />
      <ellipse cx={90} cy={110} rx={120} ry={60} fill="var(--rd-sheen)" />
      <ellipse cx={230} cy={240} rx={90} ry={40} fill="var(--rd-blot)" />
      <path d="M 0 0.5 H 300 M 0.5 0 V 300" stroke="var(--rd-concrete-2)" strokeWidth={1} strokeOpacity={0.8} />
    </pattern>
  );
}

/** 放进 <defs>：按风格挂载需要的 pattern / 滤镜 / 渐变 */
export function StyleDefs({ style, isDark }: { style: RenderStyle; isDark: boolean }) {
  if (style === "standard") return null;
  if (style === "drawing") {
    const levels = { type: "linear" as const, slope: 1.55, intercept: -0.38 };
    return (
      <filter id="dw-clean" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer>
          <feFuncR {...levels} />
          <feFuncG {...levels} />
          <feFuncB {...levels} />
        </feComponentTransfer>
        {isDark && (
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.80 0.07" />
            <feFuncG type="table" tableValues="0.81 0.071" />
            <feFuncB type="table" tableValues="0.84 0.085" />
          </feComponentTransfer>
        )}
      </filter>
    );
  }
  return (
    <>
      <Wood />
      <Carpet />
      <Tile />
      <Speckle id="mat-concrete" base="var(--rd-concrete)" dot="var(--rd-concrete-2)" size={120} seed={11} />
      <Speckle id="mat-slab" base="var(--rd-paper)" dot="var(--rd-paper-2)" size={160} seed={23} />
      <Marble />
      <Corridor />
      <linearGradient id="rd-steel" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="var(--rd-steel-3)" />
        <stop offset="0.55" stopColor="var(--rd-steel)" />
        <stop offset="1" stopColor="var(--rd-steel-2)" />
      </linearGradient>
      <linearGradient id="rd-door-steel" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="var(--rd-steel-2)" />
        <stop offset="0.5" stopColor="var(--rd-steel-3)" />
        <stop offset="1" stopColor="var(--rd-steel)" />
      </linearGradient>
      <linearGradient id="rd-car-spill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="var(--rd-car-light)" stopOpacity={0.75} />
        <stop offset="1" stopColor="var(--rd-car-light)" stopOpacity={0} />
      </linearGradient>
    </>
  );
}
