# 座位图 · employee-seats

**中文** · [English](README.en.md)

开源、可自托管的现代化办公室空间与工位管理系统。每层楼都是一张实时可编辑的数字蓝图：支持**户型图一键导入与 AI 识别渲染**、**2D / 3D 联动户型与物件编辑**、**拍照生成参数化 3D 家具**，以及通过**内置 AI 助手与标准 MCP 协议**用自然语言查询、调整、批量搬迁员工与工位。任何同事登录后都能全局搜人、看座位、分享深链接。

![总览](docs/screenshots/overview.png)

| 2D 标准蓝图 | 2D 材质渲染平面图 |
|---|---|
| ![2D 平面图](docs/screenshots/floor-2d.png) | ![2D 渲染平面图](docs/screenshots/floor-render.png) |

| 3D 立体视图 | 花名册差异导入 |
|---|---|
| ![3D 视图](docs/screenshots/floor-3d.png) | ![导入花名册](docs/screenshots/import.png) |

---

## 核心亮点

### 1. 户型图直接导入，自动识别生成渲染后的平面图与 3D 空间

上传原始建筑图纸、物业平面图或装修图（PNG / JPG / WebP），即可快速把静态图片变成**可编辑、可渲染、可分配工位**的结构化楼层数据：

- **AI 视觉自动识别**：一次识别出房间轮廓与类型（会议室、茶水间、储物间、开放办公区等）、门洞位置、比例尺标注，以及开放区每张工位的桌面位置、朝向与座位编号；开启「**分块精读工位编号**」还会额外读取 4 块重叠高清切片并自动去重合并，密集小字工位图也能准确读出。
- **磁性吸附校对与真实比例标定**：识别后可在底图上拖拽顶点校对（自动磁性吸附图纸线条），规则工位组支持按行列一键重排填号；直接选用图上的尺寸标注（如 `24.0 m`，支持米 / 英尺英寸换算）或拉线标定真实比例，一步生成并支持整次一键撤销。
- **三种显示风格 + 3D 即时渲染**：生成后的楼层无需额外建模，即可在 **标准蓝图**、**图纸模式**（原图纸去色增强垫底 + 叠加工位）与 **渲染模式**（按房间类型铺设木地板 / 地砖 / 地毯矢量材质、墙体环境光遮蔽与阴影、家具俯视投影、电梯动画）之间自由切换，并同步生成可漫游的 **3D 立体楼层**。
- **跨设备导入包与无 AI 兜底**：校对进度可导出为 `.json` 导入包（`office-floorplan` v1）换电脑或楼层继续；未配置 AI 时同样支持在图纸上手动描摹房间与门，或直接作为比例底图使用。

| 户型图识别与校对向导 | 识别生成后的渲染平面图 |
|---|---|
| ![户型图导入向导](docs/screenshots/floorplan-import.png) | ![渲染平面图](docs/screenshots/floor-render.png) |

> **典型流程示例**：
> 1. 在楼层页点击 **导入 → 导入户型图**，拖入物业给的 `3F-CAD.png`，补充说明填 `“浅灰色是走廊，左侧工位 A 区、右侧 B 区”`，点击 **AI 识别房间与工位**。
> 2. 在「房间」与「工位」步骤微调门扇或模糊编号，在「比例与生成」选择图上识别出的 `24.0 m` 尺寸标注，点击 **生成到楼层** —— 房间、墙体、门与 24 个编号工位一次落成。
> 3. 紧接着在第五步上传 `座位编号,工号,姓名,部门` 表格，全层员工按座位号自动批量落座。

---

### 2. 可编辑的办公室户型、工位与 80+ 物件库（2D / 3D 双视图互通）

无需 CAD 基础，像拼积木一样搭建与维护整栋办公楼的房间格局、部门区域和办公设施：

