# 部署（systemd + nginx）

本文是在一台 Linux 主机上直接运行的做法：Node 进程由 systemd 托管，nginx 做 TLS 与反向代理，数据放在 PostgreSQL。
两种形态，代码不用改：

| 形态 | 访问地址 | `NEXT_BASE_PATH` | `AUTH_URL` | nginx 示例 |
|---|---|---|---|---|
| 独立域名 | `https://seats.example.com/` | 不设置 | `https://seats.example.com` | `deploy/employee-seats.root.nginx.conf` |
| 子路径（与其他应用共用域名） | `https://www.example.com/seats/` | `/seats` | `https://www.example.com/seats/api/auth` | `deploy/employee-seats.nginx.conf` |

## 0. 前置

- Node ≥ 20、pnpm、PostgreSQL ≥ 14。
- 仓库放在 `/opt/employee-seats` 之类 nginx 能读到的目录（放在 `$HOME` 下常因目录权限 700 导致静态资源 403）。
- 建库与 schema（表都在独立 schema `employee_seats` 里，可以和别的应用共用一个库）：

  ```sql
  CREATE DATABASE seats;
  \c seats
  CREATE SCHEMA IF NOT EXISTS employee_seats AUTHORIZATION <app_role>;
  ```

## 1. 环境变量（`.env`，chmod 600，不进 git）

从 `.env.example` 复制，至少填：

```
DATABASE_URL="postgresql://USER:PASS@127.0.0.1:5432/seats?schema=employee_seats&connection_limit=10"
AUTH_SECRET=<openssl rand -base64 32>
AUTH_URL=https://seats.example.com            # 子路径部署：https://www.example.com/seats/api/auth
```

登录方式（可同时开多种，登录页只显示开启的）：

- **本地账号**（默认开启，`AUTH_LOCAL=true`）：邮箱 + 密码。首次打开应用会进入 `/auth/setup` 创建第一个超级管理员；
  之后由管理员在「管理 → 用户与权限」里新建账号、重置密码。自助注册默认关闭（`AUTH_ALLOW_SIGNUP=true` 打开，
  建议同时用 `AUTH_ALLOWED_EMAIL_DOMAINS` 限定邮箱域名）。
- **OIDC 单点登录**：设置 `OIDC_ISSUER`、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET`，按钮文字用 `OIDC_DISPLAY_NAME`。见第 5 节。
- 只用 OIDC 时可设 `AUTH_LOCAL=false`；这时没有 `/auth/setup`，务必在 `SUPER_ADMIN_EMAILS` 里写上至少一个管理员邮箱。

`ENABLE_DEV_LOGIN` 只用于本地开发，生产环境保持关闭（`NODE_ENV=production` 时即使打开也不会生效）。

`NEXT_BASE_PATH` 是构建期变量，不放 `.env`：构建命令和 systemd 单元里各设一次，两边必须一致。

## 2. 构建与迁移

```bash
pnpm install --frozen-lockfile
pnpm db:deploy                       # prisma migrate deploy
pnpm build                           # 子路径：NEXT_BASE_PATH=/seats pnpm build（会先 prisma generate）
pnpm preflight                       # 全绿再继续；会打印 OIDC 回调地址
```

`next build` 不连数据库、不需要真实密钥，CI / 镜像构建里可以不提供 `.env`。

## 3. systemd

```bash
sudo useradd --system --home /opt/employee-seats seats     # 或沿用已有账号
sudo cp deploy/employee-seats.service /etc/systemd/system/
# 改 User/Group、WorkingDirectory、ExecStart 里的 node 路径（`which node`）；独立域名部署删掉 NEXT_BASE_PATH 那一行
sudo systemctl daemon-reload && sudo systemctl enable --now employee-seats
curl -sI http://127.0.0.1:3200/auth/login                  # 子路径：/seats/auth/login，应为 200
```

需要额外信任的 CA（内部 IdP、自建模型网关、会重签证书的代理）用 `NODE_EXTRA_CA_CERTS`，必须写在 systemd 单元里而不是 `.env`。

## 4. nginx

- 独立域名：`deploy/employee-seats.root.nginx.conf` 放进 `conf.d/`，改域名、证书与 `alias` 里的仓库路径。
- 子路径：`deploy/employee-seats.nginx.conf` 的 PART A 放 `http{}`，PART B 放该域名的 `server{}`，且在兜底 `location /` 之前。

`sudo nginx -t && sudo nginx -s reload`。验证：登录页 200，页面里的静态资源都在 `/_next/static/`（子路径为 `/seats/_next/static/`）下。

## 5. OIDC（Keycloak / Authentik / Okta / Entra ID / Google Workspace …）

在身份提供方新建一个「Web / confidential」客户端：

- 回调地址：`<AUTH_URL 的 /api/auth>/callback/oidc`，即
  独立域名 `https://seats.example.com/api/auth/callback/oidc`，子路径 `https://www.example.com/seats/api/auth/callback/oidc`。
