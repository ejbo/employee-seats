import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/guards";
import { env } from "@/lib/env";
import { isAdmin } from "@/lib/permissions";
import { publicAppUrl } from "@/lib/public-url";
import { mcpToolDefinitions } from "@/lib/assistant/mcp-tools";
import { McpSettings } from "@/components/mcp/mcp-settings";

export const metadata: Metadata = { title: "MCP 接入" };

export default async function McpPage() {
  const actor = await requireUser("/settings/mcp");
  const endpoint = `${publicAppUrl(env.AUTH_URL, process.env.NEXT_PUBLIC_BASE_PATH ?? "")}/api/mcp`;
  const tools = mcpToolDefinitions().map((t) => ({ name: t.name, description: t.description, write: !t.annotations.readOnlyHint }));
  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <h1 className="text-xl font-semibold tracking-tight">MCP 接入</h1>
      {actor.guest && <p className="mt-1 text-sm text-muted-foreground">公开演示不开放 MCP，这里只读。</p>}
      <McpSettings endpoint={endpoint} tools={tools} admin={!actor.guest && isAdmin(actor.role)} readOnly={actor.guest} />
    </div>
  );
}
