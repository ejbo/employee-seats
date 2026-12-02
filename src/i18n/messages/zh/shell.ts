/** App shell: top bar, sidebar, mobile nav, global search, user menu, theme / language switches, demo badge. */
export default {
  nav: {
    overview: "总览",
    employees: "员工",
    admin: "管理",
    offices: "办公室",
    noOffices: "尚未创建办公室。",
    expandFloors: "展开楼层",
    collapseFloors: "收起楼层",
    menu: "菜单",
    navigation: "导航",
  },
  search: {
    placeholder: "搜索姓名、工号、座位号…",
    searching: "搜索中…",
    noResults: "没有匹配结果",
    seat: "座位 {code}",
    unseated: "未落座",
    free: "空闲",
  },
  theme: {
    toggle: "切换主题",
  },
  language: {
    toggle: "切换语言",
  },
  demo: {
    badge: "演示",
    hint: "改动每天重置",
  },
  user: {
    /** The shared demo guest account (its stored name is Chinese; show this instead). */
    guest: "访客",
    guide: "使用指引",
    changePassword: "修改密码",
    signOut: "退出登录",
  },
  password: {
    title: "修改密码",
    current: "当前密码",
    next: "新密码",
    hint: "至少 8 位",
    changed: "密码已修改",
    failed: "修改失败",
  },
  /** Jboo rich presence while on an office or floor page. */
  activity: "在看 {place}",
} as const;