- 授权类型：authorization code（应用使用 PKCE + state）；scope `openid profile email`（可用 `OIDC_SCOPE` 改）。
- `OIDC_ISSUER` 必须与 `<issuer>/.well-known/openid-configuration` 里的 `issuer` 逐字一致（含结尾斜杠），例如
  Keycloak `https://sso.example.com/realms/example`、Entra ID `https://login.microsoftonline.com/<tenant-id>/v2.0`、
  Google `https://accounts.google.com`。`pnpm preflight` 会检查这一点。
- 想把登录账号自动关联到花名册员工：让 IdP 在 ID Token 里带上工号 claim，并设置 `OIDC_EMPLOYEE_NO_CLAIM`
  （否则按邮箱关联）。
- 公共客户端（无 secret）可以不设 `OIDC_CLIENT_SECRET`，此时只用 PKCE。

账号对应规则：同一个 IdP 用户（`sub`）始终对应同一个账号；第一次登录时若已有同邮箱的账号（例如管理员提前授权过的占位账号、
或本地账号），就沿用那个账号并绑定。首次登录自动建号受 `AUTH_ALLOWED_EMAIL_DOMAINS` 限制。

## 6. 出口代理与 AI（可选）

- 服务器只能经代理访问外网时，在 systemd 单元里设置 `HTTPS_PROXY` 与 `NO_PROXY`；应用对 OIDC 和 LLM 请求逐主机决定是否走代理
  （`NO_PROXY` 里的主机、本机与私有网段直连）。
- AI（AI 助手、识别户型图、照片生成物件）只在一个地方配置：顶栏主题切换旁的「AI 模型」。管理员登录后在那里选服务商、粘贴 API key 即可，
  国内外主流服务商（OpenAI、Claude、Gemini、DeepSeek、通义千问、智谱、Kimi、豆包、MiniMax、硅基流动、OpenRouter…）、
  本机 Ollama / LM Studio / vLLM 与自定义 OpenAI / Anthropic 兼容端点都在列表里；可另设一个能看图的「识图模型」（默认同主模型）。
  其他登录用户打开同一个对话框只读：看到正在用哪家、哪个模型，看不到地址与 key。
  key 用 AES-256-GCM 加密存库（密钥由 `AUTH_SECRET` 派生），保存后立即生效、不用重启。
  **更换 `AUTH_SECRET` 会让已保存的 key 无法解密**，需要在「AI 模型」里重新输入。
- 也可以继续用 `LLM_*` 环境变量（见 `.env.example`）：界面里没有设置时才用环境变量，界面里的设置优先。
  两者都没有时户型图与物件退化为手动；右下角的「AI 助手」窗口、户型图识别与「从照片生成」里只有一句话，提醒去顶栏「AI 模型」
  里设置（点它打开同一个对话框）。旧的 `/admin/ai` 链接会跳回应用并打开这个对话框。
