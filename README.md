# 座位图 · employee-seats

[English](README.en.md)

开源、可自托管的办公室座位图。每层楼是一张可编辑的蓝图：画房间、摆工位、导入花名册、把人拖到座位上；
同一份数据同时提供 2D 平面图和 3D 立体视图，任何同事登录后都能搜人、看座位。

![总览](docs/screenshots/overview.png)

| 2D 平面图 | 3D 视图 |
|---|---|
| ![2D 平面图](docs/screenshots/floor-2d.png) | ![3D 视图](docs/screenshots/floor-3d.png) |

| 编辑器 | 导入花名册 |
|---|---|
| ![编辑器](docs/screenshots/editor.png) | ![导入](docs/screenshots/import.png) |

## 功能

- **查看与搜索**：区域 → 城市 → 办公室 → 楼层；按姓名、工号或座位号全局搜索并飞行定位；部门淡色区域与图例筛选；`?seat=A12` 深链接；导出 PNG / SVG / Excel。
- **蓝图编辑器**：拖出矩形建房间、拉边拖角、拼成 L 形；墙由房间边界自动生成，相邻房间共用一面墙；门吸附在墙上可滑动、换开向；智能吸附与参考线、尺寸标注和标尺；对齐 / 分布 / 旋转 / 镜像、重新编号、按房间自动排工位、跨楼层复制粘贴；撤销重做、自动保存、多人编辑冲突保护。
- **物件库**：80 多件程序化物件——升降桌、转角沙发、休闲椅、卡座、咖啡中岛、咖啡机、会议电视、玻璃隔断、专注舱、各种绿植、吊灯、形象墙、乒乓球台…带 3D 缩略图，拖进来或点击盖章；台灯、咖啡机这类桌面物件会自动落到下面的桌面上，地毯、吊灯可以和家具叠放。「自定义物件」用几何部件拼出新物件（实时 3D 预览），保存后全楼可用、可再编辑。
- **座位分配**：把未落座的员工拖到座位上，移动、交换、释放；离职即释放座位。
- **3D 视图与 3D 编辑**：程序化工位（椅背按部门着色、在座时屏幕点亮，每张桌子上的绿植、台灯、杯子、双屏各不相同）与参数化家具、楼梯 / 电梯构件，按房间类型贴地面材质；整层实例化渲染；矮墙 / 全高 / 隐藏，左键平移、右键旋转、Q/E 转向。编辑模式同样可以切到 3D，拖出房间与区域、摆放物件，与 2D 共用自动保存和撤销。
- **显示风格**：标准蓝图、「图纸」（以导入的原图纸为底，叠加工位）和「渲染」（材质、家具俯视、电梯动画），2D / 3D / 编辑器通用。
- **花名册导入**：Excel / CSV / 直接粘贴；表头自动识别，认不出的列可以手动对应；先预览差异（新建、更新、落座、移动、释放、离职）再写入，有问题的行直接告诉你怎么改。
- **户型图导入**：上传户型图后在图上描出房间、标定比例，生成可编辑的房间、墙和门；也可以只把它当底图。配置了 AI 时可先让视觉模型识别房间、工位区和每张桌面的编号与朝向（可分块精读），校对后一步生成，再用名单按座位编号批量落座；校对结果可存成导入包换电脑继续。
- **照片生成 3D 物件**（需 AI）：上传家具照片生成参数化模型，可带反馈重新生成，生成后在物件编辑器里逐个部件调整。
- **AI 助手与 MCP**（需 AI）：右下角的「AI 助手」是一个不挡页面的浮动窗口（可拖动、改大小、收起，位置按浏览器记住），用自然语言查人和空位、调整员工信息、按部门或名单批量换楼层、导出座位表；所有改动先给出可核对的预览，确认后才执行并记审计。同一套工具也通过 MCP（`/api/mcp`）提供给 Claude、Cursor 等外部智能体。见 [AI 助手与 MCP](docs/office-import-and-assistant.md)。
- **示例办公室与使用指引**：一键加载 4 个示例办公室（7 层楼、上百个房间、近 900 件家具、300 多名员工：带形象墙的大堂、咖啡吧与中岛、游戏室、阅读角、专注舱），新用户第一次进楼层页会看到几步简短的指引，用户菜单里可随时重看。
- **中 / EN 双语**：顶栏和登录页的「中 / EN」一键切换，按浏览器记住；第一次访问跟随浏览器语言。办公室、员工、部门等名称按录入原样显示。
- **权限与审计**：超级管理员 → 管理员 → 办公室管理员 → 座位编辑 → 员工；所有改动都有审计日志。
- **离线可用**：字体随应用分发，3D 家具是程序化模型，运行时不访问任何 CDN；只有可选的 AI 与 Jboo 接入需要访问外部服务。

## 快速开始

### Docker Compose

```bash
git clone https://github.com/ejbo/employee-seats.git
cd employee-seats
echo "AUTH_SECRET=$(openssl rand -base64 32)" >> .env
docker compose up -d --build                         # http://localhost:3000
```

