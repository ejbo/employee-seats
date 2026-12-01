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
- 物件 `FurnitureEl.typeKey` 取自 `catalog.ts`（`custom` + `typeId` 指向 `ObjectType` 表，保存时校验存在且启用）；3D 规格是 `object-spec.ts` 的 DSL（cm、y 向上、原点脚印中心地面、正面朝 +z，`rot` 存弧度；形状 box / rbox / cylinder / cone / sphere，`$light` 部件不受光照），内置规格在 `object-specs.ts`（工位部件、楼梯电梯）与 `prop-specs.ts`（其余道具，工具函数在 `spec-kit.ts`，横放的细长部件用盒子别靠旋转，俯视投影只认绕竖直轴的旋转；没有外部模型文件）。安放方式 `mount`（地毯 flat / 桌面物件 table / 挂墙 wall / 吊顶 ceiling，`surface` 台面高、`notch` L 形缺角）决定能否叠放，规则在 `mount.ts`（3D 放置检查、示例自检、2D 绘制顺序、桌面物件抬高共用）；工位桌面装饰 `workstation-dressing.ts`（按座位 id 确定性，3D 与 2D「渲染」共用）。家具 `map3d/furniture.tsx` / 工位 `workstations.tsx` 都走 `procedural-object.tsx` 的实例化批次；物件库缩略图 `object-thumbnail.tsx`、2D「渲染」风格 `render-glyphs.tsx` 用同一份规格。L 形桌轮廓 `lDeskOutline`（`L_SEAT` / `L_PROP`）与工位摆法 `seatLayout`（椅子 / 显示器 / 名牌 / 命中盒）2D、3D 共用，椅子规格正面朝 +z、摆到工位时转 180°。物件编辑器是 `components/objects/object-studio.tsx`；删除 `DELETE /api/objects/[id]`（创建者或管理员；楼层上有实例 → 409 `object_in_use`，`?force=1` 只有管理员可用）。
- 显示风格 `?style=standard|drawing|render`（`lib/map/render-style.ts`，2D / 3D / 编辑器共用，顶栏切换）：图纸 = 原图纸去色 + 色阶（SVG 滤镜 `dw-clean` / 3D `drawing-underlay`）+ 白模 `clayPalette`；渲染 = `map2d/style-defs.tsx` 的矢量材质 pattern（`--rd-*` 变量）+ 规格俯视投影。楼梯 / 电梯是「构件」`lib/map/fixtures.ts`（stairs 房间、轿厢尺寸的 elevator 房间、物件 `elevator` / `stairs-*`），2D `fixtures-2d.tsx`、3D `fixtures-3d.tsx` 共用同一份规划。3D 入场动画 `grow-in.tsx`：里面的 drei `<Instances>`（墙、门、构件、工位命中盒）用 `useInstanceFrames()` 取 frames / key（长高期间每帧更新，静止后两帧），否则父级缩放会被烤进实例；家具 / 工位的程序化批次直接写 InstancedMesh 的局部矩阵，不需要。
- 3D：`map3d/scene.tsx`（正交相机 `camera-rig.tsx`：左键平移、右键旋转、Q/E、0 复位；墙矮 / 全高 / 隐藏）；编辑模式 2D / 3D 都能编辑（`editor/editor-3d.tsx` 与 2D 画布共用 editor store、自动保存与撤销），进入编辑保持当前视图。房间名 2D / 3D 都按 `room-labels.ts` 摆放（避开物件 / 工位 / 区域 / 门扇）。
- 编辑器几何操作统一走 `transform.ts`（门的平移 = 沿宿主边滑动 offset）；吸附 `snap.ts`（拖动前收集候选，⌥ 关、⇧ 锁轴）；批量 `batch.ts` / `renumber.ts` / `room-fill.ts`；跨楼层剪贴板 `stores/clipboard-store.ts`。
- LLM：`src/lib/llm`（两种接口：Anthropic / 任意 OpenAI 兼容端点；出口按标准 `HTTPS_PROXY` / `NO_PROXY` 逐主机决定，`src/lib/net/proxy.ts`；回复一律 `extractJsonObject`，不用 response_format）；户型图 / 物件识别在 `src/lib/ai`，路由 `api/ai/**`，未配置返回 503 `ai_not_configured`，模型侧失败 502 `ai_failed` 带 message。
- AI 设置（「管理 → AI 模型」`/admin/ai`，ADMIN；`src/lib/llm/{settings,admin,discover,connect,presets,secret}.ts`）：两个槽位 `chat`（主模型）/ `vision`（识图，没有行 = 同主模型），存 `AiModelSetting`，**库里的设置优先于 `LLM_*` env**（`resolveEffectiveAi` 纯函数）；读库结果挂 `globalThis` 缓存 5 秒、保存即失效，所以 `getProvider(slot)` / `isLLMConfigured(slot)` / `currentLLMConfig(slot)` 都是 **async**，识别用 `"vision"`。key 用 AES-256-GCM（HKDF(AUTH_SECRET)）加密，界面只给末 4 位（访客连地址都不给）；已保存的 key 只发往保存时的地址（草稿换地址必须重输 key，vision 无 key 时仅同地址借主模型的）；`presetForKey` 认出 key 前缀就连到对的服务商、绝不发给贴错的那家。服务商预设 `presets.ts`（模型 id 带日期注释，标志在 `public/providers/`，LobeHub MIT）；出站请求走 `llmFetch` 并按管理员限速；非 JSON 响应体不回显。审计 `ai.update` / `ai.remove`（不含 key）。
- 户型图快速导入：一个向导 `editor/floorplan-import/floorplan-wizard.tsx`（入口：顶栏「导入 → 导入户型图」、编辑器楼层面板、空状态；助手发来的图纸经 `editor-ui-store.startImport` 打开同一个向导）。步骤：上传（图片或 `office-floorplan` v1 导入包，`ai/floorplan-package.ts`）→ 房间 → 工位（`workstation-review.tsx`，`ai/workstations.ts` 展开 / 合并分块结果）→ 比例与生成（`scaleHintMeters`：无单位数字不当比例）→ 员工落座（`ImportWizard defaultFloorId`，`imports/parse` 给「楼层」空的行补当前楼层）。生成 = 一次 `useEditorStore.setState`（一步撤销）+ 立即保存。
- AI 助手与 MCP（`src/lib/assistant/`）：`service.ts` 是唯一一套工具（`toolSchemas` / `runAssistantTool` / `executeProposal`），助手（`api/assistant/*`，`chat.ts` 让模型每轮选一个工具，模型不能执行）与 MCP（`api/mcp`，`mcp.ts`，官方 SDK 无状态 JSON 传输）共用。写操作只出预览：`token.ts` 用 `AUTH_SECRET` 签名、绑定用户 + 参数 + 数据哈希、15 分钟；执行时 `requireOffice` 在事务内重查账号与授权、重算快照（变了 409 `preview_stale`）、可串行化事务、审计（`actorLabel`）+ 以 nonce 为 id 的回执防重放。助手路由 `gateApi({ guest: "deny" })`；顶栏「AI 助手」人人可见（app 布局算 `AssistantState`：ready / setup = 管理员未配置 → 链到 `/admin/ai` / unavailable / demo → 面板只显示一句说明、不请求助手接口）。
- MCP 令牌（「MCP 接入」`/settings/mcp`，用户菜单与 `/admin` 卡片；`mcp-tokens.ts`、`api/mcp-tokens/**`）：`esk_` + 32 字节随机，只显示一次，`McpToken` 存 SHA-256 + 末 4 位 + 创建 / 最近使用（每分钟最多写一次），撤销 = 删行，管理员 `?all=1` 看 / 撤销全部，审计 `mcp.token.create` / `revoke`。`mcpActor` 先查库里令牌再查 `MCP_CREDENTIALS`；库里没令牌且没 env 凭据时 404；访客账号 403。工具清单 `mcp-tools.ts`（`tools/list` 与页面共用）；端点地址由 `AUTH_URL` 推出（`lib/public-url.ts`，含子路径）。演示访客：AI 设置写 / 列模型 / 测试 / 连接、令牌路由一律 403，`GET /api/admin/ai` 可读但无地址与 key 末位，两个页面只读。
- 编辑器：`src/stores/editor-store.ts`（zustand + zundo，拖拽用瞬时 overrides，松手一次性 `patchMany` → 一步撤销）；保存走 `PUT /api/floors/[id]/layout { baseVersion, ops }`，`Floor.version` 乐观锁，409 `version_conflict` → 重新加载 / 强制覆盖。
- 分配模式的拖拽是自写的（`src/stores/drag-store.ts` + `use-drag-session.ts`），不是 dnd-kit：SVG 元素上 `data-seat-id`，`elementFromPoint` 找目标。
- 导入：`src/lib/import/{parse,diff,apply}.ts`，预览返回 `rows + diff.hash`，应用时事务内重算，hash 不等 → 409 `preview_stale`；错误整体阻断，警告放行。
- 子路径部署四件套都已就位：`AUTH_URL` 以 `/api/auth` 结尾、`AuthProvider basePath`、`src/lib/auth/handlers.ts` 补 basePath、客户端 `installApiBasePathFetch`；所有客户端 `fetch('/api/...')` 都走 `src/lib/api-client.ts`。
- 运行时不拉任何 CDN 资源（离线环境也能用）：字体用 `geist` 包，3D 标签用 canvas 纹理（别用 drei `<Text>` 默认字体）。
- `src/lib/env.ts` 在 `next build`（`NEXT_PHASE=phase-production-build`）时校验失败也放行占位值，构建不需要密钥；运行时严格校验。

