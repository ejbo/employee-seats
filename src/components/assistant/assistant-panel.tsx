"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { Loader2, Paperclip, Send, Download, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError, fetcher } from "@/lib/api-client";
import { errorMessage } from "@/lib/labels";
import type { AssistantReply, AssistantProposal } from "@/lib/assistant/schema";
import { useEditorUiStore } from "@/stores/editor-ui-store";
import { useEditorStore } from "@/stores/editor-store";
import type { FloorPagePayload } from "@/components/floor/floor-workspace";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Office = { id: string; name: string; city: string; canManage: boolean; floors: { id: string; name: string }[] };
type Message = AssistantReply & { id: string; role: "user" | "assistant" };
const describe = (e: unknown) => e instanceof ApiClientError ? String(e.body?.message ?? errorMessage(e.code)) : e instanceof Error ? e.message : "操作失败";
function downloadFile(file: NonNullable<AssistantReply["download"]>) {
  const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
  const a = document.createElement("a"); a.href = url; a.download = file.filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** notice：不能用时（未配置 / 公开演示）只显示这一句，输入框停用，也不请求助手接口。 */
export function AssistantPanel({ open, onOpenChange, notice }: { open: boolean; onOpenChange: (v: boolean) => void; notice?: string }) {
  const off = Boolean(notice);
  const { data } = useSWR<{ offices: Office[] }>(open && !off ? "/api/assistant/context" : null, fetcher);
  const pathname = usePathname(), router = useRouter();
  const { mutate } = useSWRConfig();
  const [officeChoice, setOfficeChoice] = useState<string | null>(null), [floorChoice, setFloorChoice] = useState<string | null>(null);
  const offices = data?.offices ?? [];
  const officeId = officeChoice ?? pathname.match(/\/offices\/([^/]+)/)?.[1] ?? (offices.length === 1 ? offices[0].id : "");
  const office = offices.find((o) => o.id === officeId);
  const floorId = floorChoice ?? (pathname.includes(`/offices/${officeId}/`) ? pathname.match(/\/floors\/([^/]+)/)?.[1] : "") ?? "";
  const [messages, setMessages] = useState<Message[]>([]), [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false);
  const [executing, setExecuting] = useState<string | null>(null), [applied, setApplied] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const add = (role: Message["role"], reply: AssistantReply) => setMessages((m) => [...m, { ...reply, id: crypto.randomUUID(), role }]);
  async function send() {
    if (off || busy || executing || (!text.trim() && !file)) return;
    if (file && !officeId) { toast.error("请先选择办公室"); return; }
    if (file && (file.type.startsWith("image/") || file.name.endsWith(".json"))) {
      if (!floorId || !office?.canManage) { toast.error("请选择有管理权限的目标楼层"); return; }
      useEditorUiStore.getState().startImport(file, text.trim());
      router.push(`/offices/${officeId}/floors/${floorId}?mode=edit&view=3d`);
      add("user", { message: `${file.name}${text ? ` · ${text}` : ""}` });
      add("assistant", { message: "已在目标楼层打开户型与工位导入。识别后可叠图校对，再按工位编号匹配员工。" });
      setFile(null); setText(""); onOpenChange(false); return;
    }
    const message = text.trim() || "按文件内容合并导入花名册和工位";
    add("user", { message: `${file ? `${file.name}\n` : ""}${message}` });
    setBusy(true);
    try {
      let reply: AssistantReply;
      if (file) {
        const fd = new FormData(); fd.append("file", file); fd.append("officeId", officeId); fd.append("floorId", floorId); fd.append("message", message);
        reply = await api<AssistantReply>("/api/assistant/upload", { method: "POST", body: fd });
      } else reply = await api<AssistantReply>("/api/assistant/chat", { method: "POST", json: { message, officeId: officeId || undefined, floorId: floorId || undefined, history: messages.slice(-8).map((m) => ({ role: m.role, content: m.message })) } });
      add("assistant", reply); setText(""); setFile(null);
    } catch (e) { add("assistant", { message: describe(e) }); }
    finally { setBusy(false); }
  }
  async function execute(id: string, proposal: AssistantProposal) {
    if (!proposal.token || executing) return;
    if (useEditorStore.getState().saveStatus !== "saved") { toast.error("请先保存编辑器中的布局，再执行批量调整"); return; }
    setExecuting(id);
    try {
      await api("/api/assistant/execute", { method: "POST", json: { token: proposal.token, confirm: true } });
      setApplied((a) => [...a, id]);
      add("assistant", { message: "已完成确认的变更，并记录操作日志。" });
      const st = useEditorStore.getState();
      if (st.floorId && st.saveStatus === "saved") {
        const payload = await api<FloorPagePayload>(`/api/floors/${st.floorId}`);
        if (useEditorStore.getState().saveStatus === "saved") useEditorStore.getState().restoreFromServer(payload.scene);
      }
      await mutate((key) => typeof key === "string" && (key.startsWith("/api/floors/") || key.startsWith("/api/employees") || key.startsWith("/api/offices")));
      router.refresh();
    } catch (e) { add("assistant", { message: `执行未完成：${describe(e)}。数据变化或预览过期时，请重新发送指令生成预览。` }); }
    finally { setExecuting(null); }
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="bottom-3 left-auto right-3 top-3 flex w-[calc(100%-1.5rem)] max-w-xl translate-x-0 translate-y-0 flex-col gap-3 p-4">
      <DialogHeader className="pr-8"><DialogTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4" />AI 助手</DialogTitle><DialogDescription className="sr-only">查找员工与空位、预览花名册调整和批量搬迁、导出座位表、导入户型图</DialogDescription></DialogHeader>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="助手当前办公室" disabled={off} className="h-8 min-w-0 rounded-md border border-border bg-surface px-2 text-xs disabled:opacity-50" value={officeId} onChange={(e) => { setOfficeChoice(e.target.value); setFloorChoice(""); }}><option value="">选择办公室</option>{offices.map((o) => <option key={o.id} value={o.id}>{o.city} · {o.name}</option>)}</select>
        <select aria-label="助手当前楼层" disabled={off} className="h-8 min-w-0 rounded-md border border-border bg-surface px-2 text-xs disabled:opacity-50" value={floorId} onChange={(e) => setFloorChoice(e.target.value)}><option value="">整个办公室</option>{office?.floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1" aria-live="polite" aria-busy={busy}>
        {notice && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">{notice}</p>}
        {!messages.length && <div className="space-y-2 py-2 text-sm">
          {["查看当前楼层的空闲工位", "导出当前楼层的座位表", "把一个部门搬到另一个楼层", "发送户型图，生成房间和工位"].map((t) => <button key={t} type="button" disabled={off} className="block w-full rounded-lg border border-border px-3 py-2 text-left text-xs hover:bg-muted disabled:pointer-events-none disabled:opacity-50" onClick={() => (t.startsWith("发送户型图") ? fileRef.current?.click() : setText(t))}>{t}</button>)}
        </div>}
        {messages.map((m) => <article key={m.id} className={m.role === "user" ? "ml-10 rounded-xl bg-muted px-3 py-2" : "space-y-2"}>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.message}</p>
          {m.proposal && <ProposalCard proposal={m.proposal} applied={applied.includes(m.id)} pending={executing === m.id} disabled={!!executing || busy || saveStatus !== "saved"} onExecute={() => void execute(m.id, m.proposal!)} />}
          {m.download && <Button size="sm" variant="outline" onClick={() => downloadFile(m.download!)}><Download className="h-4 w-4" />{m.download.filename}</Button>}
        </article>)}
        {busy && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />正在查询并整理预览…</div>}
      </div>
      <form className="space-y-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        {file && <div className="flex items-center justify-between rounded bg-muted px-2 py-1 text-xs"><span className="truncate">{file.name}</span><button type="button" aria-label="移除附件" onClick={() => setFile(null)}><X className="h-4 w-4" /></button></div>}
        <Textarea aria-label="给 AI 助手的指令" disabled={off} rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="例如：把 2F 的研发一部搬到 3F（先预览）" onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } }} />
        <div className="flex items-center justify-between"><Button type="button" variant="outline" size="sm" disabled={off || busy} onClick={() => fileRef.current?.click()}><Paperclip className="h-4 w-4" />发送文件</Button><Button type="submit" size="sm" disabled={off || busy || !!executing || (!text.trim() && !file)}><Send className="h-4 w-4" />发送</Button></div>
        <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.webp,.csv,.xlsx,.txt,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > 20 * 1024 * 1024) toast.error("附件最大 20 MB"); else setFile(f ?? null); e.target.value = ""; }} />
      </form>
    </DialogContent>
  </Dialog>;
}
function ProposalCard({ proposal: p, applied, pending, disabled, onExecute }: { proposal: AssistantProposal; applied: boolean; pending: boolean; disabled: boolean; onExecute: () => void }) {
  const [expired, setExpired] = useState(() => !!p.expiresAt && Date.parse(p.expiresAt) <= Date.now());
  useEffect(() => {
    if (!p.expiresAt) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(p.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [p.expiresAt]);
  return <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
    <strong>{p.title}</strong><p className="text-muted-foreground">{p.changes.length} 条变更{p.expiresAt ? " · 预览有效期 15 分钟" : ""}</p>
    {p.errors.length > 0 && <div className="max-h-28 overflow-y-auto text-danger">{p.errors.map((e, i) => <p key={i}>{e}</p>)}</div>}
    {p.warnings.length > 0 && <div className="max-h-28 overflow-y-auto text-warning">{p.warnings.map((e, i) => <p key={i}>{e}</p>)}</div>}
    <div className="max-h-64 overflow-auto"><table className="w-full text-left"><thead><tr><th className="p-1">员工 / 元素</th><th className="p-1">从</th><th className="p-1">到 / 变更</th></tr></thead><tbody>{p.changes.map((c, i) => <tr key={i} className="border-t border-border"><td className="p-1">{c.name}</td><td className="p-1">{c.from || "—"}</td><td className="p-1">{c.to}<div className="text-muted-foreground">{c.detail}</div></td></tr>)}</tbody></table></div>
    <Button size="sm" disabled={disabled || applied || expired || !p.token || p.errors.length > 0} onClick={onExecute}>{pending && <Loader2 className="h-3 w-3 animate-spin" />}{applied ? "已执行" : expired ? "预览已过期，请重新生成" : "确认执行以上变更"}</Button>
    {disabled && !pending && !applied && <p className="text-muted-foreground">请等待当前操作完成，并保存编辑器中的布局。</p>}
  </div>;
}
