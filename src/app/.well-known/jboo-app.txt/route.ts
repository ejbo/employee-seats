import { env } from "@/lib/env";
import { resolveJbooConfig } from "@/lib/jboo/config";

// Jboo 读 `<应用 origin>/.well-known/jboo-app.txt` 确认地址归属（子路径部署需由反向代理转发，见 docs/jboo.md）。
export const dynamic = "force-dynamic";

export function GET() {
  const jboo = resolveJbooConfig(env);
  if (!jboo) return new Response("Not Found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(`jboo-app=${jboo.appId}\n`, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache" },
  });
}
