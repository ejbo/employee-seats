/**
 * 楼层的显示风格（2D / 3D 共用）：
 * - standard：现有的简洁蓝图 / 模型
 * - drawing：图纸还原——以导入的原图纸（去色、提对比、暗色主题反相）为底，叠加工位；3D 为白模 + 图纸地面
 * - render：写实渲染——地面材质、阴影、俯视家具、楼梯踏步、电梯开关门动画
 */
export type RenderStyle = "standard" | "drawing" | "render";

export const RENDER_STYLES: { key: RenderStyle; label: string; hint: string }[] = [
  { key: "standard", label: "标准", hint: "简洁蓝图，信息最清楚" },
  { key: "drawing", label: "图纸", hint: "以导入的原图纸为底（自动增强），叠加工位" },
  { key: "render", label: "渲染", hint: "地板材质、家具、楼梯、电梯动画" },
];

export function parseRenderStyle(v: string | null | undefined): RenderStyle {
  return v === "drawing" || v === "render" ? v : "standard";
}