首次打开会引导你创建超级管理员账号。想先看效果：登录后进「管理」点「加载示例办公室」，
或者运行 `docker compose --profile demo run --rm seed`。

应用容器启动时会自动执行数据库迁移；数据库数据和上传文件分别保存在 `db-data`、`uploads` 两个卷里。
部署到子路径（如 `https://example.com/seats`）时，在 `.env` 里设置 `NEXT_BASE_PATH=/seats` 与
`AUTH_URL=https://example.com/seats/api/auth` 后重新 `docker compose up -d --build`。

### 本地开发

需要 Node.js 22、pnpm 11 和 PostgreSQL 16+。

```bash
pnpm install
cp .env.example .env.local     # 填 DATABASE_URL、AUTH_SECRET
pnpm db:migrate
pnpm db:seed                   # 可选：示例办公室（可重复执行；--remove 移除）
pnpm dev                       # http://localhost:3000，首次打开创建超级管理员
```

想跳过建号：在 `.env.local` 里设 `ENABLE_DEV_LOGIN=true`、`AUTH_LOCAL=false`、`SUPER_ADMIN_EMAILS=admin@example.com`，
然后用开发登录输入 `admin@example.com`。更多开发说明见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 配置

所有配置都通过环境变量完成，完整列表和说明见 [`.env.example`](.env.example)。

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | PostgreSQL 连接串，带 `?schema=employee_seats` |
| `AUTH_SECRET` | 会话密钥，`openssl rand -base64 32`；设定后保持不变 |
| `AUTH_URL` | 应用的公开地址；子路径部署时以 `/api/auth` 结尾 |
| `NEXT_BASE_PATH` | 子路径（构建期变量，如 `/seats`），改动后需重新构建 |
| `UPLOAD_DIR` | 底图、物件缩略图等上传文件目录 |
| `FRAME_ANCESTORS` | 允许用 iframe 嵌入本应用的站点（空格或逗号分隔的来源） |
| `DEMO_MODE` | 公开演示模式（见下文），默认关闭 |

**登录**（可同时启用多种，登录页只显示已启用的）

| 方式 | 变量 |
|---|---|
| 本地账号（邮箱 + 密码，默认开启） | `AUTH_LOCAL`；`AUTH_ALLOW_SIGNUP` 控制自助注册（默认关闭）；`AUTH_ALLOWED_EMAIL_DOMAINS` 限制邮箱域名 |
| OpenID Connect（Keycloak、Authentik、Okta、Microsoft Entra ID、Google Workspace…） | `OIDC_ISSUER` `OIDC_CLIENT_ID` `OIDC_CLIENT_SECRET` `OIDC_DISPLAY_NAME`，可选 `OIDC_EMPLOYEE_NO_CLAIM` |
| Jboo（见下文） | `JBOO_URL` `JBOO_APP_ID`，可选 `JBOO_SECRET_KEY` |
| 开发登录（仅本地开发，生产环境无效） | `ENABLE_DEV_LOGIN=true` |
| 自动成为超级管理员的邮箱 | `SUPER_ADMIN_EMAILS`（逗号分隔） |

登录账号按工号或邮箱自动关联到花名册里的员工。

**AI（可选）**：只在一个地方配置：顶栏主题切换旁的「AI 模型」。管理员在那里选服务商、粘贴 API key 即可，不用改配置、不用重启；
其他登录用户在同一个对话框里只读地看到正在用哪家、哪个模型（看不到地址与 key）。
列表里有 OpenAI、Claude、Gemini、DeepSeek、通义千问、智谱 GLM、Kimi、豆包，「更多」里有 Grok、OpenRouter、Mistral、Groq、
Z.ai、MiniMax、硅基流动、Meta 和本机的 Ollama / LM Studio / vLLM，也可以接自定义的 OpenAI / Anthropic 兼容端点；
贴错行的 key 会自动连到它所属的服务商。主模型之外可以另设一个能看图的「识图模型」给户型图 / 照片识别用（默认同主模型；
主模型已知不能看图时对话框里会提示）。
key 用 AES-256-GCM 加密存库（密钥由 `AUTH_SECRET` 派生），页面上只显示末 4 位。

页面上没有设置时，退回环境变量（适合用配置文件管理的部署）；页面上的设置优先：

| 提供方 | 示例 |
|---|---|
| OpenAI | `LLM_PROVIDER=openai-compatible` `OPENAI_API_KEY=…`（`LLM_MODEL` 默认 `gpt-5.6-sol`） |
| Anthropic | `LLM_PROVIDER=anthropic` `ANTHROPIC_API_KEY=…` |
| 任意 OpenAI 兼容服务（vLLM、Ollama、LiteLLM、企业网关） | `LLM_PROVIDER=openai-compatible` `LLM_BASE_URL=…/v1` `LLM_API_KEY=…` `LLM_MODEL=<支持图片输入的模型>` |

