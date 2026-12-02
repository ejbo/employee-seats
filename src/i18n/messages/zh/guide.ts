/** Onboarding guide (src/components/guide). Step copy is one short line, keyed by step id. */
export default {
  label: "使用指引",
  stepOf: "第 {current} 步，共 {count} 步",
  skip: "跳过",
  prev: "上一步",
  next: "下一步",
  done: "完成",
  steps: {
    search: "搜人或座位号，一键定位",
    "mode-edit": "分配座位、编辑布局，在这里切换",
    "mode-assign": "切到「分配」，把人拖到座位上",
    view: "切到 3D 看立体效果",
    import: "导入人员名单或户型图",
    export: "导出平面图或座位表",
    room: "画房间，墙会自动生成",
    library: "工位和家具从物件库拖进来",
    help: "按 ? 随时查看全部快捷键",
  },
} as const;