- **智能房间与派生墙体**：拖拽矩形建房间、拉边拖角调整尺寸、多个矩形拼成 L 形或异形直角多边形；墙体由房间边界自动派生，相邻房间自动共用一面墙；门自动吸附在墙段上，可沿墙滑动、一键切换内外开向与铰链方向。
- **专业排版工具**：标尺、实时尺寸面积标注、智能对齐参考线（按住 `⌥` 临时关闭吸附、`⇧` 锁轴）；多选对齐、等距分布、旋转、镜像、按行列生成工位阵列、按房间自动排满工位、批量重新编号、跨楼层复制粘贴；全操作撤销重做、自动保存与乐观锁多人冲突保护。
- **80+ 程序化物件与智能安放规则**：内置升降桌、L 形工位、长条工位、转角沙发、卡座、咖啡中岛、意式咖啡机、专注舱、电话亭、会议电视、白板、形象墙、乒乓球台、桌上足球、琴叶榕、散尾葵、条形吊灯等 80 余种带 3D 缩略图的物件。桌面物件（咖啡机、台灯、双屏显示器、花瓶）自动抬升落到下方的台面或桌面上，地毯与吊灯可与家具自然叠放。
- **2D 与 3D 同源编辑**：编辑模式下可随时切到 **3D 视图**，直接在三维空间里拖出房间、摆放物件、切换矮墙 / 全高墙 / 隐藏墙体，与 2D 编辑器共用同一份状态、自动保存与撤销栈。

| 2D 蓝图编辑器与物件库 | 3D 立体楼层与细节陈设 |
|---|---|
| ![蓝图编辑器](docs/screenshots/editor.png) | ![3D 楼层视图](docs/screenshots/floor-3d.png) |

---

### 3. 接入 AI 助手与 MCP，用自然语言查询、修改、调配员工及工位

系统内置**不遮挡页面的浮动 AI 助手窗口**，并通过标准 **Model Context Protocol（MCP，`/api/mcp`）** 将同一套工具开放给 **Claude Code、Claude Desktop、Cursor** 等外部智能体：

- **浮动窗口伴随操作**：右下角唤起，无背景遮罩，可自由拖动、缩放或收起成标题条，边看地图边对话。
- **先预览、确认后执行的安全机制**：所有写操作（改员工资料、分配工位、整部门跨楼层搬迁、导入户型）**模型只能生成签名预览卡片，绝不能直接改库**。预览绑定当前用户、参数与数据快照哈希（15 分钟有效）；点击确认后在数据库**可串行化事务**内二次校验权限与最新快照、防重放写入审计日志，且搬迁从不强行挤走已有员工。

![AI 助手与批量搬迁预览](docs/screenshots/assistant-mcp.png)

#### 自然语言指令示例（内置 AI 助手与外部 MCP 客户端通用）

- **日常查询与找空位（只读直答）**
  - `“查一下上海总部大厦 2F 目前有哪些空闲工位？”`
  - `“平台研发部的人都坐在哪几层？帮我找一下工号 9100015 的座位号。”`
- **员工信息修改与工位调整（生成变更预览 → 确认执行）**
  - `“把工号 9100278 的职位改为销售总监，保留原座位 A01。”`
  - `“新增员工周雨航（工号 9200101，销售部，客户经理），安排到销售中心 12F 的 A04 工位。”`
- **按部门或名单跨楼层 / 跨办公室批量搬迁**
  - `“把总部大厦 2F 的测试质量部整组搬到研发中心 5F，按自然编号匹配空位。”`
  - `“把工号 9100021、9100022、9100025 三位同事搬到 3F 的 C01、C02、C03 工位。”`
- **文件驱动与报表导出**
  - 直接在助手窗口拖入 `.xlsx` / `.csv` 花名册：`“按这份表格预览本层工位调整”`（服务端处理全量行，不截断）。
  - 直接拖入户型图图片：`“这是新租的 8F 平面图，帮我识别房间和工位”`（自动跳转对应楼层打开识别向导）。
  - `“导出总部大厦 2F 的座位表 Excel”`（直接生成可下载的 `.xlsx` 文件，且导出的表头可修改后原样导回）。

#### 外部智能体接入 MCP 示例

在部署目录运行一条命令生成仅显示一次的令牌（服务端只存 SHA-256 哈希，权限实时跟随所绑定账号）：

```bash
pnpm mcp:token -- --user admin@example.com
```

