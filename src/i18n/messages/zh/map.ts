/**
 * The shared map model (src/lib/map): placement checks and default names. Enum labels (room types, floor finishes,
 * workstation styles, display styles) live in `labels`; object names, categories and studio templates in `objects`.
 */
export default {
  /** `placementProblem()` codes (src/lib/map/build.ts). */
  placement: {
    doorOffWall: "请将门放在房间边或墙上",
    doorTaken: "这里已有门，请移动到空出的墙段",
    outOfBounds: "超出楼层边界",
    roomOverlap: "房间重叠，请缩小或移动边界",
    roomWallCrossesItem: "房间墙体穿过物品，请调整边界",
    itemOverlap: "与现有物品重叠",
    itemCrossesWall: "物品不能跨过墙体",
  },
  /** Name of a duplicated zone. */
  copyName: "{name} 副本",
  /** Default name of a zone made from an unnamed room. */
  zoneName: "区域",
} as const;
