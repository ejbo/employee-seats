"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Loader2, Plus, Trash2 } from "lucide-react";
import { api, ApiClientError, fetcher } from "@/lib/api-client";
import { errorMessage } from "@/lib/labels";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface TokenRow {
  id: string;
  name: string;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  userId: string;
  user: { name: string; email: string | null };
}

const describe = (e: unknown) => (e instanceof ApiClientError ? errorMessage(e.code) : "操作失败");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

function CopyButton({ value, label = "复制" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error("复制失败，请手动选择");
        }
      }}
    >
      {done ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
    </Button>
  );
}

function CodeBlock({ code }: { code: string }) {
  return (
    <div className="relative rounded-lg border border-border bg-muted/50">
      <pre className="overflow-x-auto p-3 pr-11 font-mono text-xs leading-relaxed whitespace-pre">{code}</pre>
      <div className="absolute right-1 top-1">
        <CopyButton value={code} />
      </div>
    </div>
  );
}

function snippets(endpoint: string, token: string) {
  const bearer = `Bearer ${token}`;
  return [
    { id: "claude-code", label: "Claude Code", code: `claude mcp add --transport http employee-seats ${endpoint} \\\n  --header "Authorization: ${bearer}"` },
    {
      id: "claude-desktop",
      label: "Claude Desktop",
      code: JSON.stringify({ mcpServers: { "employee-seats": { command: "npx", args: ["-y", "mcp-remote", endpoint, "--header", "Authorization:${AUTH_HEADER}"], env: { AUTH_HEADER: bearer } } } }, null, 2),
    },
    { id: "cursor", label: "Cursor", code: JSON.stringify({ mcpServers: { "employee-seats": { url: endpoint, headers: { Authorization: bearer } } } }, null, 2) },
    {
      id: "http",
      label: "Streamable HTTP",
      code: `POST ${endpoint}\nAuthorization: ${bearer}\nContent-Type: application/json\nAccept: application/json, text/event-stream\n\n{"jsonrpc":"2.0","id":1,"method":"tools/list"}`,
    },
  ];
}

