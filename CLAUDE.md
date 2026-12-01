@AGENTS.md

# 座位图（employee-seats）— 项目备忘

可自托管的开源办公室座位图：Next.js 16 / React 19.2（锁定 <19.3，R3F 要求）/ Tailwind v4 / Prisma 7 + Postgres（schema `employee_seats`）/ Auth.js v5（本地账号 / 通用 OIDC / 开发登录）。中文 UI，无 i18n。部署见 `docs/deploy.md`。

## 常用命令

`pnpm dev` · `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm db:migrate` / `db:seed` / `db:deploy` · `pnpm preflight` · `NEXT_BASE_PATH=/seats pnpm build`

本地：`.env.local` 里 `ENABLE_DEV_LOGIN=true SUPER_ADMIN_EMAILS=admin@example.com`，登录页「开发登录」用 `admin@example.com` 即超管；空库（种子不建账号）首次打开会进 `/auth/setup` 建超级管理员。迁移只有一个 `init`（历史已压缩），改库后 `prisma migrate reset` + `pnpm db:seed`。

## 结构与约定

- 页面在 `src/app/(app)/`（`layout.tsx` 里 `requireUser()` 做登录墙）；API 全在 `src/app/api/**/route.ts`，每个处理器 `try { gateApi(...) … } catch (e) { return apiError(e) }`（`src/lib/api.ts`）。
- 门禁：`src/lib/auth/guards.ts`（`getActor` / `requireUser` / `requireRole` / `requireOfficeAccess` / `gateApi`），等级格在 `src/lib/permissions.ts`（USER < EDITOR < MANAGER < ADMIN < SUPER_ADMIN，ADMIN 隐含所有办公室 MANAGER）。办公室授权不进 JWT，每次改动请求查一次 `OfficePermission`。
- 边缘中间件 `src/proxy.ts` 只发布 `x-pathname`，绝不做鉴权（子路径 + 反代下读不到安全 cookie）。
- 登录：`src/lib/auth/registry.ts` 是登录方式注册表（`providers/{local,oidc,dev}.ts`，按 env 开关）；每个方式只交出一张 ticket（`identity.ts`：`user` = 已在本库验证，`identity` = 外部担保的 provider + subject），统一由 `index.ts` 的 `signIn` 回调交给 `provision.ts::completeSignIn` 落到 `User` 行（先 provider + subject，再按邮箱沿用 / 绑定未绑定的本地账号，`SUPER_ADMIN_EMAILS` 只升不降，`AUTH_ALLOWED_EMAIL_DOMAINS` 限制自动建号）。密码是 node:crypto scrypt（`password.ts`）；建号 / 改密 / 首次初始化在 `accounts.ts`。新增登录方式（如 token 交换）= 新 provider 文件 + 注册表加一行，不动 provision。
- 演示模式（`DEMO_MODE`，`src/lib/demo/{mode,guest,rate-limit,reset}.ts`）：访客是共享账号（provider `demo` / subject `guest`，全局 ADMIN），`getActor` 标 `actor.guest`，`loadOfficeCapabilities` 按办公室归属收窄（示例办公室可编辑、自己建的可管理、别人建的只读）；`gateApi` 对访客做 `guest: "deny"`、请求体上限、按 IP 限速（`read: true` 走读配额，其余按写计）；新增 API 时想清楚访客该不该能用。`pnpm demo:reset` 按审计日志 / `createdById` 删访客数据后 `loadDemo` 原地恢复示例。
- `User`：`provider`/`subject`（唯一）、`name`、`email`（小写，有值唯一）、`employeeNo`、`passwordHash`。办公室授权按邮箱或姓名搜索（没有账号的邮箱先建占位账号，首次 OIDC 登录按邮箱认领）。
- 工号匹配用 `accountMatchKey`（只做 NFKC、去空白、大小写折叠，不假设格式），`Employee.employeeKey` 唯一；登录账号按工号或邮箱关联花名册（`provision.ts::linkEmployeeToUser` / `employees/link.ts`）；部门只来自导入 / 手工。
- 办公室分组：区域（`Office.region`，可空，空区域不显示标题）→ 城市 → 办公室。
- 座位编号在楼层内唯一（`@@unique([floorId, code])`）；一人一座（`Seat.employeeId @unique`）；移动 = 事务内先释放再分配。
- 地图坐标：整数厘米，y 向下，矩形绕中心旋转；`Seat`/`Zone` 落表，房间 / 墙 / 门 / 文字 / 物件在 `Floor.decor` JSON（`schemaVersion: 2`，`src/lib/map/schema.ts` 校验；读到 v1 由 `migrate.ts` 迁移，绝不能让旧楼层变空）。
- 房间 `RoomEl` 是直角多边形（顺时针、每边水平或垂直，`rectilinear.ts`）；墙不存储而是派生（`walls.ts::deriveWalls`，相邻房间共享边只画一次，门减去开口）；门 `DoorEl` 锚定在房间边 / 墙段上（`doors.ts::resolveDoor`），删除宿主时 store 级联删门；房间之间内部不能相交、共享边可以（`rooms.ts::overlappingRooms`）。
- 物件 `FurnitureEl.typeKey` 取自 `catalog.ts`（`custom` + `typeId` 指向 `ObjectType` 表，保存时校验存在且启用）；3D 规格是 `object-spec.ts` 的 DSL（cm、y 向上、原点脚印中心地面），内置规格在 `object-specs.ts`，渲染器 `map3d/procedural-object.tsx`（整层按 4 种单位几何体实例化）；glTF 道具映射 `glb-props.ts`，只用 meshopt（Draco 解码器会拉 CDN）。
- 编辑器几何操作统一走 `transform.ts`（门的平移 = 沿宿主边滑动 offset）；吸附 `snap.ts`（拖动前收集候选，⌥ 关、⇧ 锁轴）；批量 `batch.ts` / `renumber.ts` / `room-fill.ts`；跨楼层剪贴板 `stores/clipboard-store.ts`。
- LLM：`src/lib/llm`（env 决定 provider：Anthropic / 任意 OpenAI 兼容端点；出口按标准 `HTTPS_PROXY` / `NO_PROXY` 逐主机决定，`src/lib/net/proxy.ts`；回复一律 `extractJsonObject`，不用 response_format）；户型图 / 物件识别在 `src/lib/ai`，路由 `api/ai/**`，未配置返回 503 `ai_not_configured`，模型侧失败 502 `ai_failed` 带 message。
- 编辑器：`src/stores/editor-store.ts`（zustand + zundo，拖拽用瞬时 overrides，松手一次性 `patchMany` → 一步撤销）；保存走 `PUT /api/floors/[id]/layout { baseVersion, ops }`，`Floor.version` 乐观锁，409 `version_conflict` → 重新加载 / 强制覆盖。
- 分配模式的拖拽是自写的（`src/stores/drag-store.ts` + `use-drag-session.ts`），不是 dnd-kit：SVG 元素上 `data-seat-id`，`elementFromPoint` 找目标。
- 导入：`src/lib/import/{parse,diff,apply}.ts`，预览返回 `rows + diff.hash`，应用时事务内重算，hash 不等 → 409 `preview_stale`；错误整体阻断，警告放行。
- 子路径部署四件套都已就位：`AUTH_URL` 以 `/api/auth` 结尾、`AuthProvider basePath`、`src/lib/auth/handlers.ts` 补 basePath、客户端 `installApiBasePathFetch`；所有客户端 `fetch('/api/...')` 都走 `src/lib/api-client.ts`。
- 运行时不拉任何 CDN 资源（离线环境也能用）：字体用 `geist` 包，3D 标签用 canvas 纹理（别用 drei `<Text>` 默认字体）。
- `src/lib/env.ts` 在 `next build`（`NEXT_PHASE=phase-production-build`）时校验失败也放行占位值，构建不需要密钥；运行时严格校验。

## 测试与验证

- vitest：`tests/`（导入解析 / 差异、工号键、权限、演示模式门禁 / 限速、布局 diff、登录（密码 / 身份映射 / 设置解析 / cookie / 回跳地址）、decor 迁移、直角多边形、墙派生、房间、吸附、批量 / 编号、填充、LLM JSON、户型图整理、物件规格）。
- 浏览器验证用 Claude in Chrome：**WebGL（3D 视图）在后台标签页不会绘制，截图会超时 —— 不是代码问题**；验证 3D 需要标签页在前台。后台标签页久了会被 Chrome 节流（rAF/RO 不触发、定时器一分钟一次），出现「页面无响应」先开新标签页再判断。
- 内置 React Compiler lint 规则：effect 里不要同步 setState（用派生值或 `useSyncExternalStore`），渲染期间不要读 `ref.current`。
