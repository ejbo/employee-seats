# 接入 Jboo

座位图可以作为 Jboo 上的应用运行：桌面版（Electron `WebContentsView`）和网页版（iframe）里打开即登录。
不设置 `JBOO_*` 时一切照旧：没有外部脚本、没有额外响应头、登录页不变。

## 接入后有什么

- **登录页多一个「使用 Jboo 登录」**：OIDC + PKCE，Jboo 账号直接登录本站。
- **在 Jboo 里免密登录**：页面从 Jboo SDK 拿到启动令牌，服务端向 Jboo 核实后建立会话；用户看不到登录页。
- **允许 Jboo 嵌入**：页面响应带 `Content-Security-Policy: frame-ancestors 'self' <Jboo 地址>`；登录 cookie 改为
  `SameSite=None; Secure; Partitioned`，在 Jboo 网页版的跨站 iframe 里也能保持登录。
- **主题跟随 Jboo** 的浅色 / 深色。
- **好友动态**：在办公室或楼层页时，Jboo 好友看到「在看 上海总部 · 3F」。

## 环境变量

| 变量 | 说明 |
|---|---|
| `JBOO_URL` | Jboo 实例地址，如 `https://jboo.example.com`（不带结尾斜杠，即 OIDC issuer） |
| `JBOO_APP_ID` | 在 Jboo 上登记得到的应用 ID |
| `JBOO_SECRET_KEY` | 可选，`jboo_sk_…`。设置后「使用 Jboo 登录」以机密客户端换码；留空为公共客户端（仅 PKCE） |

两项（URL + 应用 ID）都设置才启用。启用或关闭 Jboo 会让所有人重新登录一次（cookie 换了名字）。

## 一条命令登记

```bash
JBOO_PASSWORD=<开发者账号密码> pnpm jboo:setup --jboo https://jboo.example.com --login <开发者账号>
```

脚本通过 Jboo 开发者控制台的接口完成：开通开发者账号（如未开通）→ 按地址找到或新建应用、填好商店页
（「座位图」，免费，桌面 + 网页嵌入 + WebGL + 全屏）→ 校验地址归属 → 登记回调地址
`<应用地址>/api/auth/callback/jboo` 与允许的来源 → 生成密钥 → 写入 `.env.local` 的 `JBOO_*`（密钥不打印）。
可以反复运行。常用参数：

- `--app-url <地址>`：应用的对外地址，默认取 `.env.local` 里 `AUTH_URL` 去掉 `/api/auth`；
- `--tester <用户名>`（可重复）：上架前允许这些 Jboo 账号试用；
- `--release`：登记完直接发布；
- `--public-client`：不生成密钥；`--app-id <ID>`：更新指定应用（如换了地址）；`--out <文件>`：写到别的 env 文件。

写入后重启应用。地址归属：Jboo 读取 `<应用 origin>/.well-known/jboo-app.txt`（本应用在启用后自动返回
`jboo-app=<应用 ID>`）。**子路径部署**时这个文件在 `/seats/.well-known/jboo-app.txt`，需要在 nginx 里把根路径的
`location = /.well-known/jboo-app.txt` 转发过去（或直接 `return 200 "jboo-app=<应用 ID>\n";`）。也可以改在
Jboo 的「网站认领」里用 DNS / 邮件证明域名归属。

## 登录是怎么走的

- **本站（不在 Jboo 里）**：点「使用 Jboo 登录」→ Jboo 授权页 → 回到 `/api/auth/callback/jboo`。身份是 `jboo` + Jboo 的
  `sub`（每个应用一个、与启动令牌相同），所以同一个人在 Jboo 里和本站是同一个账号。
- **在 Jboo 里**：根布局在首帧前判断是否被嵌入（桌面版的 `JbooAppBridge` 或存在父窗口），登录页随即换成加载状态；
  SDK 给出启动令牌（`#jbo_token=` 或 `Jboo.getToken()`），提交给 `jboo-launch` 登录方式，服务端调用
  `GET {JBOO_URL}/api/platform/v1/apps/{APP_ID}/me` 核实（签名、过期、`aud` 都由 Jboo 检查；别的应用的令牌返回
  `wrong_app`），按令牌的 `expires_at` 缓存答复，然后照常建立会话。启动令牌只用这一次，10 分钟过期不影响会话；
  会话失效时下一次进入登录页会用新令牌（SDK 自动续取）静默重登。每次打开还会比对令牌里的 `sub` 与当前会话，
  Jboo 换了账号就换成新账号的会话。
- 首次登录自动建号（与 OIDC 相同，受 `AUTH_ALLOWED_EMAIL_DOMAINS` 约束）。**Jboo 的邮箱大多未经验证，
  只有 `email_verified=true` 时才会使用**：未验证的邮箱不会关联已有账号、不算入域名白名单、也不会因
  `SUPER_ADMIN_EMAILS` 升为超管。因此限定了邮箱域名时 Jboo 用户无法自动开通；管理员可在「用户与权限」里给 Jboo 账号授权。
- 座位图是免费应用，不按 `ent`（是否购买）做限制；权限仍由本应用的角色与办公室授权决定。

## 限制与注意

- **生产环境必须是 https**：`SameSite=None` 的 cookie 必须带 `Secure`。`AUTH_URL` 是 http 时（本机 localhost / 127.0.0.1 除外）
  cookie 保持原样，Jboo 桌面版可用，网页版 iframe 里保不住登录（启动时会打印警告）。
- **浏览器**：Chrome / Edge 支持分区 cookie（CHIPS），即使拦截第三方 cookie 也能用；Firefox 默认的 Total Cookie Protection
  会按顶层站点隔离第三方 cookie，同样可用；Safari 默认拦截全部第三方 cookie（是否接受 `Partitioned` 取决于版本）。
  cookie 被拦截时，Jboo 里会提示并提供「在新窗口打开」（新窗口里用「使用 Jboo 登录」）。桌面版是顶层页面，不受影响。
- **本机开发**：Jboo 只接受 `http://localhost`（或 127.0.0.1）作为 http 回调地址；Next 会把 127.0.0.1 当成 localhost
  生成地址，所以本机请用 `AUTH_URL=http://localhost:<端口>`。开发服务器默认拒绝 localhost 以外来源加载开发资源，
  想在 iframe 里用其他主机名调试时请用 `pnpm build && pnpm start`。
- 在 Jboo 里「退出登录」只会立刻用 Jboo 身份重新登录；换人请在 Jboo 里切换账号。
- 只接入了登录、主题和好友动态；成就、排行榜、小组件、通知等都没有用到。
- 应用上架前只有开发者本人和测试者（`--tester`）能打开或用 Jboo 登录；正式使用需在 Jboo 上发布（`--release` 或控制台），
  有审核的实例上要等审核通过。