将输出的 `MCP_CREDENTIALS` 写入环境变量并重启服务后，即可在 **Claude Code** 或 **Cursor** 中直接连接：

```bash
# Claude Code 一键添加
claude mcp add --transport http employee-seats https://seats.example.com/api/mcp \
  --header "Authorization: Bearer esk_your_generated_token"
```

```json
// Cursor (~/.cursor/mcp.json)
{
  "mcpServers": {
    "employee-seats": {
      "url": "https://seats.example.com/api/mcp",
      "headers": {
        "Authorization": "Bearer esk_your_generated_token"
      }
    }
  }
}
```

MCP 暴露的完整业务工具清单（详见 [AI 助手与 MCP 文档](docs/office-import-and-assistant.md)）：
`list_offices` · `find_employees` · `list_seats` · `recognize_floorplan` · `preview_layout` · `preview_roster` · `preview_roster_file` · `preview_move` · `export_seats` · `execute_proposal`。

---

### 4. 拍照导入现实物品，生成参数化 3D 模型并全场景渲染

办公室里有特殊款式的家具、设备或文化摆件不在内置物件库里？拍张照片即可把它变成 2D / 3D 通用的标准构件：

- **照片 → 参数化 3D 规格（`ObjectSpec`）**：在编辑器物件库点击「**从照片生成**」，上传实拍图或产品图，视觉模型会自动拆解出几何部件组合（方块、圆角块、圆柱、锥台、球体）、长宽高比例与语义材质色（木纹、软垫、金属、石材、玻璃、发光灯具等），实时生成 3D 立体预览与 2D 俯视轮廓。
- **自然语言迭代 + 逐部件精修**：支持用一句话补充要求重新生成，也可以切换到「部件」面板对任意部件的尺寸、坐标、转角和配色逐一微调。
- **一次保存，全楼层多风格同步渲染**：保存到物件库后，该物件自动出现在自定义分类中，摆上任意楼层即可同时参与 **3D 实例化渲染**、**2D 渲染模式的俯视投影**、**3D 缩略图生成**与叠放碰撞检查 —— 全程纯参数化几何，无需管理庞大的 `.glb` 文件或外部 CDN。

![从照片生成 3D 物件](docs/screenshots/photo-object.png)

> **拍照生成提示词示例**：
> - 上传休闲椅照片 + `“胡桃木木框扶手，焦糖色皮质坐垫与靠背，宽 80cm”`
> - 上传咖啡吧设备照片 + `“1.5m 宽浅橡木咖啡柜，台面带银色双头意式咖啡机”`
> - 上传机房设备或展台照片 + `“黑色双门服务器机柜，正面带蓝色状态指示灯，高 2m”`

---

## 更多实用特性

- **中 / EN 双语实时切换**：顶栏与登录页一键切换中文 / 英文（首次访问自动跟随浏览器语言，选择按浏览器记住）。内置的 **4 个示例办公室**（上海总部大厦、杭州研发中心、深圳销售中心、新加坡办公室，共 7 层楼、100+ 房间、近 900 件家具、330+ 名员工）的办公室、城市、区域、房间、部门及人员信息均支持**随用户语言自动切换中英文显示**；用户自行录入的真实办公室与花名册数据则保持原样显示。
- **拖拽式座位分配**：分配模式下将未落座员工直接拖上空工位；在座员工拖到另一张工位即可一键移动或与对方交换座位；员工标记离职时自动释放工位。
- **全局搜索与深链接**：`⌘K` / `Ctrl+K` 按姓名、工号、座位号或办公室跨语言搜索，点击结果自动平滑飞行定位并高亮座位；支持 `?seat=A12`、`?view=3d`、`?style=render` URL 深链接直接分享给同事。
- **花名册导入与往返编辑**：支持 Excel / CSV 上传或从电子表格直接粘贴；中英文表头自动识别，未知列名可手动映射；导入前逐行预览新建、更新、落座、移动、释放与离职差异；导出的 Excel 座位表可修改后直接再导入。
- **细粒度权限与完整审计**：`超级管理员 → 管理员 → 办公室管理员 → 座位编辑 → 普通员工` 五级权限体系；座位分配、布局保存、名单导入、AI 预览执行与权限变更均记录完整审计日志。
- **纯离线内网可用**：Geist 字体随应用打包，3D 家具与贴图全部程序化生成，运行时不请求任何外部 CDN；除可选的 AI 模型与 Jboo 登录外，可在完全隔离的内网环境中独立运行。