## 测试与验证

- vitest：`tests/`（导入解析 / 差异、工号键、权限、演示模式门禁 / 限速、布局 diff、登录（密码 / 身份映射 / 设置解析 / cookie / 回跳地址）、decor 迁移、直角多边形、墙派生、房间、吸附、批量 / 编号、填充、LLM JSON、户型图整理、工位识别 / 分块合并、物件规格、物件库（规格 / 尺寸 / 2D 符号 / 安放规则 / 工位装饰，`catalog-props`）、楼梯电梯构件、3D 建造、助手预览 / 执行 / 权限、MCP 传输（真实 SDK，env 凭据与库里令牌）、AI 预设 / key 识别 / 加密 / 库优先于 env、AI 设置与令牌路由（访客拒绝、权限）。
- 本地验证 MCP：`.env.local` 设一条测试 `MCP_CREDENTIALS`，用 SDK 的 `Client` + `StreamableHTTPClientTransport` 连 `/api/mcp`（initialize → `tools/list` → `list_offices`）。
- 浏览器验证用 Claude in Chrome：**WebGL（3D 视图）在后台标签页不会绘制，截图会超时 —— 不是代码问题**；验证 3D 需要标签页在前台。后台标签页久了会被 Chrome 节流（rAF/RO 不触发、定时器一分钟一次），出现「页面无响应」先开新标签页再判断。
- 内置 React Compiler lint 规则：effect 里不要同步 setState（用派生值或 `useSyncExternalStore`），渲染期间不要读 `ref.current`。
