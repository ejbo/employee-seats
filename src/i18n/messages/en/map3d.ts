import type zh from "../zh/map3d";
import type { Translation } from "@/i18n/core";

const map3d: Translation<typeof zh> = {
  loading: "Loading 3D view…",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  reset: "Reset view",
  rotateLeft: "Rotate left",
  rotateLeftTitle: "Q · Rotate left 45°",
  rotateRight: "Rotate right",
  rotateRightTitle: "E · Rotate right 45°",
  topDown: "Top view",
  topDownTitle: "Top-down, for precise placement",
  walls: "Walls: {mode}",
  wallsTitle: "Cycle walls: low / full / hidden",
  wallMode: {
    low: "low",
    full: "full height",
    hidden: "hidden",
  },
  hintView: "Left-drag to pan · Middle / Space-drag to pan · Right-drag to rotate · Scroll to zoom · Q/E turn · 0 reset",
  hintBuild: "Left-click to build · Middle / Space-drag to pan · Right-drag to rotate · Scroll to zoom · Q/E turn · 0 reset",
};

export default map3d;
