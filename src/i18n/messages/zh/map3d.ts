/** 3D view: loading state, camera controls, wall modes, the mouse hint. Seat plate labels use `labels.seatState`. */
export default {
  loading: "载入 3D 视图…",
  zoomIn: "放大",
  zoomOut: "缩小",
  reset: "重置视角",
  rotateLeft: "向左旋转视角",
  rotateLeftTitle: "Q · 向左转 45°",
  rotateRight: "向右旋转视角",
  rotateRightTitle: "E · 向右转 45°",
  topDown: "俯视视角",
  topDownTitle: "俯视，方便精确摆放",
  walls: "墙体：{mode}",
  wallsTitle: "切换矮墙 / 全高 / 隐藏",
  wallMode: {
    low: "矮墙",
    full: "全高",
    hidden: "隐藏",
  },
  hintView: "左键平移 · 中键 / 空格拖动平移 · 右键旋转 · 滚轮缩放 · Q/E 转向 · 0 复位",
  hintBuild: "左键建造 · 中键 / 空格拖动平移 · 右键旋转 · 滚轮缩放 · Q/E 转向 · 0 复位",
} as const;