---

## 快速开始

### Docker Compose（推荐）

```bash
git clone https://github.com/ejbo/employee-seats.git
cd employee-seats
echo "AUTH_SECRET=$(openssl rand -base64 32)" >> .env
docker compose up -d --build                         # 访问 http://localhost:3000
```

首次打开会引导创建超级管理员账号。想立即体验完整效果：登录后进入「**管理**」点击「**加载示例办公室**」，或运行：

```bash
docker compose --profile demo run --rm seed
```

应用容器启动时会自动执行数据库迁移；数据库文件与上传文件分别持久化在 `db-data`、`uploads` 卷中。
若需部署在子路径（如 `https://example.com/seats`），在 `.env` 中设置 `NEXT_BASE_PATH=/seats` 与 `AUTH_URL=https://example.com/seats/api/auth` 后重新执行 `docker compose up -d --build`。

### 本地开发

环境要求：Node.js 22+、pnpm 11、PostgreSQL 16+。

```bash
pnpm install
cp .env.example .env.local     # 填写 DATABASE_URL 与 AUTH_SECRET
pnpm db:migrate
pnpm db:seed                   # 可选：加载双语示例办公室（幂等可重复运行；加 --remove 移除）
pnpm dev                       # http://localhost:3000，首次打开创建超级管理员
```

本地快速跳过建号：在 `.env.local` 中设置 `ENABLE_DEV_LOGIN=true`、`SUPER_ADMIN_EMAILS=admin@example.com`，即可在登录页通过「开发登录」一键进入超管账号。更多说明见 [CONTRIBUTING.md](CONTRIBUTING.md)。

---

## 配置说明

所有配置通过环境变量管理，完整说明见 [`.env.example`](.env.example)，部署前可运行 `pnpm preflight` 做连通性与配置自检。

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | PostgreSQL 连接串（含 `?schema=employee_seats`） |
| `AUTH_SECRET` | 会话与密钥加密主密钥（`openssl rand -base64 32`），设定后请保持稳定 |
| `AUTH_URL` | 应用公开访问地址；子路径部署时以 `/api/auth` 结尾 |
| `NEXT_BASE_PATH` | 子路径前缀（构建期变量，如 `/seats`），修改后需重新 build |
| `UPLOAD_DIR` | 户型底图等上传文件的存储目录 |
| `FRAME_ANCESTORS` | 允许通过 `<iframe>` 嵌入本应用的来源域名（空格或逗号分隔） |
| `DEMO_MODE` | 公开免登录演示模式开关（默认 `false`，见下文） |

### 登录方式（可同时启用多种）

| 方式 | 环境变量 |
|---|---|
| 本地账号（邮箱 + 密码，默认开启） | `AUTH_LOCAL`；`AUTH_ALLOW_SIGNUP` 控制自助注册；`AUTH_ALLOWED_EMAIL_DOMAINS` 限制邮箱域名 |
| OpenID Connect（Keycloak、Authentik、Okta、Entra ID、Google Workspace 等） | `OIDC_ISSUER` `OIDC_CLIENT_ID` `OIDC_CLIENT_SECRET` `OIDC_DISPLAY_NAME`，可选 `OIDC_EMPLOYEE_NO_CLAIM` |
| Jboo 平台集成 | `JBOO_URL` `JBOO_APP_ID`，可选 `JBOO_SECRET_KEY`（详见 [docs/jboo.md](docs/jboo.md)） |
| 开发登录（仅非生产环境生效） | `ENABLE_DEV_LOGIN=true` |
| 自动授予超级管理员的邮箱 | `SUPER_ADMIN_EMAILS`（逗号分隔） |

登录账号会按工号或邮箱自动与花名册中的员工记录关联。

