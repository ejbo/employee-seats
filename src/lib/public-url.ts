/**
 * 应用对外的根地址（含子路径），用来给外部客户端拼地址（如 MCP 端点）。纯函数，单测覆盖。
 *
 * AUTH_URL 是规范地址：子路径部署时它以 `/api/auth` 结尾（如 https://example.com/seats/api/auth），
 * 去掉这一段就是应用根；根路径部署时它就是站点地址。AUTH_URL 没带子路径而构建时设了 basePath 时补上。
 */
export function publicAppUrl(authUrl: string, basePath = ""): string {
  const u = new URL(authUrl);
  let path = u.pathname.replace(/\/+$/, "").replace(/\/api\/auth$/, "");
  if (!path && basePath) path = basePath.replace(/\/+$/, "");
  return `${u.origin}${path}`;
}
