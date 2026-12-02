"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { Loader2, Paperclip, Send, Download, X } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError, fetcher } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import type { Translator } from "@/i18n/core";
import type { AssistantReply, AssistantProposal } from "@/lib/assistant/schema";
import { useEditorUiStore } from "@/stores/editor-ui-store";
import { useEditorStore } from "@/stores/editor-store";
import type { FloorPagePayload } from "@/components/floor/floor-workspace";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Office = { id: string; name: string; city: string; canManage: boolean; floors: { id: string; name: string }[] };
type Message = AssistantReply & { id: string; role: "user" | "assistant" };
/** 服务端的话（已按请求的语言）优先，其次按错误码。 */
const describe = (e: unknown, t: Pick<Translator, "error">) => (e instanceof ApiClientError ? (typeof e.body?.message === "string" ? e.body.message : t.error(e)) : e instanceof Error ? e.message : t.error(e));
const MAX_ATTACHMENT_MB = 20;
const SUGGESTIONS = ["freeSeats", "exportSeats", "moveDepartment", "floorplan"] as const;
function downloadFile(file: NonNullable<AssistantReply["download"]>) {
  const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
  const a = document.createElement("a"); a.href = url; a.download = file.filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/**
 * 助手对话（放在浮窗里）。active：窗口开着时才拉办公室列表；aiHeaders：演示访客自带的 key（随对话请求带上）；
 * onHandOff：户型图交给导入向导之后（向导是模态对话框，浮窗先收起）。
 */
export function AssistantChat({ active, aiHeaders, onHandOff }: { active: boolean; aiHeaders: () => Record<string, string>; onHandOff: () => void }) {
  const t = useT("assistant");
  const { data } = useSWR<{ offices: Office[] }>(active ? "/api/assistant/context" : null, fetcher);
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
  const listRef = useRef<HTMLDivElement>(null);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const add = (role: Message["role"], reply: AssistantReply) => setMessages((m) => [...m, { ...reply, id: crypto.randomUUID(), role }]);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length, busy]);
  async function send() {
    if (busy || executing || (!text.trim() && !file)) return;
    if (file && !officeId) { toast.error(t("panel.chooseOfficeFirst")); return; }
    if (file && (file.type.startsWith("image/") || file.name.endsWith(".json"))) {
      if (!floorId || !office?.canManage) { toast.error(t("panel.chooseManagedFloor")); return; }
      useEditorUiStore.getState().startImport(file, text.trim());
      router.push(`/offices/${officeId}/floors/${floorId}?mode=edit&view=3d`);
      add("user", { message: `${file.name}${text ? ` · ${text}` : ""}` });
      add("assistant", { message: t("panel.importOpened") });
      setFile(null); setText(""); onHandOff(); return;
    }
    const message = text.trim() || t("panel.defaultFileMessage");
    add("user", { message: `${file ? `${file.name}\n` : ""}${message}` });
    setBusy(true);
    try {
      let reply: AssistantReply;
      if (file) {
        const fd = new FormData(); fd.append("file", file); fd.append("officeId", officeId); fd.append("floorId", floorId); fd.append("message", message);
        reply = await api<AssistantReply>("/api/assistant/upload", { method: "POST", body: fd, headers: aiHeaders() });
      } else reply = await api<AssistantReply>("/api/assistant/chat", { method: "POST", headers: aiHeaders(), json: { message, officeId: officeId || undefined, floorId: floorId || undefined, history: messages.slice(-8).map((m) => ({ role: m.role, content: m.message })) } });
      add("assistant", reply); setText(""); setFile(null);
    } catch (e) { add("assistant", { message: describe(e, t) }); }
    finally { setBusy(false); }
  }
  async function execute(id: string, proposal: AssistantProposal) {
    if (!proposal.token || executing) return;
    if (useEditorStore.getState().saveStatus !== "saved") { toast.error(t("panel.saveLayoutFirst")); return; }
    setExecuting(id);
    try {
      await api("/api/assistant/execute", { method: "POST", json: { token: proposal.token, confirm: true } });
      setApplied((a) => [...a, id]);
      add("assistant", { message: t("panel.executed") });
      const st = useEditorStore.getState();
      if (st.floorId && st.saveStatus === "saved") {
        const payload = await api<FloorPagePayload>(`/api/floors/${st.floorId}`);
        if (useEditorStore.getState().saveStatus === "saved") useEditorStore.getState().restoreFromServer(payload.scene);
      }
      await mutate((key) => typeof key === "string" && (key.startsWith("/api/floors/") || key.startsWith("/api/employees") || key.startsWith("/api/offices")));
      router.refresh();
    } catch (e) { add("assistant", { message: t("panel.executeFailed", { reason: describe(e, t) }) }); }
    finally { setExecuting(null); }
  }
  return <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
    <div className="grid grid-cols-2 gap-2">
      <select aria-label={t("panel.officeLabel")} className="h-8 min-w-0 rounded-md border border-border bg-surface px-2 text-xs" value={officeId} onChange={(e) => { setOfficeChoice(e.target.value); setFloorChoice(""); }}><option value="">{t("panel.chooseOffice")}</option>{offices.map((o) => <option key={o.id} value={o.id}>{o.city} · {o.name}</option>)}</select>
      <select aria-label={t("panel.floorLabel")} className="h-8 min-w-0 rounded-md border border-border bg-surface px-2 text-xs" value={floorId} onChange={(e) => setFloorChoice(e.target.value)}><option value="">{t("panel.wholeOffice")}</option>{office?.floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
    </div>
    <div ref={listRef} className="thin-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto pr-1" aria-live="polite" aria-busy={busy}>
      {!messages.length && <div className="space-y-2 py-1 text-sm">
        {SUGGESTIONS.map((k) => <button key={k} type="button" className="block w-full rounded-lg border border-border px-3 py-2 text-left text-xs hover:bg-muted" onClick={() => (k === "floorplan" ? fileRef.current?.click() : setText(t(`suggestions.${k}`)))}>{t(`suggestions.${k}`)}</button>)}
      </div>}
      {messages.map((m) => <article key={m.id} className={m.role === "user" ? "ml-10 rounded-xl bg-muted px-3 py-2" : "space-y-2"}>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.message}</p>
        {m.proposal && <ProposalCard proposal={m.proposal} applied={applied.includes(m.id)} pending={executing === m.id} disabled={!!executing || busy || saveStatus !== "saved"} onExecute={() => void execute(m.id, m.proposal!)} />}
        {m.download && <Button size="sm" variant="outline" onClick={() => downloadFile(m.download!)}><Download className="h-4 w-4" />{m.download.filename}</Button>}
      </article>)}
      {busy && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{t("panel.working")}</div>}
    </div>
    <form className="space-y-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {file && <div className="flex items-center justify-between rounded bg-muted px-2 py-1 text-xs"><span className="truncate">{file.name}</span><button type="button" aria-label={t("panel.removeAttachment")} onClick={() => setFile(null)}><X className="h-4 w-4" /></button></div>}
      <Textarea data-autofocus aria-label={t("panel.inputLabel")} rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("panel.placeholder")} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } }} />
      <div className="flex items-center justify-between"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}><Paperclip className="h-4 w-4" />{t("panel.attach")}</Button><Button type="submit" size="sm" disabled={busy || !!executing || (!text.trim() && !file)}><Send className="h-4 w-4" />{t("panel.send")}</Button></div>
      <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.webp,.csv,.xlsx,.txt,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > MAX_ATTACHMENT_MB * 1024 * 1024) toast.error(t("panel.attachmentTooLarge", { mb: MAX_ATTACHMENT_MB })); else setFile(f ?? null); e.target.value = ""; }} />
    </form>
  </div>;
}
function ProposalCard({ proposal: p, applied, pending, disabled, onExecute }: { proposal: AssistantProposal; applied: boolean; pending: boolean; disabled: boolean; onExecute: () => void }) {
  const t = useT("assistant.proposal");
  const [expired, setExpired] = useState(() => !!p.expiresAt && Date.parse(p.expiresAt) <= Date.now());
  useEffect(() => {
    if (!p.expiresAt) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(p.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [p.expiresAt]);
  return <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
    <strong>{p.title}</strong><p className="text-muted-foreground">{t("changes", { count: p.changes.length })}{p.expiresAt ? ` · ${t("validFor", { minutes: 15 })}` : ""}</p>
    {p.errors.length > 0 && <div className="max-h-28 overflow-y-auto text-danger">{p.errors.map((e, i) => <p key={i}>{e}</p>)}</div>}
    {p.warnings.length > 0 && <div className="max-h-28 overflow-y-auto text-warning">{p.warnings.map((e, i) => <p key={i}>{e}</p>)}</div>}
    <div className="max-h-64 overflow-auto"><table className="w-full text-left"><thead><tr><th className="p-1">{t("who")}</th><th className="p-1">{t("from")}</th><th className="p-1">{t("to")}</th></tr></thead><tbody>{p.changes.map((c, i) => <tr key={i} className="border-t border-border"><td className="p-1">{c.name}</td><td className="p-1">{c.from || "—"}</td><td className="p-1">{c.to}<div className="text-muted-foreground">{c.detail}</div></td></tr>)}</tbody></table></div>
    <Button size="sm" disabled={disabled || applied || expired || !p.token || p.errors.length > 0} onClick={onExecute}>{pending && <Loader2 className="h-3 w-3 animate-spin" />}{applied ? t("applied") : expired ? t("expired") : t("execute")}</Button>
    {disabled && !pending && !applied && <p className="text-muted-foreground">{t("waiting")}</p>}
  </div>;
}