### AI 模型配置（可选）

AI **只在顶栏主题按钮旁的「AI 模型」一处配置**：管理员选择服务商并粘贴 API Key 即刻生效，无需改配置文件、无需重启；其他登录用户在同一对话框只读查看当前生效的服务商与模型（绝不暴露地址和 Key）。

- **内置预设**：OpenAI、Claude、Gemini、DeepSeek、通义千问（Qwen）、智谱 GLM、Kimi、豆包，以及 Grok、OpenRouter、Mistral、Groq、Z.ai、MiniMax、硅基流动、Meta 与本机 Ollama / LM Studio / vLLM，同时支持任意自定义 OpenAI / Anthropic 兼容端点（贴错服务商行的 Key 会自动识别归属）。
- **主模型 + 识图模型双槽位**：可单独为户型图 / 照片识别指定视觉模型（默认复用主模型；主模型不支持看图时界面自动提示）。API Key 经 `AUTH_SECRET` 派生的 AES-256-GCM 加密落库，界面仅展示末 4 位。
- **环境变量兜底**：界面未保存设置时回退读取 `LLM_PROVIDER`、`OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`（界面设置优先）。均未配置时，户型图描摹与自定义物件仍可纯手动使用。

---

## 公开演示模式（Demo Mode）

设置 `DEMO_MODE=true` 可将实例变为免登录的公开在线体验环境：访客打开即以受限共享身份进入，可体验双语切换、分配座位、编辑 2D/3D 布局、手动描摹户型图、导入名单、新建办公室与自定义物件；账号权限管理、服务端 AI 配置、MCP 以及删除内置示例办公室等操作在服务端严格拒绝。配合定时任务每晚运行 `pnpm demo:reset` 即可清理访客新建数据并原地恢复示例办公室。

演示环境下的 AI 策略由 `DEMO_AI` 控制：
- `off`（默认）：公开演示不运行 AI，服务端拒绝所有访客 AI 请求且不读取任何客户端 Key。
- `byok`（自带 Key）：访客可在顶栏「AI 模型」填入自己的 API Key（仅保存在访客浏览器本地，随单次请求头发送，服务端用完即弃、不落库不记日志，且仅允许连接预设服务商官方 HTTPS 地址，支持按 IP 每小时限额 `DEMO_AI_CALLS_PER_HOUR` 与全站并发上限 `DEMO_AI_MAX_CONCURRENT`）。

---

## 花名册导入模板

在任意楼层页点击「**导入 → 下载名单模板**」即可获取带本办公室座位清单的 Excel 模板（模板语言跟随当前界面语言，导入时中英文表头均自动兼容）：

`座位编号 | 工号 | 姓名 | 部门 | 备注 | 楼层 | 团队 | 职位 | 邮箱 | 电话 | 状态`

- **工号**是员工唯一标识；同一座位编号在多层出现时填写「楼层」区分。
- `状态=离职`（或 `Left`）自动标记离职并释放其座位；整行只填 `座位编号` 表示清空该座位。
- 导出的座位表与导入使用完全一致的字段体系，支持 **导出 Excel → 批量修改 → 重新导入** 无损往返。

---

## 文档索引

- [部署指南](docs/deploy.md)：Docker / 原生部署、反向代理、子路径、HTTPS、升级与演示模式
- [架构说明](docs/architecture.md)：数据模型、地图几何约定、编辑器、3D 渲染与 AI / MCP 安全设计
- [户型图快速导入、AI 助手与 MCP](docs/office-import-and-assistant.md)
- [接入 Jboo](docs/jboo.md)
- [贡献指南](CONTRIBUTING.md) · [安全策略](SECURITY.md)

## 技术栈

Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · Prisma 7 + PostgreSQL · Auth.js v5 · SVG 编辑器（zustand + zundo）· react-three-fiber / three.js · Model Context Protocol SDK · exceljs

## 开源许可

[MIT](LICENSE)。第三方开源组件与字体许可（Geist 字体 OFL、three.js MIT、MCP TypeScript SDK MIT、LobeHub Provider Icons MIT 等）详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