- MCP（`POST /api/mcp`）在环境变量里配置，界面上没有令牌页。在部署目录运行
  `pnpm mcp:token -- --user <邮箱或用户 id>`（已有 `MCP_CREDENTIALS` 时加 `--existing` 合并；数据库连不上时 `--offline` 加用户 id），
  它打印一个只显示一次的令牌、要写进环境变量的 `MCP_CREDENTIALS`（只有 SHA-256 与用户 id）和客户端配置；写好后重启。
  没设置 `MCP_CREDENTIALS` 时端点 404。端点地址由 `AUTH_URL` 推出（子路径部署时自动带上子路径）。
  配置步骤见 [户型图快速导入、AI 助手与 MCP](office-import-and-assistant.md#mcp)。
  反向代理不要缓存或改写这个路径，请求体可能较大（上传图纸 / 名单的 base64），代理的请求体上限按 `MAX_UPLOAD_MB` 留余量。

## 7. 常见故障

| 现象 | 原因 |
|---|---|
| `UnknownAction: Cannot parse action at /api/auth/...` | 构建时没带 `NEXT_BASE_PATH`，或子路径部署的 `AUTH_URL` 没以 `/api/auth` 结尾 |
| 登录后落到宿主根路径（别的应用） | nginx `proxy_pass` 带了尾斜杠，或改了 `NEXT_BASE_PATH` 后没有重新 build |
| `InvalidCheck: state value could not be parsed` | 登录是从另一个主机名（旧域名 / IP）发起的；让 nginx 把别名 301 到 `AUTH_URL` 的主机 |
| IdP 报 redirect_uri 不匹配 | 回调地址是 http（缺 `X-Forwarded-Proto`）或与登记的不一致；看 `pnpm preflight` 打印的地址 |
| 登录页提示错误码 `Configuration` | OIDC issuer / client 配置有误或发现文档连不上（网络、代理、证书） |
| `/seats` 无限重定向 | nginx 里 `location = /seats` 写成了 301 |
| `AccountConflict` | 同一 IdP 下另一个用户已经占用了这个邮箱，需要管理员处理 |

## 8. 升级

```bash
git pull && pnpm install --frozen-lockfile && pnpm db:deploy && pnpm build && sudo systemctl restart employee-seats
```

（子路径部署：`NEXT_BASE_PATH=/seats pnpm build`。）

## 9. 演示模式（公开展示）

`DEMO_MODE=true` 把实例变成免登录的公开演示。访客打开任何页面都会自动以共享的「访客」账号进入，不需要密码或验证码；
顶栏有一个「演示」标记。门禁在 API 层（`src/lib/auth/guards.ts`），界面只是把做不了的按钮藏起来或停用：

| 访客可以 | 访客不可以（服务端 403 `demo_forbidden`） |
|---|---|
| 查看、搜索、导出 | 用户 / 角色 / 办公室授权管理（看不到账号列表、授权列表） |
| 在示例办公室里分配座位、编辑布局、导入名单、加楼层 | 删除或改名示例办公室、示例楼层，改动示例部门 |
| 新建办公室（完全可管理，含删除）、楼层、员工、部门 | 动其他账号建的办公室（只读）与自定义物件 |
| 手动搭建自定义物件、手动描摹户型图并生成房间与工位 | 服务器的 AI 设置（读、改、测试都不行）、MCP、加载 / 移除示例数据、改密码 |
| `DEMO_AI=byok` 时：用**自己的** key 使用 AI 助手、户型图识别、照片生成物件（见下） | 用服务器配置的模型（对访客永远不用）；`DEMO_AI=off`（默认）时任何 AI（403 `demo_ai_off`） |

变更记录里访客只看得到访客账号自己的操作。

**演示里的 AI（`DEMO_AI`）**：公开演示是展示用的，默认不替访客跑 AI。

- `off`（默认，不设或写错都是它）：访客照样看得到顶栏「AI 模型」、右下角的 AI 助手和各处的 AI 按钮，点开只有一句
  「公开演示不运行 AI，可下载源码自行部署」（链接到 GitHub 仓库）。所有 AI 路由（助手的对话 / 上传 / 上下文 / 执行、户型图识别、
  照片生成物件、自带 key 的连接检查）在读请求体和请求头之前就拒绝访客（403 `demo_ai_off`），访客带来的 key 一概不读；
  MCP 对访客账号永远拒绝。
- `byok`：访客自带 key，见下。

**访客自带 key（`DEMO_AI=byok`）**：访客只在顶栏「AI 模型」里选服务商、粘贴自己的 key（别处没有 key 表单，只有一句话指回那里）。
key 只存在访客自己的浏览器（localStorage），每个 AI 请求随请求头带来，服务器只在这次请求里用它：不存库、不写审计、不打日志、
不回显，服务商的报错里出现也会被抹掉。为了不让服务器被当成跳板访问内网：访客只能选有官方公网地址的预设服务商（没有自定义、
Ollama 等本机服务），地址由服务器按预设表查出（只接受官方地址的序号），出站请求不跟随重定向；模型必须是预设列出的或服务商自己列出的。
访客的 AI 调用另按 IP 每小时限次（`DEMO_AI_CALLS_PER_HOUR`），全站同时进行的访客 AI 调用有上限（`DEMO_AI_MAX_CONCURRENT`，
每次模型请求 / 连接检查占一个名额，满了直接 429 `ai_busy`「演示环境的 AI 正忙，请稍后再试」，不排队、也不扣每小时的次数）；
助手生成的改动同样受上面的办公室规则约束（示例办公室可改、自己建的可管理、别人建的只读）。

**计算保护**（限速与数量上限只针对访客）：

| 变量 | 默认 | 说明 |
|---|---|---|
| `DEMO_WRITES_PER_MINUTE` | 60 | 每个 IP 每分钟的写请求（含登录）；超出返回 429 |
| `DEMO_READS_PER_MINUTE` | 600 | 每个 IP 每分钟的读请求 |
| `DEMO_MAX_UPLOAD_MB` | 5 | 上传上限（与 `MAX_UPLOAD_MB` 取较小值，演示模式下对所有人生效） |
| `DEMO_MAX_IMPORT_ROWS` | 500 | 导入行数上限（同上） |
| `DEMO_MAX_OFFICES` | 20 | 访客最多新建的办公室数 |
| `DEMO_MAX_OBJECTS` | 40 | 访客最多新建的自定义物件数 |
| `DEMO_AI` | off | 访客的 AI：`off` = 不运行，`byok` = 访客自带 key |
| `DEMO_AI_CALLS_PER_HOUR` | 30 | `byok` 时每个 IP 每小时用自己的 key 调用 AI 的次数（助手一问、一次识别、一次连接检查各算一次）；超出返回 429 |
| `DEMO_AI_MAX_CONCURRENT` | 2 | `byok` 时全站同时进行的访客 AI 调用；超出返回 429 `ai_busy` |

另有固定上限：每个办公室 12 个楼层、每层 2000 个座位。限速在进程内按客户端 IP 计（依次取 `CF-Connecting-IP`、
`X-Real-IP`、`X-Forwarded-For` 的第一个地址），所以应用必须只监听本机、前面是反向代理或隧道。
服务器配置的模型只给登录的账号用，访客从不用它（`off` 时不用 AI，`byok` 时用自己的 key），所以演示实例通常不必配置模型。

**上线顺序**：先在本机（`http://127.0.0.1:<端口>/auth/setup`）建好管理员账号，再把实例暴露到公网；
之后管理员从 `/auth/login?owner` 登录（访客账号不算「已有账号」，所以没建管理员之前 `/auth/setup` 对任何人开放）。
加载示例办公室：`pnpm db:seed --force`（生产环境需要 `--force`）。演示实例里不要放真实数据。

**每晚重置**：`pnpm demo:reset` 删掉访客账号建的办公室、楼层（含示例办公室里访客加的）、自定义物件、员工、部门、
访客的变更记录和不再被引用的上传文件，然后把示例办公室原地恢复（id 不变）。幂等，可以在有人浏览时运行；
其他账号建的数据不动。systemd 定时器示例：

```ini
# /etc/systemd/system/employee-seats-reset.service
[Service]
Type=oneshot
User=seats
WorkingDirectory=/opt/employee-seats
EnvironmentFile=/opt/employee-seats/.env
ExecStart=/usr/bin/env pnpm demo:reset

# /etc/systemd/system/employee-seats-reset.timer
[Timer]
OnCalendar=*-*-* 04:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

**嵌入**：`FRAME_ANCESTORS=https://www.example.com`（空格或逗号分隔）把这些来源加进 `Content-Security-Policy:
frame-ancestors`（与 Jboo 的来源合并）。嵌入方与本应用同站（同一个注册域名，如 `www.example.com` 嵌入
`seats.example.com`，都是 https）时默认的 cookie 就能在 iframe 里登录；跨站嵌入时浏览器会拦截 iframe 里的
cookie，访客会看到「在新窗口打开」。
