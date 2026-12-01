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
- AI 识别户型图 / 照片生成物件需要支持图片输入的模型：OpenAI、Anthropic，或任何 OpenAI 兼容端点（vLLM、Ollama…），见 `.env.example`。
  不配置时这两个功能退化为手动。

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