/** 「MCP 接入」：端点地址、个人令牌（只显示一次）、各客户端的配置、工具清单。演示访客只读。 */
export function McpSettings({ endpoint, tools, admin, readOnly }: { endpoint: string; tools: { name: string; description: string; write: boolean }[]; admin: boolean; readOnly: boolean }) {
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const key = readOnly ? null : scope === "all" ? "/api/mcp-tokens?all=1" : "/api/mcp-tokens";
  const { data, mutate, isLoading } = useSWR<{ tokens: TokenRow[] }>(key, fetcher);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ token: string; name: string } | null>(null);
  const [revoking, setRevoking] = useState<TokenRow | null>(null);
  const [revokePending, setRevokePending] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    try {
      const r = await api<{ token: string; item: TokenRow }>("/api/mcp-tokens", { method: "POST", json: { name: name.trim() } });
      setCreated({ token: r.token, name: r.item.name });
      setName("");
      await mutate();
    } catch (err) {
      toast.error(describe(err));
    } finally {
      setCreating(false);
    }
  }

  async function revoke() {
    if (!revoking) return;
    setRevokePending(true);
    try {
      await api(`/api/mcp-tokens/${revoking.id}`, { method: "DELETE" });
      if (created && revoking.name === created.name) setCreated(null);
      setRevoking(null);
      await mutate();
    } catch (err) {
      toast.error(describe(err));
    } finally {
      setRevokePending(false);
    }
  }

  const rows = data?.tokens ?? [];
  const configs = snippets(endpoint, created?.token ?? "<令牌>");
  return (
    <div className="mt-6 space-y-10">
      <section aria-labelledby="mcp-endpoint">
        <h2 id="mcp-endpoint" className="text-sm font-semibold">端点</h2>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-surface py-1 pl-3 pr-1">
          <code className="min-w-0 flex-1 truncate font-mono text-sm">{endpoint}</code>
          <CopyButton value={endpoint} label="复制地址" />
        </div>
      </section>

      <section aria-labelledby="mcp-tokens">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <h2 id="mcp-tokens" className="text-sm font-semibold">令牌</h2>
          {admin && (
            <div className="flex rounded-md border border-border p-0.5 text-xs" role="tablist" aria-label="令牌范围">
              {(["mine", "all"] as const).map((s) => (
                <button key={s} type="button" role="tab" aria-selected={scope === s} onClick={() => setScope(s)} className={cn("rounded px-2.5 py-1", scope === s ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
                  {s === "mine" ? "我的" : "全部"}
                </button>
              ))}
            </div>
          )}
        </div>
        <form onSubmit={create} className="mt-3 flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="名称，如 Claude Code" maxLength={60} disabled={readOnly || creating} aria-label="令牌名称" />
          <Button type="submit" disabled={readOnly || creating || !name.trim()}>
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            创建令牌
          </Button>
        </form>
        {created && (
          <div className="mt-3 rounded-lg border border-success/40 bg-success/5 p-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <KeyRound className="h-4 w-4 text-success" />
              {created.name} · 只显示这一次
            </div>
            <div className="mt-2 flex items-center gap-2 rounded-md border border-border bg-surface py-1 pl-3 pr-1">
              <code className="min-w-0 flex-1 break-all font-mono text-xs">{created.token}</code>
              <CopyButton value={created.token} label="复制令牌" />
            </div>
          </div>
        )}
        {!readOnly && (
          <div className="mt-3">
            {isLoading ? (
              <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />载入中…</div>
            ) : rows.length > 0 ? (
              <ul className="divide-y divide-border border-y border-border">
                {rows.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="font-medium">{t.name}</span>
                      <span className="ml-2 font-mono text-xs text-muted-foreground">…{t.hint}</span>
                      {scope === "all" && <span className="ml-2 text-xs text-muted-foreground">{t.user.name}{t.user.email ? ` · ${t.user.email}` : ""}</span>}
                    </span>
                    <span className="text-xs text-muted-foreground" title="创建">{when(t.createdAt)}</span>
                    <span className="w-36 text-xs text-muted-foreground" title="最近使用">{t.lastUsedAt ? `用于 ${when(t.lastUsedAt)}` : "未使用"}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`撤销 ${t.name}`} title="撤销" onClick={() => setRevoking(t)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </section>

      <section aria-labelledby="mcp-clients">
        <h2 id="mcp-clients" className="text-sm font-semibold">客户端</h2>
        <Tabs defaultValue="claude-code" className="mt-3">
          <TabsList>
            {configs.map((c) => (
              <TabsTrigger key={c.id} value={c.id}>{c.label}</TabsTrigger>
            ))}
          </TabsList>
          {configs.map((c) => (
            <TabsContent key={c.id} value={c.id} className="mt-3">
              <CodeBlock code={c.code} />
            </TabsContent>
          ))}
        </Tabs>
      </section>

      <section aria-labelledby="mcp-tools">
        <h2 id="mcp-tools" className="text-sm font-semibold">工具</h2>
        <ul className="mt-3 divide-y divide-border border-y border-border">
          {tools.map((t) => (
            <li key={t.name} className="grid gap-1 py-2.5 sm:grid-cols-[13rem_1fr] sm:gap-4">
              <code className={cn("font-mono text-xs", t.write && "text-warning")}>{t.name}</code>
              <span className="text-sm text-muted-foreground">{t.description}</span>
            </li>
          ))}
        </ul>
      </section>

      <ConfirmDialog
        open={Boolean(revoking)}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={`撤销「${revoking?.name ?? ""}」？`}
        description="使用这个令牌的客户端会立即失去访问。"
        confirmLabel="撤销"
        destructive
        pending={revokePending}
        onConfirm={revoke}
      />
    </div>
  );
}