都不配置时，户型图和物件走手动流程；用到 AI 的地方（AI 助手窗口、户型图识别、「从照片生成」）只显示一句话，
提醒去顶栏「AI 模型」里设置（点它打开同一个对话框）。旧的 `/admin/ai` 链接会跳回应用并打开这个对话框。

**MCP（可选）**：在代码 / 环境变量里配置，界面上没有令牌页。在部署目录运行

```bash
pnpm mcp:token -- --user admin@example.com            # 已有 MCP_CREDENTIALS 时加 --existing 合并
```

生成一个令牌（只显示这一次）、要写进环境变量的 `MCP_CREDENTIALS`（只含 SHA-256 与用户 id），以及 Claude Code
（`claude mcp add --transport http …`）、Claude Desktop、Cursor 的配置；写好后重启生效。令牌代表所选用户，权限与停用状态实时生效；
撤销 = 从 `MCP_CREDENTIALS` 删掉那一条。没设置时端点关闭（404）；有浏览器 Origin 的客户端还需要 `MCP_ALLOWED_ORIGINS`。
见 [AI 助手与 MCP](docs/office-import-and-assistant.md#mcp)。

## 在 Jboo 里使用

座位图也可以作为 [Jboo](https://jboo.ca) 上的应用运行：在 Jboo 桌面版和网页版里打开即登录、主题跟随 Jboo，
自己的站点上多一个「使用 Jboo 登录」。一条命令登记应用并写好配置：

```bash
JBOO_PASSWORD=<开发者账号密码> pnpm jboo:setup --jboo https://jboo.example.com --login <开发者账号>
```

不设置 `JBOO_*` 时没有任何影响。细节见 [docs/jboo.md](docs/jboo.md)。

## 公开演示

`DEMO_MODE=true` 把实例变成免登录的公开演示：访客打开就以共享的「访客」身份进入，可以查看、分配座位、编辑布局、
导入名单、新建办公室和自定义物件（手动描摹户型图、生成房间、编辑、落座都在浏览器里算，不受影响）；
账号与授权管理、服务器的 AI 设置、MCP、删除示例办公室等操作在服务端拒绝。

演示里的 AI 由 `DEMO_AI` 决定：

- `off`（默认）：公开演示不运行 AI。访客照样看得到顶栏「AI 模型」、右下角的 AI 助手和各处的 AI 按钮，点开只有一句
  「公开演示不运行 AI，可下载源码自行部署」（链接到本仓库）；所有 AI 路由、识别、助手和 MCP 在服务端拒绝访客，
  访客带来的 key 一概不读。
- `byok`：访客在顶栏「AI 模型」里粘贴自己的 key（只在这一处），key 只存在访客自己的浏览器里，每次请求随请求头带来、
  服务器用完即弃（不存库、不记日志），只连预设服务商的官方地址，服务器配置的模型从不给访客用；访客的 AI 调用按 IP
  每小时限次（`DEMO_AI_CALLS_PER_HOUR`，默认 30），全站同时进行的另有上限（`DEMO_AI_MAX_CONCURRENT`，默认 2，
  满了提示「正忙，请稍后再试」）。

访客请求按 IP 限速，
上传 / 导入 / 新建数量有更小的上限，`pnpm demo:reset`（建议每晚定时运行）删掉访客建的数据并恢复示例办公室。
管理员从 `/auth/login?owner` 用本地账号登录。`FRAME_ANCESTORS` 允许其他站点用 iframe 嵌入。细节见
[部署指南](docs/deploy.md#9-演示模式公开展示)。

## 花名册导入模板

在楼层页点「导入」→「下载名单模板」。列：
`座位编号 | 工号 | 姓名 | 部门 | 备注 | 楼层 | 团队 | 职位 | 邮箱 | 电话 | 状态`，顺序不限，表头叫法不同也可以在导入时手动对应。
工号是员工的唯一身份；同一座位编号在多个楼层出现时需填「楼层」；`状态=离职` 表示离职并释放座位；只有座位编号的一行表示清空该座位。
导出的座位表与导入使用同一套表头，可以导出 → 修改 → 再导入。

## 文档

- [部署指南](docs/deploy.md)：反向代理、子路径、HTTPS、升级
- [架构说明](docs/architecture.md)：数据模型、地图约定、编辑器、3D 与 AI 设计
- [户型图快速导入、AI 助手与 MCP](docs/office-import-and-assistant.md)
- [接入 Jboo](docs/jboo.md)
- [贡献指南](CONTRIBUTING.md) · [安全策略](SECURITY.md)

## 技术栈

Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · Prisma 7 + PostgreSQL · Auth.js v5 ·
SVG 编辑器（zustand + zundo）· react-three-fiber / three.js · exceljs

## 许可

[MIT](LICENSE)。第三方组件与素材（Geist 字体 OFL、three.js MIT、MCP TypeScript SDK MIT 等）见
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
