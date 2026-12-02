/**
 * 楼层的显示风格（2D / 3D 共用）：
 * - standard：现有的简洁蓝图 / 模型
 * - drawing：图纸还原——以导入的原图纸（去色、提对比、暗色主题反相）为底，叠加工位；3D 为白模 + 图纸地面
 * - render：写实渲染——地面材质、阴影、俯视家具、楼梯踏步、电梯开关门动画
 */
import zhLabels from "@/i18n/messages/zh/labels";

export type RenderStyle = "standard" | "drawing" | "render";

/** In switcher order — label `t(`labels.renderStyle.${style}`)`, tooltip `t(`labels.renderStyleHint.${style}`)`. */
export const RENDER_STYLE_KEYS: RenderStyle[] = ["standard", "drawing", "render"];

/** @deprecated Chinese only — use `RENDER_STYLE_KEYS` with `labels.renderStyle` / `labels.renderStyleHint`. */
export const RENDER_STYLES: { key: RenderStyle; label: string; hint: string }[] = RENDER_STYLE_KEYS.map((key) => ({
  key,
  label: zhLabels.renderStyle[key],
  hint: zhLabels.renderStyleHint[key],
}));

export function parseRenderStyle(v: string | null | undefined): RenderStyle {
  return v === "drawing" || v === "render" ? v : "standard";
}
