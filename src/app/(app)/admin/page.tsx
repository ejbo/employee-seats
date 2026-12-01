import type { Metadata } from "next";
import Link from "next/link";
import { Boxes, Building2, ClipboardList, Palette, Plug, Sparkles, UserCog } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { isSuperAdmin } from "@/lib/permissions";
import { demoOfficeCount } from "@/lib/demo/writer";
import { DemoDataAction } from "./demo-data-action";

export const metadata: Metadata = { title: "管理" };

const CARDS = [
  { href: "/admin/offices", title: "办公室", desc: "新建、编辑、删除办公室与楼层", icon: Building2, ready: true },
  { href: "/admin/departments", title: "部门与颜色", desc: "维护部门列表与地图配色", icon: Palette, ready: true },
  { href: "/admin/users", title: "用户与权限", desc: "查看登录用户与授权，任免管理员", icon: UserCog, ready: true },
  { href: "/admin/audit", title: "变更记录", desc: "谁在何时改了什么", icon: ClipboardList, ready: true },
  { href: "/admin/objects", title: "自定义物件", desc: "手动搭建或照片生成的 3D 物件：新建、编辑、停用", icon: Boxes, ready: true },
  { href: "/admin/ai", title: "AI 模型", desc: "AI 助手与户型图、照片识别用的模型和 API key", icon: Sparkles, ready: true },
  { href: "/settings/mcp", title: "MCP 接入", desc: "让 Claude、Cursor 等客户端用令牌查询和调整座位", icon: Plug, ready: true },
];

export default async function AdminPage() {
  const actor = await requireRole("ADMIN", "/admin");
  const demoOffices = isSuperAdmin(actor.role) ? await demoOfficeCount(prisma) : null;
  // 演示访客看不到账号与授权管理
  const cards = actor.guest ? CARDS.filter((c) => c.href !== "/admin/users") : CARDS;
  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <h1 className="text-xl font-semibold tracking-tight">管理</h1>
      <p className="mt-1 text-sm text-muted-foreground">仅管理员可见。</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {cards.map(({ href, title, desc, icon: Icon, ready }) =>
          ready ? (
            <Link
              key={href}
              href={href}
              className="flex items-start gap-4 rounded-2xl border border-border bg-surface p-5 transition hover:-translate-y-0.5 hover:border-border-strong hover:shadow-lift"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                <Icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block font-medium">{title}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{desc}</span>
              </span>
            </Link>
          ) : (
            <div key={href} className="flex items-start gap-4 rounded-2xl border border-dashed border-border p-5 opacity-60">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                <Icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block font-medium">
                  {title} <span className="ml-1 text-xs font-normal text-subtle">即将推出</span>
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{desc}</span>
              </span>
            </div>
          ),
        )}
      </div>
      {demoOffices !== null && <DemoDataAction loaded={demoOffices > 0} />}
    </div>
  );
}
